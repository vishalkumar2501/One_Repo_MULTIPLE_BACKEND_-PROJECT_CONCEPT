const Organization = require('../models/organization.model');
const Plan = require('../models/plan.model');
const Subscription = require('../models/subscription.model');
const UsageRecord = require('../models/usageRecord.model');
const User = require('../models/user.model');
const ApiError = require('../utils/apiError');
const {
  calculateProration,
  calculateUsageOverage,
  addBillingInterval,
  getBillingPeriodKey
} = require('../utils/proration');
const { hashPayload } = require('../utils/idempotency');

function slugifyName(name) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

function buildPlanSnapshot(plan) {
  return {
    code: plan.code,
    name: plan.name,
    billingInterval: plan.billingInterval,
    basePriceCents: plan.basePriceCents,
    seatPriceCents: plan.seatPriceCents || 0,
    currency: plan.currency || 'USD',
    entitlements: {
      includedSeats: plan.entitlements?.includedSeats ?? 5,
      apiCallsIncluded: plan.entitlements?.apiCallsIncluded ?? 10000,
      storageGbIncluded: plan.entitlements?.storageGbIncluded ?? 10
    },
    meteredRates: {
      api_calls: plan.meteredRates?.api_calls ?? 1,
      storage_gb: plan.meteredRates?.storage_gb ?? 50
    }
  };
}

function computeCycleTotalCents(snapshot, seatCount) {
  const included = snapshot.entitlements?.includedSeats ?? 1;
  const extraSeats = Math.max(0, seatCount - included);
  return Math.round(snapshot.basePriceCents + extraSeats * (snapshot.seatPriceCents || 0));
}

async function createOrganization(userId, payload) {
  const baseSlug = payload.slug || slugifyName(payload.name);
  const existing = await Organization.findOne({ slug: baseSlug });
  if (existing) {
    throw ApiError.conflict(`Organization slug '${baseSlug}' is already in use`);
  }

  return Organization.create({
    name: payload.name,
    slug: baseSlug,
    billingEmail: payload.billingEmail,
    currency: payload.currency || 'USD',
    taxRateBps: payload.taxRateBps !== undefined ? payload.taxRateBps : 1000,
    ownerId: userId,
    members: [{ userId, role: 'org_admin' }]
  });
}

async function listUserOrganizations(userId) {
  return Organization.find({
    isActive: true,
    $or: [{ ownerId: userId }, { 'members.userId': userId }]
  }).sort({ createdAt: -1 });
}

async function addOrganizationMember(organization, payload) {
  const targetUser = await User.findById(payload.userId);
  if (!targetUser) {
    throw ApiError.notFound('Target user does not exist');
  }

  const existingIndex = organization.members.findIndex(
    (m) => m.userId && m.userId.toString() === payload.userId
  );

  if (existingIndex >= 0) {
    organization.members[existingIndex].role = payload.role;
  } else {
    organization.members.push({ userId: payload.userId, role: payload.role });
  }

  await organization.save();
  return organization;
}

async function createPlan(userId, payload) {
  const existing = await Plan.findOne({ code: payload.code });
  if (existing) {
    throw ApiError.conflict(`Plan with code '${payload.code}' already exists`);
  }
  return Plan.create({ ...payload, createdBy: userId });
}

async function listActivePlans() {
  return Plan.find({ isActive: true }).sort({ basePriceCents: 1 });
}

async function createSubscription(organization, payload) {
  const activeExisting = await Subscription.findOne({
    organizationId: organization._id,
    status: { $in: ['trialing', 'active', 'past_due', 'paused'] }
  });
  if (activeExisting) {
    throw ApiError.conflict('Organization already has an active or open subscription');
  }

  const plan = await Plan.findOne({ code: payload.planCode, isActive: true });
  if (!plan) {
    throw ApiError.notFound(`Active plan '${payload.planCode}' not found`);
  }

  const now = new Date();
  const useTrial = payload.startWithTrial && plan.trialDays > 0;
  const trialEndsAt = useTrial ? new Date(now.getTime() + plan.trialDays * 86400000) : null;
  const currentPeriodEnd = addBillingInterval(now, plan.billingInterval);

  const subscription = await Subscription.create({
    organizationId: organization._id,
    planId: plan._id,
    planSnapshot: buildPlanSnapshot(plan),
    status: useTrial ? 'trialing' : 'active',
    seatCount: payload.seatCount || 1,
    currentPeriodStart: now,
    currentPeriodEnd,
    trialEndsAt,
    history: [
      {
        action: 'created',
        toStatus: useTrial ? 'trialing' : 'active',
        toPlanCode: plan.code,
        note: useTrial ? `Started ${plan.trialDays}-day trial` : 'Activated immediately'
      }
    ]
  });

  return subscription;
}

async function changeSubscriptionPlan(organization, subscriptionId, payload) {
  const subscription = await Subscription.findOne({
    _id: subscriptionId,
    organizationId: organization._id
  });
  if (!subscription) {
    throw ApiError.notFound('Subscription not found for this organization');
  }
  if (!['trialing', 'active'].includes(subscription.status)) {
    throw ApiError.badRequest(`Cannot change plan when subscription is '${subscription.status}'`);
  }

  const newPlan = await Plan.findOne({ code: payload.newPlanCode, isActive: true });
  if (!newPlan) {
    throw ApiError.notFound(`Target plan '${payload.newPlanCode}' not found`);
  }

  const nextSeats = payload.seatCount || subscription.seatCount;
  const oldSnapshot = subscription.planSnapshot;
  const newSnapshot = buildPlanSnapshot(newPlan);

  const oldPriceCents = computeCycleTotalCents(oldSnapshot, subscription.seatCount);
  const newPriceCents = computeCycleTotalCents(newSnapshot, nextSeats);

  let proration = {
    remainingRatio: 1,
    unusedCreditCents: 0,
    newPeriodChargeCents: 0,
    netAmountCents: 0,
    isCredit: false
  };

  if (subscription.status === 'active') {
    proration = calculateProration({
      oldPriceCents,
      newPriceCents,
      periodStart: subscription.currentPeriodStart,
      periodEnd: subscription.currentPeriodEnd,
      changeAt: payload.effectiveAt ? new Date(payload.effectiveAt) : new Date()
    });

    if (proration.netAmountCents < 0) {
      subscription.creditBalanceCents += Math.abs(proration.netAmountCents);
    } else if (proration.netAmountCents > 0) {
      subscription.pendingProrationCents += proration.netAmountCents;
    }
  }

  const prevPlanCode = oldSnapshot.code;
  subscription.planId = newPlan._id;
  subscription.planSnapshot = newSnapshot;
  subscription.seatCount = nextSeats;
  subscription.history.push({
    action: 'plan_changed',
    fromStatus: subscription.status,
    toStatus: subscription.status,
    fromPlanCode: prevPlanCode,
    toPlanCode: newPlan.code,
    prorationNetCents: proration.netAmountCents,
    note: `Switched from ${prevPlanCode} to ${newPlan.code} (${nextSeats} seats)`
  });

  await subscription.save();
  return { subscription, proration };
}

async function cancelSubscription(organization, subscriptionId, payload) {
  const subscription = await Subscription.findOne({
    _id: subscriptionId,
    organizationId: organization._id
  });
  if (!subscription) {
    throw ApiError.notFound('Subscription not found for this organization');
  }
  if (subscription.status === 'canceled' || subscription.status === 'expired') {
    throw ApiError.badRequest(`Subscription is already '${subscription.status}'`);
  }

  if (payload.immediate) {
    subscription.transitionStatus('canceled', {
      action: 'canceled_immediately',
      note: payload.reason || 'Immediate cancellation'
    });
  } else {
    subscription.cancelAtPeriodEnd = true;
    subscription.history.push({
      action: 'cancel_scheduled',
      fromStatus: subscription.status,
      toStatus: subscription.status,
      fromPlanCode: subscription.planSnapshot.code,
      toPlanCode: subscription.planSnapshot.code,
      note: payload.reason || 'Scheduled cancellation at period end'
    });
  }

  await subscription.save();
  return subscription;
}

async function recordMeteredUsage(organization, userId, payload, headerIdempotencyKey) {
  const subscription = await Subscription.findOne({
    organizationId: organization._id,
    status: { $in: ['trialing', 'active', 'past_due'] }
  });
  if (!subscription) {
    throw ApiError.badRequest('No active or trialing subscription found for tenant');
  }

  const idempotencyKey =
    headerIdempotencyKey ||
    payload.idempotencyKey ||
    `auto_${hashPayload({
      orgId: organization._id.toString(),
      metric: payload.metric,
      quantity: payload.quantity,
      recordedAt: payload.recordedAt || new Date().toISOString()
    })}`;

  const existing = await UsageRecord.findOne({
    organizationId: organization._id,
    idempotencyKey
  });
  if (existing) {
    return { record: existing, deduplicated: true };
  }

  const recordedAt = payload.recordedAt ? new Date(payload.recordedAt) : new Date();
  const billingPeriodKey = getBillingPeriodKey(recordedAt);

  const record = await UsageRecord.create({
    organizationId: organization._id,
    subscriptionId: subscription._id,
    metric: payload.metric,
    quantity: payload.quantity,
    billingPeriodKey,
    idempotencyKey,
    recordedBy: userId,
    metadata: payload.metadata || {},
    recordedAt
  });

  return { record, deduplicated: false };
}

async function getTenantUsageSummary(organization, billingPeriodKey) {
  const subscription = await Subscription.findOne({
    organizationId: organization._id,
    status: { $in: ['trialing', 'active', 'past_due', 'paused'] }
  });
  if (!subscription) {
    throw ApiError.notFound('No active subscription found for organization');
  }

  const periodKey = billingPeriodKey || getBillingPeriodKey(new Date());
  const aggregated = await UsageRecord.aggregate([
    {
      $match: {
        organizationId: organization._id,
        subscriptionId: subscription._id,
        billingPeriodKey: periodKey
      }
    },
    {
      $group: {
        _id: '$metric',
        totalQuantity: { $sum: '$quantity' },
        eventCount: { $sum: 1 }
      }
    }
  ]);

  const usageByMetric = Object.fromEntries(aggregated.map((item) => [item._id, item]));
  const apiCallsUsed = usageByMetric.api_calls?.totalQuantity || 0;
  const storageGbUsed = usageByMetric.storage_gb?.totalQuantity || 0;

  const entitlements = subscription.planSnapshot.entitlements || {};
  const rates = subscription.planSnapshot.meteredRates || {};

  return {
    organizationId: organization._id,
    subscriptionId: subscription._id,
    planCode: subscription.planSnapshot.code,
    billingPeriodKey: periodKey,
    metrics: {
      api_calls: {
        eventCount: usageByMetric.api_calls?.eventCount || 0,
        ...calculateUsageOverage(apiCallsUsed, entitlements.apiCallsIncluded || 0, rates.api_calls || 0)
      },
      storage_gb: {
        eventCount: usageByMetric.storage_gb?.eventCount || 0,
        ...calculateUsageOverage(storageGbUsed, entitlements.storageGbIncluded || 0, rates.storage_gb || 0)
      }
    }
  };
}

module.exports = {
  createOrganization,
  listUserOrganizations,
  addOrganizationMember,
  createPlan,
  listActivePlans,
  createSubscription,
  changeSubscriptionPlan,
  cancelSubscription,
  recordMeteredUsage,
  getTenantUsageSummary,
  computeCycleTotalCents
};
