const config = require('../config/env');
const ApiError = require('../utils/apiError');

/**
 * Sliding-window rate limiter middleware protecting URL creation and redirect endpoints.
 */
const createRateLimiter = (options = {}) => {
  const windowMs = options.windowMs || config.rateLimit.windowMs;
  const maxRequests = options.maxRequests || config.rateLimit.maxRequests;
  const keyGenerator =
    options.keyGenerator ||
    ((req) => (req.user && req.user.id ? `user:${req.user.id}` : `ip:${req.ip || 'unknown'}`));
  const message = options.message || 'Rate limit exceeded. Please try again shortly.';

  const store = new Map();

  const middleware = (req, res, next) => {
    const key = keyGenerator(req);
    const now = Date.now();
    const windowStart = now - windowMs;

    const timestamps = (store.get(key) || []).filter((ts) => ts > windowStart);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));

    if (timestamps.length >= maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((timestamps[0] + windowMs - now) / 1000));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.setHeader('Retry-After', String(retryAfterSeconds));
      store.set(key, timestamps);
      return next(ApiError.tooManyRequests(message, { retryAfterSeconds }));
    }

    timestamps.push(now);
    store.set(key, timestamps);

    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxRequests - timestamps.length)));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(windowMs / 1000)));
    return next();
  };

  middleware.store = store;
  middleware.reset = () => store.clear();
  return middleware;
};

const apiRateLimiter = createRateLimiter();

const shortenRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 30,
  message: 'URL creation rate limit exceeded. Please wait before shortening more links.'
});

module.exports = {
  createRateLimiter,
  apiRateLimiter,
  shortenRateLimiter
};
