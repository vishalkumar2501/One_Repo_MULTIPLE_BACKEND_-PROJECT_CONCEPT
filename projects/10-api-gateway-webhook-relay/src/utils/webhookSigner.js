const crypto = require('crypto');

/**
 * Signs an outbound webhook payload with HMAC-SHA256 (`t=<ts>,v1=<hex>`).
 */
function signRelayPayload(payload, secret, timestamp = Math.floor(Date.now() / 1000)) {
  const ts = String(timestamp);
  const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const signature = crypto.createHmac('sha256', secret).update(`${ts}.${serialized}`).digest('hex');
  return {
    timestamp: ts,
    signature,
    header: `t=${ts},v1=${signature}`
  };
}

/**
 * Verifies an HMAC-SHA256 relay signature header in constant time.
 */
function verifyRelaySignature(payload, headerValue, secret, toleranceSeconds = 300, nowSec = Math.floor(Date.now() / 1000)) {
  if (!headerValue || typeof headerValue !== 'string') {
    return { valid: false, reason: 'Missing signature header' };
  }
  const parts = Object.fromEntries(
    headerValue.split(',').map((seg) => {
      const [k, ...rest] = seg.trim().split('=');
      return [k, rest.join('=')];
    })
  );
  if (!parts.t || !parts.v1) {
    return { valid: false, reason: 'Malformed signature header' };
  }
  const tsNum = Number(parts.t);
  if (!Number.isFinite(tsNum) || (toleranceSeconds > 0 && Math.abs(nowSec - tsNum) > toleranceSeconds)) {
    return { valid: false, reason: 'Signature timestamp expired or invalid' };
  }

  const { signature: expected } = signRelayPayload(payload, secret, parts.t);
  const bufProvided = Buffer.from(parts.v1);
  const bufExpected = Buffer.from(expected);
  if (bufProvided.length !== bufExpected.length || !crypto.timingSafeEqual(bufProvided, bufExpected)) {
    return { valid: false, reason: 'Invalid HMAC signature' };
  }
  return { valid: true, timestamp: tsNum };
}

module.exports = {
  signRelayPayload,
  verifyRelaySignature
};
