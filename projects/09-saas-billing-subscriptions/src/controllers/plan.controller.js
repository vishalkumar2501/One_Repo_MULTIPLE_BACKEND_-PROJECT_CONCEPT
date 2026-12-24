const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const subscriptionService = require('../services/subscription.service');

const createPlan = asyncHandler(async (req, res) => {
  const plan = await subscriptionService.createPlan(req.user.id, req.body);
  ApiResponse.created(res, { plan }, 'SaaS billing plan created');
});

const listPlans = asyncHandler(async (_req, res) => {
  const plans = await subscriptionService.listActivePlans();
  ApiResponse.ok(res, { plans, count: plans.length }, 'Active SaaS plans retrieved');
});

module.exports = {
  createPlan,
  listPlans
};
