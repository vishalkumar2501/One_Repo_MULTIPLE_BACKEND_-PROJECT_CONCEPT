const { test, describe } = require('node:test');
const assert = require('node:assert');
const {
  calculateProration,
  calculateUsageOverage,
  calculateInvoiceTotals
} = require('../src/utils/proration');
const {
  signWebhookPayload,
  verifyWebhookSignature
} = require('../src/utils/idempotency');

describe('Project 09 - Proration Math & HMAC Webhook Idempotency Unit Tests', () => {
  test('calculateProration should compute exact mid-cycle upgrade charge in cents', () => {
    const start = new Date('2026-12-01T00:00:00Z');
    const end = new Date('2026-12-31T00:00:00Z');
    const midpoint = new Date('2026-12-16T00:00:00Z');

    const result = calculateProration({
      oldPriceCents: 2000,
      newPriceCents: 5000,
      periodStart: start,
      periodEnd: end,
      changeAt: midpoint
    });

    assert.strictEqual(result.remainingRatio, 0.5);
    assert.strictEqual(result.unusedCreditCents, 1000);
    assert.strictEqual(result.newPeriodChargeCents, 2500);
    assert.strictEqual(result.netAmountCents, 1500);
    assert.strictEqual(result.isCredit, false);
  });

  test('calculateProration should return negative netAmountCents on downgrade', () => {
    const start = new Date('2026-12-01T00:00:00Z');
    const end = new Date('2026-12-31T00:00:00Z');
    const midpoint = new Date('2026-12-16T00:00:00Z');

    const result = calculateProration({
      oldPriceCents: 6000,
      newPriceCents: 2000,
      periodStart: start,
      periodEnd: end,
      changeAt: midpoint
    });

    assert.strictEqual(result.netAmountCents, -2000);
    assert.strictEqual(result.isCredit, true);
  });

  test('calculateUsageOverage & calculateInvoiceTotals should apply tax and credits accurately', () => {
    const overage = calculateUsageOverage(15000, 10000, 2);
    assert.strictEqual(overage.overageUnits, 5000);
    assert.strictEqual(overage.overageCents, 10000);

    const totals = calculateInvoiceTotals(
      [{ amountCents: 5000 }, { amountCents: overage.overageCents }],
      1000, // 10% tax
      2500 // $25.00 credit
    );

    assert.strictEqual(totals.subtotalCents, 15000);
    assert.strictEqual(totals.taxCents, 1500);
    assert.strictEqual(totals.grossTotalCents, 16500);
    assert.strictEqual(totals.creditAppliedCents, 2500);
    assert.strictEqual(totals.amountDueCents, 14000);
    assert.strictEqual(totals.remainingCreditCents, 0);
  });

  test('signWebhookPayload & verifyWebhookSignature should enforce HMAC and replay window', () => {
    const payload = { eventId: 'evt_1001', eventType: 'invoice.payment_succeeded' };
    const nowSec = 1798100000;
    const signed = signWebhookPayload(payload, nowSec, 'test_secret_123');

    const validResult = verifyWebhookSignature({
      payload,
      signatureHeader: signed.header,
      secret: 'test_secret_123',
      nowSeconds: nowSec + 30
    });
    assert.strictEqual(validResult.valid, true);

    const expiredResult = verifyWebhookSignature({
      payload,
      signatureHeader: signed.header,
      secret: 'test_secret_123',
      toleranceSeconds: 300,
      nowSeconds: nowSec + 600
    });
    assert.strictEqual(expiredResult.valid, false);
    assert.match(expiredResult.reason, /tolerance window/);
  });
});
