/**
 * Integer-cents billing math: proration, usage overage, and invoice totals.
 * Avoids floating-point drift by keeping all monetary values in integer cents.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Calculates mid-cycle proration credit for the unused time on the old plan
 * and prorated charge for the remaining time on the new plan.
 *
 * @param {object} params
 * @param {number} params.oldPriceCents - Total cents of the previous plan for the billing cycle
 * @param {number} params.newPriceCents - Total cents of the new plan for the billing cycle
 * @param {Date|string|number} params.periodStart - Start of current billing period
 * @param {Date|string|number} params.periodEnd - End of current billing period
 * @param {Date|string|number} [params.changeAt=new Date()] - Effective timestamp of plan change
 * @returns {{
 *   remainingRatio: number,
 *   unusedCreditCents: number,
 *   newPeriodChargeCents: number,
 *   netAmountCents: number,
 *   isCredit: boolean
 * }}
 */
function calculateProration({ oldPriceCents, newPriceCents, periodStart, periodEnd, changeAt = new Date() }) {
  const startMs = new Date(periodStart).getTime();
  const endMs = new Date(periodEnd).getTime();
  const changeMs = new Date(changeAt).getTime();

  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    throw new Error('Invalid billing period window for proration');
  }
  if (!Number.isInteger(oldPriceCents) || oldPriceCents < 0 || !Number.isInteger(newPriceCents) || newPriceCents < 0) {
    throw new Error('Plan prices must be non-negative integers in cents');
  }

  const totalDurationMs = endMs - startMs;
  const clampedChangeMs = Math.min(Math.max(changeMs, startMs), endMs);
  const remainingMs = endMs - clampedChangeMs;
  const remainingRatio = Number((remainingMs / totalDurationMs).toFixed(6));

  const unusedCreditCents = Math.round(oldPriceCents * remainingRatio);
  const newPeriodChargeCents = Math.round(newPriceCents * remainingRatio);
  const netAmountCents = newPeriodChargeCents - unusedCreditCents;

  return {
    remainingRatio,
    unusedCreditCents,
    newPeriodChargeCents,
    netAmountCents,
    isCredit: netAmountCents < 0
  };
}

/**
 * Computes billable overage units and total overage cents above included entitlement.
 *
 * @param {number} totalUsed
 * @param {number} includedQuota
 * @param {number} unitPriceCents
 * @returns {{ totalUsed: number, includedQuota: number, overageUnits: number, unitPriceCents: number, overageCents: number }}
 */
function calculateUsageOverage(totalUsed, includedQuota, unitPriceCents) {
  const safeUsed = Math.max(0, Number(totalUsed) || 0);
  const safeIncluded = Math.max(0, Number(includedQuota) || 0);
  const safeRate = Math.max(0, Math.round(Number(unitPriceCents) || 0));

  const overageUnits = Math.max(0, safeUsed - safeIncluded);
  const overageCents = Math.round(overageUnits * safeRate);

  return {
    totalUsed: safeUsed,
    includedQuota: safeIncluded,
    overageUnits,
    unitPriceCents: safeRate,
    overageCents
  };
}

/**
 * Calculates invoice subtotal, tax (in basis points, e.g., 1000 bps = 10%),
 * credit application, and final amount due in integer cents.
 *
 * @param {Array<{ amountCents: number }>} lineItems
 * @param {number} [taxRateBps=0]
 * @param {number} [availableCreditCents=0]
 */
function calculateInvoiceTotals(lineItems = [], taxRateBps = 0, availableCreditCents = 0) {
  const subtotalCents = lineItems.reduce((sum, item) => sum + Math.round(Number(item.amountCents) || 0), 0);
  const taxableSubtotal = Math.max(0, subtotalCents);
  const safeTaxBps = Math.max(0, Math.round(Number(taxRateBps) || 0));
  const taxCents = Math.round((taxableSubtotal * safeTaxBps) / 10000);
  const grossTotalCents = taxableSubtotal + taxCents;

  const creditAppliedCents = Math.min(Math.max(0, Math.round(Number(availableCreditCents) || 0)), grossTotalCents);
  const amountDueCents = Math.max(0, grossTotalCents - creditAppliedCents);
  const remainingCreditCents = Math.max(0, Math.round(Number(availableCreditCents) || 0) - creditAppliedCents);

  return {
    subtotalCents,
    taxCents,
    grossTotalCents,
    creditAppliedCents,
    amountDueCents,
    remainingCreditCents
  };
}

/**
 * Computes period end timestamp for monthly (30d) or yearly (365d) intervals.
 */
function addBillingInterval(startDate, interval = 'monthly') {
  const start = new Date(startDate);
  const days = interval === 'yearly' ? 365 : 30;
  return new Date(start.getTime() + days * DAY_MS);
}

/**
 * Generates deterministic YYYY-MM period key for usage aggregation.
 */
function getBillingPeriodKey(date = new Date()) {
  const d = new Date(date);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

module.exports = {
  calculateProration,
  calculateUsageOverage,
  calculateInvoiceTotals,
  addBillingInterval,
  getBillingPeriodKey
};
