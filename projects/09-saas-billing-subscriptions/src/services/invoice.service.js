const Invoice = require('../models/invoice.model');
const Subscription = require('../models/subscription.model');
const UsageRecord = require('../models/usageRecord.model');
const WebhookEvent = require('../models/webhookEvent.model');
const ApiError = require('../utils/apiError');
const { withTransaction } = require('../config/db');
const {
  calculateUsageOverage,
  calculateInvoiceTotals,
  getBillingPeriodKey
} = require('../utils/proration');
const { hashPayload } = require('../utils/idempotency');
const { buildPagination } = require('../utils/queryHelpers');

async function generateTenantInvoice(organization, payload = {}, headerIdempotencyKey) {
  const subscription = await Subscription.findOne({
    organizationId: organization._id,
    status: { $in: ['trialing', 'active', 'past_due'] }
  });
  if (!subscription) {
    throw ApiError.notFound('No active subscription found for invoice generation');
  }

  const periodKey = payload.billingPeriodKey || getBillingPeriodKey(new Date());
  const idempotencyKey =
    headerIdempotencyKey || payload.idempotencyKey || `inv_${subscription._id}_${periodKey}`;

  const existingInvoice = await Invoice.findOne({
    organizationId: organization._id,
    idempotencyKey
  });
  if (existingInvoice) {
    return { invoice: existingInvoice, deduplicated: true };
  }

  const snapshot = subscription.planSnapshot;
  const lineItems = [];

  lineItems.push({
    type: 'base_plan',
    description: `${snapshot.name} (${snapshot.billingInterval}) base subscription`,
    quantity: 1,
    unitPriceCents: snapshot.basePriceCents,
    amountCents: snapshot.basePriceCents
  });

  const includedSeats = snapshot.entitlements?.includedSeats || 1;
  const extraSeats = Math.max(0, (subscription.seatCount || 1) - includedSeats);
  if (extraSeats > 0 && snapshot.seatPriceCents > 0) {
    lineItems.push({
      type: 'extra_seats',
      description: `Additional seats (${extraSeats} × ${snapshot.seatPriceCents}¢)`,
      quantity: extraSeats,
      unitPriceCents: snapshot.seatPriceCents,
      amountCents: extraSeats * snapshot.seatPriceCents
    });
  }

  if (subscription.pendingProrationCents && subscription.pendingProrationCents !== 0) {
    lineItems.push({
      type: 'proration_adjustment',
      description: 'Mid-cycle plan change proration adjustment',
      quantity: 1,
      unitPriceCents: subscription.pendingProrationCents,
      amountCents: subscription.pendingProrationCents
    });
  }

  const usageAgg = await UsageRecord.aggregate([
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
        totalQuantity: { $sum: '$quantity' }
      }
    }
  ]);

  const usageMap = Object.fromEntries(usageAgg.map((u) => [u._id, u.totalQuantity]));
  const entitlements = snapshot.entitlements || {};
  const rates = snapshot.meteredRates || {};

  const apiOverage = calculateUsageOverage(
    usageMap.api_calls || 0,
    entitlements.apiCallsIncluded || 0,
    rates.api_calls || 0
  );
  if (apiOverage.overageCents > 0) {
    lineItems.push({
      type: 'usage_overage',
      metric: 'api_calls',
      description: `API calls overage (${apiOverage.overageUnits} units above ${apiOverage.includedQuota})`,
      quantity: apiOverage.overageUnits,
      unitPriceCents: apiOverage.unitPriceCents,
      amountCents: apiOverage.overageCents
    });
  }

  const storageOverage = calculateUsageOverage(
    usageMap.storage_gb || 0,
    entitlements.storageGbIncluded || 0,
    rates.storage_gb || 0
  );
  if (storageOverage.overageCents > 0) {
    lineItems.push({
      type: 'usage_overage',
      metric: 'storage_gb',
      description: `Storage GB overage (${storageOverage.overageUnits} GB above ${storageOverage.includedQuota} GB)`,
      quantity: storageOverage.overageUnits,
      unitPriceCents: storageOverage.unitPriceCents,
      amountCents: storageOverage.overageCents
    });
  }

  const totals = calculateInvoiceTotals(
    lineItems,
    organization.taxRateBps || 0,
    subscription.creditBalanceCents || 0
  );

  const dueAt = new Date(Date.now() + 7 * 86400000);
  const autoPaid = totals.amountDueCents === 0;

  const invoice = await withTransaction(async (session) => {
    const opts = session ? { session } : {};
    const [created] = await Invoice.create(
      [
        {
          organizationId: organization._id,
          subscriptionId: subscription._id,
          billingPeriodKey: periodKey,
          currency: organization.currency || snapshot.currency || 'USD',
          status: autoPaid ? 'paid' : 'open',
          lineItems,
          subtotalCents: totals.subtotalCents,
          taxRateBps: organization.taxRateBps || 0,
          taxCents: totals.taxCents,
          creditAppliedCents: totals.creditAppliedCents,
          amountDueCents: totals.amountDueCents,
          amountPaidCents: autoPaid ? 0 : 0,
          idempotencyKey,
          dueAt,
          paidAt: autoPaid ? new Date() : null
        }
      ],
      opts
    );

    subscription.creditBalanceCents = totals.remainingCreditCents;
    subscription.pendingProrationCents = 0;
    await subscription.save(opts);

    return created;
  });

  return { invoice, deduplicated: false };
}

async function listTenantInvoices(organization, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const filter = { organizationId: organization._id };
  if (query.status) filter.status = query.status;
  if (query.billingPeriodKey) filter.billingPeriodKey = query.billingPeriodKey;

  const [invoices, total] = await Promise.all([
    Invoice.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Invoice.countDocuments(filter)
  ]);

  return {
    invoices,
    pagination: buildPagination(total, page, limit)
  };
}

async function getTenantInvoiceById(organization, invoiceId) {
  const invoice = await Invoice.findOne({ _id: invoiceId, organizationId: organization._id });
  if (!invoice) {
    throw ApiError.notFound('Invoice not found for this organization');
  }
  return invoice;
}

/**
 * Idempotent payment webhook processor.
 * Deduplicates repeated provider deliveries by unique `providerEventId` and
 * updates Invoice & Subscription states atomically.
 */
async function processPaymentWebhookEvent(payload) {
  const { eventId, eventType, invoiceId, amountPaidCents, paymentReference, failureReason } = payload;
  const payloadHash = hashPayload(payload);

  const existingEvent = await WebhookEvent.findOne({ providerEventId: eventId });
  if (existingEvent) {
    if (existingEvent.payloadHash !== payloadHash) {
      throw ApiError.conflict(
        `Idempotency conflict: eventId '${eventId}' already processed with a different payload`
      );
    }
    existingEvent.deliveryAttempts += 1;
    await existingEvent.save();
    return {
      deduplicated: true,
      webhookEvent: existingEvent,
      invoice: existingEvent.invoiceId ? await Invoice.findById(existingEvent.invoiceId) : null
    };
  }

  const invoice = await Invoice.findById(invoiceId);
  if (!invoice) {
    const ignoredEvent = await WebhookEvent.create({
      providerEventId: eventId,
      eventType,
      payloadHash,
      status: 'ignored',
      processingNote: `Invoice '${invoiceId}' not found`
    });
    return { deduplicated: false, webhookEvent: ignoredEvent, invoice: null };
  }

  return withTransaction(async (session) => {
    const opts = session ? { session } : {};
    const subscription = await Subscription.findById(invoice.subscriptionId, null, opts);
    let note = '';

    if (eventType === 'invoice.payment_succeeded') {
      if (invoice.status === 'void') {
        throw ApiError.badRequest('Cannot settle a voided invoice');
      }
      invoice.status = 'paid';
      invoice.amountPaidCents =
        amountPaidCents !== undefined ? amountPaidCents : invoice.amountDueCents;
      invoice.paidAt = new Date();
      invoice.paymentReference = paymentReference || `pay_${eventId}`;
      invoice.lastPaymentError = null;
      await invoice.save(opts);

      if (subscription && ['trialing', 'past_due', 'paused'].includes(subscription.status)) {
        subscription.transitionStatus('active', {
          action: 'payment_settled',
          note: `Settled invoice ${invoice.invoiceNumber}`
        });
        await subscription.save(opts);
      }
      note = `Invoice ${invoice.invoiceNumber} marked paid`;
    } else if (eventType === 'invoice.payment_failed') {
      invoice.attemptCount += 1;
      invoice.lastPaymentError = failureReason || 'Card declined by issuer';
      if (invoice.attemptCount >= 4) {
        invoice.status = 'uncollectible';
      }
      await invoice.save(opts);

      if (subscription && ['trialing', 'active'].includes(subscription.status)) {
        subscription.transitionStatus('past_due', {
          action: 'payment_failed',
          note: invoice.lastPaymentError
        });
        await subscription.save(opts);
      }
      note = `Payment failed (attempt ${invoice.attemptCount})`;
    } else if (eventType === 'invoice.voided') {
      invoice.status = 'void';
      await invoice.save(opts);
      note = `Invoice ${invoice.invoiceNumber} voided`;
    }

    const [webhookEvent] = await WebhookEvent.create(
      [
        {
          providerEventId: eventId,
          eventType,
          payloadHash,
          organizationId: invoice.organizationId,
          invoiceId: invoice._id,
          status: 'processed',
          processingNote: note
        }
      ],
      opts
    );

    return { deduplicated: false, webhookEvent, invoice };
  });
}

async function getTenantRevenueAnalytics(organization) {
  const [invoiceStats, activeSubs] = await Promise.all([
    Invoice.aggregate([
      { $match: { organizationId: organization._id } },
      {
        $facet: {
          byStatus: [
            {
              $group: {
                _id: '$status',
                count: { $sum: 1 },
                totalDueCents: { $sum: '$amountDueCents' },
                totalPaidCents: { $sum: '$amountPaidCents' },
                totalTaxCents: { $sum: '$taxCents' }
              }
            }
          ],
          overageBreakdown: [
            { $unwind: '$lineItems' },
            { $match: { 'lineItems.type': 'usage_overage' } },
            {
              $group: {
                _id: '$lineItems.metric',
                totalOverageUnits: { $sum: '$lineItems.quantity' },
                totalOverageCents: { $sum: '$lineItems.amountCents' }
              }
            }
          ]
        }
      }
    ]),
    Subscription.find({
      organizationId: organization._id,
      status: { $in: ['active', 'trialing'] }
    })
  ]);

  const mrrCents = activeSubs.reduce((sum, sub) => {
    const snap = sub.planSnapshot;
    const included = snap.entitlements?.includedSeats || 1;
    const extraSeats = Math.max(0, (sub.seatCount || 1) - included);
    const cycleTotal = snap.basePriceCents + extraSeats * (snap.seatPriceCents || 0);
    const monthlyEquivalent =
      snap.billingInterval === 'yearly' ? Math.round(cycleTotal / 12) : cycleTotal;
    return sum + monthlyEquivalent;
  }, 0);

  const facet = invoiceStats[0] || { byStatus: [], overageBreakdown: [] };
  return {
    organizationId: organization._id,
    currency: organization.currency || 'USD',
    mrrCents,
    arrCents: mrrCents * 12,
    invoiceStatusBreakdown: facet.byStatus,
    usageOverageRevenue: facet.overageBreakdown
  };
}

module.exports = {
  generateTenantInvoice,
  listTenantInvoices,
  getTenantInvoiceById,
  processPaymentWebhookEvent,
  getTenantRevenueAnalytics
};
