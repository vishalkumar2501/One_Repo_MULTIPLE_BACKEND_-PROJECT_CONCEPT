const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const Organization = require('../src/models/organization.model');
const Plan = require('../src/models/plan.model');
const Subscription = require('../src/models/subscription.model');
const UsageRecord = require('../src/models/usageRecord.model');
const { generateToken } = require('../src/utils/token');

describe('Project 09 - Plans, Subscriptions FSM, Proration & Metered Usage API Tests', () => {
  let server;
  let baseUrl;
  let originals = {};

  const adminUser = new User({
    _id: '6660a2b8e3f4123456789201',
    name: 'Tenant Admin',
    email: 'admin@tenant.io',
    role: 'org_admin',
    isActive: true
  });

  const org = new Organization({
    _id: '6660a2b8e3f4123456789202',
    name: 'Tenant Corp',
    slug: 'tenant-corp',
    billingEmail: 'billing@tenant.io',
    ownerId: adminUser._id,
    members: [{ userId: adminUser._id, role: 'org_admin' }],
    isActive: true
  });

  const starterPlan = new Plan({
    _id: '6660a2b8e3f4123456789203',
    code: 'STARTER_MONTHLY',
    name: 'Starter',
    billingInterval: 'monthly',
    basePriceCents: 2000,
    seatPriceCents: 500,
    trialDays: 0,
    entitlements: { includedSeats: 2, apiCallsIncluded: 1000, storageGbIncluded: 5 },
    meteredRates: { api_calls: 2, storage_gb: 100 },
    isActive: true
  });

  const proPlan = new Plan({
    _id: '6660a2b8e3f4123456789204',
    code: 'PRO_MONTHLY',
    name: 'Pro',
    billingInterval: 'monthly',
    basePriceCents: 6000,
    seatPriceCents: 1000,
    trialDays: 0,
    entitlements: { includedSeats: 5, apiCallsIncluded: 10000, storageGbIncluded: 50 },
    meteredRates: { api_calls: 1, storage_gb: 50 },
    isActive: true
  });

  const adminToken = generateToken({ id: adminUser._id.toString(), role: 'org_admin' });

  before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  beforeEach(() => {
    originals = {
      UserFindById: User.findById,
      OrgFindById: Organization.findById,
      PlanFindOne: Plan.findOne,
      PlanCreate: Plan.create,
      SubFindOne: Subscription.findOne,
      SubCreate: Subscription.create,
      UsageFindOne: UsageRecord.findOne,
      UsageCreate: UsageRecord.create,
      UsageAggregate: UsageRecord.aggregate
    };

    User.findById = async (id) => (id.toString() === adminUser._id.toString() ? adminUser : null);
    Organization.findById = async (id) => (id.toString() === org._id.toString() ? org : null);
  });

  afterEach(() => {
    User.findById = originals.UserFindById;
    Organization.findById = originals.OrgFindById;
    Plan.findOne = originals.PlanFindOne;
    Plan.create = originals.PlanCreate;
    Subscription.findOne = originals.SubFindOne;
    Subscription.create = originals.SubCreate;
    UsageRecord.findOne = originals.UsageFindOne;
    UsageRecord.create = originals.UsageCreate;
    UsageRecord.aggregate = originals.UsageAggregate;
  });

  test('Subscription.transitionStatus() should enforce finite state machine transitions', () => {
    const sub = new Subscription({
      organizationId: org._id,
      planId: starterPlan._id,
      planSnapshot: {
        code: starterPlan.code,
        name: starterPlan.name,
        billingInterval: 'monthly',
        basePriceCents: 2000
      },
      status: 'trialing',
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 30 * 86400000)
    });

    assert.throws(() => sub.transitionStatus('paused'), /Invalid subscription status transition/);
    sub.transitionStatus('active');
    sub.transitionStatus('past_due');
    sub.transitionStatus('active');
    assert.strictEqual(sub.status, 'active');
    assert.strictEqual(sub.history.length, 3);
  });

  test('PATCH /api/v1/subscriptions/:id/plan should compute mid-cycle proration on upgrade', async () => {
    const periodStart = new Date(Date.now() - 15 * 86400000);
    const periodEnd = new Date(Date.now() + 15 * 86400000);

    const activeSub = new Subscription({
      _id: '6660a2b8e3f4123456789205',
      organizationId: org._id,
      planId: starterPlan._id,
      planSnapshot: {
        code: starterPlan.code,
        name: starterPlan.name,
        billingInterval: 'monthly',
        basePriceCents: 2000,
        seatPriceCents: 500,
        entitlements: starterPlan.entitlements,
        meteredRates: starterPlan.meteredRates
      },
      status: 'active',
      seatCount: 2,
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd
    });
    activeSub.save = async () => activeSub;

    Subscription.findOne = async () => activeSub;
    Plan.findOne = async () => proPlan;

    const res = await fetch(`${baseUrl}/api/v1/subscriptions/${activeSub._id}/plan`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
        'X-Organization-Id': org._id.toString()
      },
      body: JSON.stringify({
        newPlanCode: 'PRO_MONTHLY',
        seatCount: 4,
        effectiveAt: new Date(periodStart.getTime() + 15 * 86400000).toISOString()
      })
    });
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.data.subscription.planSnapshot.code, 'PRO_MONTHLY');
    assert.strictEqual(body.data.proration.netAmountCents, 2000);
    assert.strictEqual(body.data.subscription.pendingProrationCents, 2000);
  });

  test('POST /api/v1/usage should deduplicate repeated idempotency-key requests', async () => {
    const activeSub = new Subscription({
      _id: '6660a2b8e3f4123456789206',
      organizationId: org._id,
      planId: starterPlan._id,
      planSnapshot: {
        code: starterPlan.code,
        name: starterPlan.name,
        billingInterval: 'monthly',
        basePriceCents: 2000,
        entitlements: starterPlan.entitlements,
        meteredRates: starterPlan.meteredRates
      },
      status: 'active',
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 30 * 86400000)
    });

    const storedRecords = [];
    Subscription.findOne = async () => activeSub;
    UsageRecord.findOne = async ({ idempotencyKey }) =>
      storedRecords.find((r) => r.idempotencyKey === idempotencyKey) || null;
    UsageRecord.create = async (doc) => {
      const rec = new UsageRecord(doc);
      storedRecords.push(rec);
      return rec;
    };

    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
      'X-Organization-Id': org._id.toString(),
      'Idempotency-Key': 'usage_req_001'
    };

    const firstRes = await fetch(`${baseUrl}/api/v1/usage`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ metric: 'api_calls', quantity: 500 })
    });
    const firstBody = await firstRes.json();

    assert.strictEqual(firstRes.status, 201);
    assert.strictEqual(firstBody.data.deduplicated, false);

    const retryRes = await fetch(`${baseUrl}/api/v1/usage`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ metric: 'api_calls', quantity: 500 })
    });
    const retryBody = await retryRes.json();

    assert.strictEqual(retryRes.status, 200);
    assert.strictEqual(retryBody.data.deduplicated, true);
    assert.strictEqual(storedRecords.length, 1);
  });
});
