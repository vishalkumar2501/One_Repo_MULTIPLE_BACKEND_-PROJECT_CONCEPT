const Subscription = require('../models/subscription.model');
const ApiError = require('../utils/apiError');
const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const subscriptionService = require('../services/subscription.service');

const createSubscription = asyncHandler(async (req, res) => {
  const subscription = await subscriptionService.createSubscription(req.organization, req.body);
  ApiResponse.created(res, { subscription }, 'Tenant subscription initialized');
});

const getCurrentSubscription = asyncHandler(async (req, res) => {
  const subscription = await Subscription.findOne({ organizationId: req.organization._id }).sort({
    createdAt: -1
  });
  if (!subscription) {
    throw ApiError.notFound('No subscription found for this organization');
  }
  ApiResponse.ok(res, { subscription }, 'Current subscription retrieved');
});

const changePlan = asyncHandler(async (req, res) => {
  const result = await subscriptionService.changeSubscriptionPlan(
    req.organization,
    req.params.id,
    req.body
  );
  ApiResponse.ok(res, result, 'Subscription plan updated with mid-cycle proration');
});

const cancelSubscription = asyncHandler(async (req, res) => {
  const subscription = await subscriptionService.cancelSubscription(
    req.organization,
    req.params.id,
    req.body
  );
  ApiResponse.ok(res, { subscription }, 'Subscription cancellation processed');
});

module.exports = {
  createSubscription,
  getCurrentSubscription,
  changePlan,
  cancelSubscription
};
