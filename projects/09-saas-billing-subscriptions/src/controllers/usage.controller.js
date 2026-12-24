const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const subscriptionService = require('../services/subscription.service');

const recordUsage = asyncHandler(async (req, res) => {
  const headerKey = req.headers['idempotency-key'];
  const result = await subscriptionService.recordMeteredUsage(
    req.organization,
    req.user.id,
    req.body,
    typeof headerKey === 'string' ? headerKey : undefined
  );

  if (result.deduplicated) {
    return ApiResponse.ok(res, result, 'Idempotent usage event already recorded');
  }
  return ApiResponse.created(res, result, 'Metered usage event recorded');
});

const getUsageSummary = asyncHandler(async (req, res) => {
  const summary = await subscriptionService.getTenantUsageSummary(
    req.organization,
    req.query.billingPeriodKey
  );
  ApiResponse.ok(res, summary, 'Tenant usage summary & overage estimate retrieved');
});

module.exports = {
  recordUsage,
  getUsageSummary
};
