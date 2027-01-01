const crypto = require('crypto');
const config = require('../config/env');

function toBase64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

/**
 * Generates an HMAC-SHA256 signed expiring token for presigned download or upload actions.
 * Token format: `<base64url(payload)>.<hex_hmac>`
 */
function createPresignedToken(claims, secret = config.presign.secret) {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttlSec = claims.ttlSec || config.presign.defaultTtlSec;
  const payload = {
    jti: claims.jti || crypto.randomBytes(8).toString('hex'),
    action: claims.action || 'download',
    fileId: String(claims.fileId),
    iat: claims.iat || nowSec,
    exp: claims.exp || nowSec + ttlSec
  };

  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const signature = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('hex');

  return {
    token: `${encodedPayload}.${signature}`,
    payload
  };
}

/**
 * Constant-time HMAC-SHA256 and expiration verification for presigned URL tokens.
 */
function verifyPresignedToken(token, options = {}) {
  const secret = options.secret || config.presign.secret;
  const nowSec = options.nowSec !== undefined ? options.nowSec : Math.floor(Date.now() / 1000);

  if (!token || typeof token !== 'string' || !token.includes('.')) {
    return { valid: false, reason: 'Malformed presigned token' };
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    return { valid: false, reason: 'Invalid presigned token segments' };
  }

  const [encodedPayload, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('hex');

  const bufProvided = Buffer.from(providedSig);
  const bufExpected = Buffer.from(expectedSig);
  if (bufProvided.length !== bufExpected.length || !crypto.timingSafeEqual(bufProvided, bufExpected)) {
    return { valid: false, reason: 'Invalid presigned URL signature' };
  }

  let payload;
  try {
    payload = JSON.parse(fromBase64Url(encodedPayload));
  } catch (_err) {
    return { valid: false, reason: 'Corrupted presigned token payload' };
  }

  if (!payload.exp || nowSec > Number(payload.exp)) {
    return { valid: false, reason: 'Presigned URL has expired', expired: true, payload };
  }

  if (options.expectedAction && payload.action !== options.expectedAction) {
    return { valid: false, reason: `Presigned token action mismatch: expected ${options.expectedAction}` };
  }

  return { valid: true, payload };
}

module.exports = {
  createPresignedToken,
  verifyPresignedToken
};
