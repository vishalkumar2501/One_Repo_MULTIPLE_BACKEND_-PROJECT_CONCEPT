const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const relayService = require('../services/relay.service');

const publishEvent = asyncHandler(async (req, res) => {
  const ownerId = req.gatewayPrincipal.ownerId;
  const result = await relayService.publishWebhookEvent(ownerId, req.body);

  if (req.body.waitForDelivery === false) {
    return ApiResponse.accepted(res, result, 'Webhook event accepted for async relay');
  }
  return ApiResponse.ok(res, result, 'Webhook event relayed to subscribed endpoints');
});

const listDeliveries = asyncHandler(async (req, res) => {
  const data = await relayService.listDeliveries(req.user.id, req.user.role, req.query);
  ApiResponse.ok(res, data, 'Webhook relay deliveries retrieved');
});

const retryDlq = asyncHandler(async (req, res) => {
  const result = await relayService.retryDeadLetterDeliveries(req.user.id, req.user.role);
  ApiResponse.ok(res, result, 'Dead-letter queue deliveries replayed');
});

const getCircuitBreakers = asyncHandler(async (_req, res) => {
  const snapshot = relayService.getCircuitBreakerSnapshot();
  ApiResponse.ok(res, snapshot, 'Circuit breaker and relay queue diagnostics retrieved');
});

const resetCircuit = asyncHandler(async (req, res) => {
  const circuit = relayService.resetCircuitBreaker(req.params.targetKey);
  ApiResponse.ok(res, { circuit }, `Circuit breaker reset for ${req.params.targetKey}`);
});

module.exports = {
  publishEvent,
  listDeliveries,
  retryDlq,
  getCircuitBreakers,
  resetCircuit
};
