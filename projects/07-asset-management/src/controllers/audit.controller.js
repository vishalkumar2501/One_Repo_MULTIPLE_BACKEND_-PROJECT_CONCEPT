const AuditLog = require('../models/auditLog.model');
const lifecycleService = require('../services/lifecycle.service');
const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { buildPagination } = require('../utils/queryHelpers');

const getAuditLogs = asyncHandler(async (req, res) => {
  const { entityType, entityTag, action, targetUser, page = 1, limit = 25 } = req.query;

  const filter = {};
  if (entityType) filter.entityType = entityType;
  if (entityTag) filter.entityTag = entityTag.toUpperCase().trim();
  if (action) filter.action = action;
  if (targetUser) filter.targetUser = targetUser;

  const skip = (page - 1) * limit;
  const [logs, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('targetUser', 'name email department')
      .populate('performedBy', 'name email role'),
    AuditLog.countDocuments(filter)
  ]);

  ApiResponse.ok(
    res,
    { logs, pagination: buildPagination(total, page, limit) },
    'Audit logs retrieved successfully'
  );
});

const getPortfolioSummary = asyncHandler(async (_req, res) => {
  const summary = await lifecycleService.getPortfolioAnalytics();
  ApiResponse.ok(res, summary, 'IT asset & license portfolio summary retrieved successfully');
});

module.exports = {
  getAuditLogs,
  getPortfolioSummary
};
