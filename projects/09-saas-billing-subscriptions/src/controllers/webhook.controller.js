const WebhookEvent = require('../models/webhookEvent.model');
const ApiError = require('../utils/apiError');
const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { verifyWebhookSignature } = require('../utils/idempotency');
const invoiceService = require('../services/invoice.service');

const handlePaymentWebhook = asyncHandler(async (req, res) => {
  const signatureHeader = req.headers['x-billing-signature'];
  const timestampHeader = req.headers['x-billing-timestamp'];

  const verification = verifyWebhookSignature({
    payload: req.body,
    signatureHeader,
    timestampHeader
  });

  if (!verification.valid) {
    throw ApiError.unauthorized(verification.reason);
  }

  const result = await invoiceService.processPaymentWebhookEvent(req.body);
  const message = result.deduplicated
    ? 'Duplicate payment webhook ignored idempotently'
    : 'Payment webhook event processed';

  ApiResponse.ok(res, result, message);
});

const listWebhookEvents = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.eventType) filter.eventType = req.query.eventType;

  const events = await WebhookEvent.find(filter).sort({ createdAt: -1 }).limit(50);
  ApiResponse.ok(res, { events, count: events.length }, 'Webhook delivery log retrieved');
});

module.exports = {
  handlePaymentWebhook,
  listWebhookEvents
};
