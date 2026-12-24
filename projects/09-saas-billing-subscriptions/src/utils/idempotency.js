const crypto = require('crypto');
const config = require('../config/env');

/**
 * Computes deterministic SHA-256 hex digest of a JSON-serializable payload.
 */
function hashPayload(payload) {
  const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload || {});
  return crypto.createHash('sha256').update(serialized).digest('hex');
}

/**
 * Signs a payment webhook payload using HMAC-SHA256 over `${timestamp}.${serializedPayload}`
 * so callers can verify both authenticity and replay freshness.
 */
function signWebhookPayload(payload, timestamp, secret = config.webhook.secret) {
  const ts = String(timestamp || Math.floor(Date.now() / 1000));
  const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const signedContent = `${ts}.${serialized}`;
  const signature = crypto.createHmac('sha256', secret).update(signedContent).digest('hex');
  return { timestamp: ts, signature, header: `t=${ts},v1=${signature}` };
}

/**
 * Parses `t=<unix_sec>,v1=<hex_sig>` header or raw hex signature + timestamp header.
 */
function parseSignatureHeader(signatureHeader, timestampHeader) {
  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return null;
  }

  const trimmed = signatureHeader.trim();
  if (trimmed.includes('v1=')) {
    const parts = Object.fromEntries(
      trimmed.split(',').map((segment) => {
        const [k, ...rest] = segment.trim().split('=');
        return [k, rest.join('=')];
      })
    );
    if (!parts.t || !parts.v1) return null;
    return { timestamp: parts.t, signature: parts.v1 };
  }

  if (!timestampHeader) return null;
  return { timestamp: String(timestampHeader).trim(), signature: trimmed };
}

/**
 * Constant-time HMAC-SHA256 webhook signature & replay window verifier.
 */
function verifyWebhookSignature({
  payload,
  signatureHeader,
  timestampHeader,
  secret = config.webhook.secret,
  toleranceSeconds = config.webhook.toleranceSeconds,
  nowSeconds = Math.floor(Date.now() / 1000)
}) {
  const parsed = parseSignatureHeader(signatureHeader, timestampHeader);
  if (!parsed) {
    return { valid: false, reason: 'Missing or malformed webhook signature header' };
  }

  const tsNum = Number(parsed.timestamp);
  if (!Number.isFinite(tsNum) || tsNum <= 0) {
    return { valid: false, reason: 'Invalid webhook timestamp' };
  }

  if (toleranceSeconds > 0 && Math.abs(nowSeconds - tsNum) > toleranceSeconds) {
    return { valid: false, reason: 'Webhook timestamp outside replay tolerance window' };
  }

  const { signature: expected } = signWebhookPayload(payload, parsed.timestamp, secret);
  const bufProvided = Buffer.from(parsed.signature);
  const bufExpected = Buffer.from(expected);

  if (bufProvided.length !== bufExpected.length || !crypto.timingSafeEqual(bufProvided, bufExpected)) {
    return { valid: false, reason: 'Invalid webhook HMAC signature' };
  }

  return { valid: true, timestamp: tsNum };
}

module.exports = {
  hashPayload,
  signWebhookPayload,
  parseSignatureHeader,
  verifyWebhookSignature
};
