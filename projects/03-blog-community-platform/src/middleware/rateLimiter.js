const config = require('../config/env');
const ApiError = require('../utils/apiError');

/**
 * Creates a sliding-window in-memory rate limiter middleware.
 * Tracks individual request timestamps per key within `[now - windowMs, now]`
 * so burst spikes at window boundaries cannot double the allowed throughput.
 *
 * @param {Object} [options={}]
 * @param {number} [options.windowMs] - Sliding window size in milliseconds
 * @param {number} [options.maxRequests] - Maximum requests allowed inside the window
 * @param {Function} [options.keyGenerator] - Function `(req) => string` identifying the caller
 * @param {string} [options.message] - Error message when rate limit is exceeded
 * @returns {Function} Express middleware with `.store` and `.reset()` helpers
 */
const createRateLimiter = (options = {}) => {
  const windowMs = options.windowMs || config.rateLimit.windowMs;
  const maxRequests = options.maxRequests || config.rateLimit.maxRequests;
  const keyGenerator =
    options.keyGenerator ||
    ((req) => (req.user && req.user.id ? `user:${req.user.id}` : `ip:${req.ip || 'unknown'}`));
  const message = options.message || 'Too many requests, please slow down and try again later.';

  const store = new Map();

  const middleware = (req, res, next) => {
    const key = keyGenerator(req);
    const now = Date.now();
    const windowStart = now - windowMs;

    const existing = store.get(key) || [];
    // Prune timestamps outside the current sliding window
    const validTimestamps = existing.filter((ts) => ts > windowStart);

    const resetSeconds = Math.ceil(windowMs / 1000);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));

    if (validTimestamps.length >= maxRequests) {
      const oldestTimestamp = validTimestamps[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldestTimestamp + windowMs - now) / 1000));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.setHeader('X-RateLimit-Reset', String(retryAfterSeconds));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      store.set(key, validTimestamps);
      return next(ApiError.tooManyRequests(message, { retryAfterSeconds }));
    }

    validTimestamps.push(now);
    store.set(key, validTimestamps);

    const remaining = Math.max(0, maxRequests - validTimestamps.length);
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(resetSeconds));

    return next();
  };

  middleware.store = store;
  middleware.reset = () => store.clear();

  return middleware;
};

// Pre-configured rate limiters for platform endpoints
const apiRateLimiter = createRateLimiter();

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 20,
  message: 'Too many authentication attempts. Please try again later.'
});

const commentRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 15,
  message: 'Comment rate limit exceeded. Please wait before posting again.'
});

module.exports = {
  createRateLimiter,
  apiRateLimiter,
  authRateLimiter,
  commentRateLimiter
};
