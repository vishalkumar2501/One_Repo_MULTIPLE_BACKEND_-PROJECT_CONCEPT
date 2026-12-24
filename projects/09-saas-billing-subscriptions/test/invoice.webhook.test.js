const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const Organization = require('../src/models/organization.model');
const Subscription = require('../src/models/subscription.model');
const UsageRecord = require('../src/models/usageRecord.model');
const Invoice = require('../src/models/invoice.model');
const WebhookEvent = require('../src/models/webhookEvent.model');
const { generateToken } = require('../src/utils/token');
const { signWebhookPayload } = require('../src/utils/idempotency');

describe('Project 09 - Invoicing Engine, Idempotent Payment Webhooks & MRR Analytics Tests', () => {
  let server;
  let baseUrl;
  let originals = {};

  const adminUser = new User({
    _id: '6660a2b8e3f4123456789301',
    name: 'Billing Admin',
    email: 'billing-admin@acme.io',
    role: 'org_admin',
    isActive: true
  });

  const org = new Organization({
    _id: '6660a2b8e3f4123456789302',
    name: 'ScaleUp Inc',
    slug: 'scaleup-inc',
    billingEmail: 'ap@scaleup.io',
    currency: 'USD',
    taxRateBps: 1000, // 10%
    ownerId: adminUser._id,
    members: [{ userId: adminUser._id, role: 'org_admin' }],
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
      SubFindOne: Subscription.findOne,
      SubFindById: Subscription.findById,
      SubFind: Subscription.find,
      UsageAggregate: UsageRecord.aggregate,
      InvoiceFindOne: Invoice.findOne,
      InvoiceCreate: Invoice.create,
      InvoiceFindById: Invoice.findById,
      InvoiceAggregate: Invoice.aggregate,
      WebhookFindOne: WebhookEvent.findOne,
      WebhookCreate: WebhookEvent.create
    };

    User.findById = async (id) => (id.toString() === adminUser._id.toString() ? adminUser : null);
    Organization.findById = async (id) => (id.toString() === org._id.toString() ? org : null);
  });

  afterEach(() => {
    User.findById = originals.UserFindById;
    Organization.findById = originals.OrgFindById;
    Subscription.findOne = originals.SubFindOne;
    Subscription.findById = originals.SubFindById;
    Subscription.find = originals.SubFind;
    UsageRecord.aggregate = originals.UsageAggregate;
    Invoice.findOne = originals.InvoiceFindOne;
    Invoice.create = originals.InvoiceCreate;
    Invoice.findById = originals.InvoiceFindById;
    Invoice.aggregate = originals.InvoiceAggregate;
    WebhookEvent.findOne = originals.WebhookFindOne;
    WebhookEvent.create = originals.WebhookCreate;
  });

  test('POST /api/v1/invoices/generate should aggregate base plan, overage, tax, and credits', async () => {
    const sub = new Subscription({
      _id: '6660a2b8e3f4123456789303',
      organizationId: org._id,
      planId: '6660a2b8e3f4123456789304',
      planSnapshot: {
        code: 'PRO_MONTHLY',
        name: 'Pro',
        billingInterval: 'monthly',
        basePriceCents: 5000,
        seatPriceCents: 1000,
        entitlements: { includedSeats: 3, apiCallsIncluded: 1000, storageGbIncluded: 10 },
        meteredRates: { api_calls: 2, storage_gb: 100 }
      },
      status: 'active',
      seatCount: 4, // 1 extra seat = +1000
      creditBalanceCents: 1500,
      pendingProrationCents: 0,
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 30 * 86400000)
    });
    sub.save = async () => sub;

    Subscription.findOne = async () => sub;
    Invoice.findOne = async () => null;
    UsageRecord.aggregate = async () => [
      { _id: 'api_calls', totalQuantity: 1500 }, // 500 overage * 2 = 1000
      { _id: 'storage_gb', totalQuantity: 10 } // 0 overage
    ];
    Invoice.create = async (docs) => {
      const doc = Array.isArray(docs) ? docs[0] : docs;
      return [new Invoice(doc)];
    };

    const res = await fetch(`${baseUrl}/api/v1/invoices/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
        'X-Organization-Id': org._id.toString()
      },
      body: JSON.stringify({ billingPeriodKey: '2026-12' })
    });
    const body = await res.json();

    // Subtotal: 5000 (base) + 1000 (seat) + 1000 (overage) = 7000; tax 10% = 700; gross = 7700; credit = 1500 -> due = 6200
    assert.strictEqual(res.status, 201);
    assert.strictEqual(body.data.invoice.subtotalCents, 7000);
    assert.strictEqual(body.data.invoice.taxCents, 700);
    assert.strictEqual(body.data.invoice.creditAppliedCents, 1500);
    assert.strictEqual(body.data.invoice.amountDueCents, 6200);
    assert.strictEqual(sub.creditBalanceCents, 0);
  });

  test('POST /api/v1/webhooks/payment-events should reject bad signature (401) and deduplicate retries', async () => {
    const sub = new Subscription({
      _id: '6660a2b8e3f4123456789305',
      organizationId: org._id,
      planId: '6660a2b8e3f4123456789304',
      planSnapshot: {
        code: 'PRO_MONTHLY',
        name: 'Pro',
        billingInterval: 'monthly',
        basePriceCents: 5000
      },
      status: 'past_due',
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 30 * 86400000)
    });
    sub.save = async () => sub;

    const invoice = new Invoice({
      _id: '6660a2b8e3f4123456789306',
      organizationId: org._id,
      subscriptionId: sub._id,
      billingPeriodKey: '2026-12',
      status: 'open',
      subtotalCents: 5000,
      amountDueCents: 5500,
      dueAt: new Date(Date.now() + 86400000)
    });
    invoice.save = async () => invoice;

    const webhookEvents = [];
    Invoice.findById = async () => invoice;
    Subscription.findById = async () => sub;
    WebhookEvent.findOne = async ({ providerEventId }) =>
      webhookEvents.find((e) => e.providerEventId === providerEventId) || null;
    WebhookEvent.create = async (docs) => {
      const doc = Array.isArray(docs) ? docs[0] : docs;
      const ev = new WebhookEvent(doc);
      ev.save = async () => ev;
      webhookEvents.push(ev);
      return [ev];
    };

    const payload = {
      eventId: 'evt_pay_9001',
      eventType: 'invoice.payment_succeeded',
      invoiceId: invoice._id.toString(),
      amountPaidCents: 5500,
      paymentReference: 'ch_abc123'
    };

    const badRes = await fetch(`${baseUrl}/api/v1/webhooks/payment-events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Billing-Signature': 't=1798100000,v1=invalid_hex'
      },
      body: JSON.stringify(payload)
    });
    assert.strictEqual(badRes.status, 401);

    const signed = signWebhookPayload(payload);
    const okRes = await fetch(`${baseUrl}/api/v1/webhooks/payment-events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Billing-Signature': signed.header
      },
      body: JSON.stringify(payload)
    });
    const okBody = await okRes.json();

    assert.strictEqual(okRes.status, 200);
    assert.strictEqual(okBody.data.deduplicated, false);
    assert.strictEqual(invoice.status, 'paid');
    assert.strictEqual(sub.status, 'active');

    // Replay same eventId -> idempotent deduplication
    const retryRes = await fetch(`${baseUrl}/api/v1/webhooks/payment-events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Billing-Signature': signed.header
      },
      body: JSON.stringify(payload)
    });
    const retryBody = await retryRes.json();

    assert.strictEqual(retryRes.status, 200);
    assert.strictEqual(retryBody.data.deduplicated, true);
    assert.strictEqual(retryBody.data.webhookEvent.deliveryAttempts, 2);
  });

  test('GET /api/v1/invoices/analytics/revenue should return MRR, ARR, and invoice breakdown', async () => {
    Invoice.aggregate = async () => [
      {
        byStatus: [{ _id: 'paid', count: 2, totalDueCents: 12000, totalPaidCents: 12000, totalTaxCents: 1000 }],
        overageBreakdown: [{ _id: 'api_calls', totalOverageUnits: 500, totalOverageCents: 1000 }]
      }
    ];
    Subscription.find = async () => [
      new Subscription({
        organizationId: org._id,
        planId: '6660a2b8e3f4123456789304',
        planSnapshot: {
          code: 'PRO_MONTHLY',
          name: 'Pro',
          billingInterval: 'monthly',
          basePriceCents: 5000,
          seatPriceCents: 1000,
          entitlements: { includedSeats: 3 }
        },
        status: 'active',
        seatCount: 5,
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 30 * 86400000)
      })
    ];

    const res = await fetch(`${baseUrl}/api/v1/invoices/analytics/revenue`, {
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'X-Organization-Id': org._id.toString()
      }
    });
    const body = await res.json();

    // 5000 + (5-3)*1000 = 7000 MRR -> 84000 ARR
    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.data.mrrCents, 7000);
    assert.strictEqual(body.data.arrCents, 84000);
    assert.strictEqual(body.data.invoiceStatusBreakdown[0]._id, 'paid');
  });
});
