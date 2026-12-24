const User = require('../models/user.model');
const { ROLE_HIERARCHY } = require('../models/user.model');
const ApiKey = require('../models/apiKey.model');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const { verifyToken } = require('../utils/token');
const { gatewayRateLimiter } = require('../utils/rateLimiter');

const extractBearerToken = (authHeader) => {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.split(' ')[1];
  return token && token.trim() ? token.trim() : null;
};

const authenticate = asyncHandler(async (req, _res, next) => {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    throw ApiError.unauthorized('Authentication required. Provide a valid Bearer token.');
  }

  let decoded;
  try {
    decoded = verifyToken(token);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw ApiError.unauthorized('Token has expired. Please log in again.');
    }
    throw ApiError.unauthorized('Invalid or malformed token');
  }

  const userId = decoded.id || decoded._id || decoded.sub;
  if (!userId) {
    throw ApiError.unauthorized('Invalid token payload');
  }

  const user = await User.findById(userId);
  if (!user) {
    throw ApiError.unauthorized('User no longer exists');
  }
  if (!user.isActive) {
    throw ApiError.forbidden('Account is deactivated');
  }

  req.user = {
    id: user._id.toString(),
    _id: user._id,
    email: user.email,
    name: user.name,
    role: user.role
  };
  next();
});

const authorize = (...allowedRoles) => (req, _res, next) => {
  if (!req.user || !req.user.role) {
    throw ApiError.unauthorized('Authentication required');
  }
  if (!allowedRoles.includes(req.user.role)) {
    throw ApiError.forbidden(`Access denied. Allowed roles: ${allowedRoles.join(', ')}`);
  }
  next();
};

const requireMinRole = (minRole) => (req, _res, next) => {
  if (!req.user || !req.user.role) {
    throw ApiError.unauthorized('Authentication required');
  }
  if ((ROLE_HIERARCHY[req.user.role] || 0) < (ROLE_HIERARCHY[minRole] || 0)) {
    throw ApiError.forbidden(`Access denied. Minimum role required: ${minRole}`);
  }
  next();
};

/**
 * Dual-auth gateway ingress middleware: accepts either `X-Api-Key` (with scope &
 * per-key Token Bucket rate limiting) OR `Bearer` JWT (with IP/user Token Bucket rate limiting).
 */
const authenticateGateway = (requiredScope = null, options = {}) =>
  asyncHandler(async (req, res, next) => {
    const rawApiKey = req.headers['x-api-key'];
    let rateKey;
    let rateConfig = {
      capacity: options.capacity,
      refillPerSec: options.refillPerSec
    };

    if (rawApiKey && typeof rawApiKey === 'string') {
      const keyHash = ApiKey.hashRawKey(rawApiKey.trim());
      const apiKeyDoc = await ApiKey.findOne({ keyHash });
      if (!apiKeyDoc || !apiKeyDoc.isActive) {
        throw ApiError.unauthorized('Invalid or revoked gateway API key');
      }
      if (apiKeyDoc.expiresAt && apiKeyDoc.expiresAt.getTime() <= Date.now()) {
        throw ApiError.unauthorized('Gateway API key has expired');
      }
      if (requiredScope && !(apiKeyDoc.scopes || []).includes(requiredScope)) {
        throw ApiError.forbidden(`API key missing required scope: ${requiredScope}`);
      }

      req.apiKey = apiKeyDoc;
      req.gatewayPrincipal = {
        type: 'api_key',
        id: apiKeyDoc._id.toString(),
        ownerId: apiKeyDoc.ownerId
      };
      rateKey = `key:${apiKeyDoc._id.toString()}`;
      if (apiKeyDoc.rateLimit) {
        rateConfig = {
          capacity: apiKeyDoc.rateLimit.capacity,
          refillPerSec: apiKeyDoc.rateLimit.refillPerSec
        };
      }
    } else {
      await new Promise((resolve, reject) => {
        authenticate(req, res, (err) => (err ? reject(err) : resolve()));
      });
      req.gatewayPrincipal = {
        type: 'jwt',
        id: req.user.id,
        ownerId: req.user._id
      };
      rateKey = `user:${req.user.id}`;
    }

    const decision = gatewayRateLimiter.consume(rateKey, rateConfig);
    res.setHeader('X-RateLimit-Limit', String(decision.limit));
    res.setHeader('X-RateLimit-Remaining', String(decision.remaining));
    res.setHeader('X-RateLimit-Reset', String(decision.resetAtEpochSec));

    if (!decision.allowed) {
      res.setHeader('Retry-After', String(decision.retryAfterSeconds));
      throw ApiError.tooManyRequests(
        `Gateway rate limit exceeded. Retry after ${decision.retryAfterSeconds}s`,
        {
          limit: decision.limit,
          retryAfterSeconds: decision.retryAfterSeconds
        }
      );
    }

    if (req.apiKey) {
      ApiKey.findByIdAndUpdate(req.apiKey._id, {
        $inc: { totalRequests: 1 },
        $set: { lastUsedAt: new Date() }
      }).catch(() => {});
    }

    next();
  });

module.exports = {
  authenticate,
  authorize,
  requireMinRole,
  authenticateGateway
};
