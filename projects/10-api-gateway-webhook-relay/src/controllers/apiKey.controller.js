const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const relayService = require('../services/relay.service');

const createApiKey = asyncHandler(async (req, res) => {
  const result = await relayService.createApiKey(req.user.id, req.body);
  ApiResponse.created(
    res,
    {
      apiKey: result.apiKey,
      rawKey: result.rawKey
    },
    'Gateway API key generated. Save rawKey now; it will not be shown again.'
  );
});

const listApiKeys = asyncHandler(async (req, res) => {
  const keys = await relayService.listUserApiKeys(req.user.id);
  ApiResponse.ok(res, { apiKeys: keys, count: keys.length }, 'API keys retrieved');
});

const revokeApiKey = asyncHandler(async (req, res) => {
  const apiKey = await relayService.revokeApiKey(req.user.id, req.params.id);
  ApiResponse.ok(res, { apiKey }, 'API key revoked');
});

module.exports = {
  createApiKey,
  listApiKeys,
  revokeApiKey
};
