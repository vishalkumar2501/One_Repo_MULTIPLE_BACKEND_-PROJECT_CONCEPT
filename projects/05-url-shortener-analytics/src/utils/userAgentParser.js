const crypto = require('crypto');

/**
 * Extracts normalized deviceType, browser, and OS from a raw User-Agent header.
 *
 * @param {string} [ua='']
 * @returns {{ deviceType: string, browser: string, os: string }}
 */
const parseUserAgent = (ua = '') => {
  const raw = typeof ua === 'string' ? ua : '';
  const lower = raw.toLowerCase();

  let deviceType = 'desktop';
  if (!raw) {
    deviceType = 'unknown';
  } else if (/bot|crawler|spider|curl|wget|postman/i.test(lower)) {
    deviceType = 'bot';
  } else if (/ipad|tablet|playbook|silk/i.test(lower)) {
    deviceType = 'tablet';
  } else if (/mobile|iphone|ipod|android.*mobile|windows phone/i.test(lower)) {
    deviceType = 'mobile';
  }

  let browser = 'Other';
  if (/edg\//i.test(lower)) browser = 'Edge';
  else if (/opr\/|opera/i.test(lower)) browser = 'Opera';
  else if (/chrome|crios/i.test(lower)) browser = 'Chrome';
  else if (/firefox|fxios/i.test(lower)) browser = 'Firefox';
  else if (/safari/i.test(lower)) browser = 'Safari';
  else if (/curl|postman/i.test(lower)) browser = 'API Client';

  let os = 'Other';
  if (/windows/i.test(lower)) os = 'Windows';
  else if (/iphone|ipad|ipod/i.test(lower)) os = 'iOS';
  else if (/android/i.test(lower)) os = 'Android';
  else if (/mac os x|macintosh/i.test(lower)) os = 'macOS';
  else if (/linux/i.test(lower)) os = 'Linux';

  return { deviceType, browser, os };
};

/**
 * Extracts the hostname from an HTTP Referer header or returns 'direct'.
 *
 * @param {string} [referrer='']
 * @returns {string}
 */
const extractReferrerDomain = (referrer = '') => {
  if (!referrer || typeof referrer !== 'string' || !referrer.trim()) {
    return 'direct';
  }
  try {
    const parsed = new URL(referrer.trim());
    return parsed.hostname.toLowerCase() || 'direct';
  } catch {
    return 'direct';
  }
};

/**
 * Creates a privacy-preserving SHA-256 hash of an IP address for unique-visitor counting.
 *
 * @param {string} [ip='']
 * @returns {string}
 */
const hashIpAddress = (ip = '') => {
  const normalized = (ip || 'unknown').toString().trim();
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 16);
};

module.exports = {
  parseUserAgent,
  extractReferrerDomain,
  hashIpAddress
};
