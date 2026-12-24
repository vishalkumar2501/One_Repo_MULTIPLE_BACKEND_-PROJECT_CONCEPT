const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const relayService = require('../services/relay.service');

const createEndpoint = asyncHandler(async (req, res) => {
  const endpoint = await relayService.createWebhookEndpoint(req.user.id, req.body);
  ApiResponse.created(res, { endpoint }, 'Webhook endpoint registered');
});

const listEndpoints = asyncHandler(async (req, res) => {
  const endpoints = await relayService.listWebhookEndpoints(req.user.id, req.user.role);
  ApiResponse.ok(res, { endpoints, count: endpoints.length }, 'Webhook endpoints retrieved');
});

const updateEndpoint = asyncHandler(async (req, res) => {
  const endpoint = await relayService.updateWebhookEndpoint(
    req.user.id,
    req.user.role,
    req.params.id,
    req.body
  );
  ApiResponse.ok(res, { endpoint }, 'Webhook endpoint updated');
});

const rotateSecret = asyncHandler(async (req, res) => {
  const endpoint = await relayService.rotateEndpointSecret(
    req.user.id,
    req.user.role,
    req.params.id
  );
  ApiResponse.ok(res, { endpoint }, 'Webhook signing secret rotated');
});

module.exports = {
  createEndpoint,
  listEndpoints,
  updateEndpoint,
  rotateSecret
};
