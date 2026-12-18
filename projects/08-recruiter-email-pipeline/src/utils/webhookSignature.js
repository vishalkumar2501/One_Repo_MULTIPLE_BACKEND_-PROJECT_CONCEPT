const crypto = require('crypto');
const config = require('../config/env');

/**
 * Computes an HMAC-SHA256 hex signature for a webhook JSON payload.
 */
const signWebhookPayload = (payload, secret = config.webhook.secret) => {
  const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return crypto.createHmac('sha256', secret).update(serialized).digest('hex');
};

/**
 * Constant-time verification of an incoming webhook signature header.
 */
const verifyWebhookSignature = (payload, providedSignature, secret = config.webhook.secret) => {
  if (!providedSignature || typeof providedSignature !== 'string') {
    return false;
  }

  const expected = signWebhookPayload(payload, secret);
  const bufProvided = Buffer.from(providedSignature.trim());
  const bufExpected = Buffer.from(expected);

  if (bufProvided.length !== bufExpected.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufProvided, bufExpected);
};

module.exports = {
  signWebhookPayload,
  verifyWebhookSignature
};
