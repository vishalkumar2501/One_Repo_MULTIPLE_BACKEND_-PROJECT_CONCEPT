const analyticsService = require('../services/analytics.service');
const { urlCache } = require('../utils/cache');
const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');

const getOverview = asyncHandler(async (req, res) => {
  const data = await analyticsService.getOverviewAnalytics(req.user);
  ApiResponse.ok(res, data, 'Overview analytics retrieved successfully');
});

const getUrlAnalytics = asyncHandler(async (req, res) => {
  const days = Math.min(365, Math.max(1, parseInt(req.query.days || '30', 10)));
  const data = await analyticsService.getLinkAnalytics({
    shortCode: req.params.code,
    user: req.user,
    days
  });
  ApiResponse.ok(res, data, 'Link click analytics retrieved successfully');
});

const getCacheDiagnostics = asyncHandler(async (_req, res) => {
  ApiResponse.ok(res, { cache: urlCache.stats() }, 'Cache diagnostics retrieved successfully');
});

module.exports = {
  getOverview,
  getUrlAnalytics,
  getCacheDiagnostics
};
