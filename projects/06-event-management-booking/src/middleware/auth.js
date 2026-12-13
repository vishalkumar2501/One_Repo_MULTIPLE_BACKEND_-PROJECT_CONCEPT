const User = require('../models/user.model');
const { ROLE_HIERARCHY } = require('../models/user.model');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const { verifyToken } = require('../utils/token');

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

const optionalAuth = asyncHandler(async (req, _res, next) => {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    req.user = null;
    return next();
  }

  try {
    const decoded = verifyToken(token);
    const userId = decoded.id || decoded._id || decoded.sub;
    const user = userId ? await User.findById(userId) : null;
    if (user && user.isActive) {
      req.user = {
        id: user._id.toString(),
        _id: user._id,
        email: user.email,
        name: user.name,
        role: user.role
      };
    } else {
      req.user = null;
    }
  } catch {
    req.user = null;
  }

  return next();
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

module.exports = {
  authenticate,
  optionalAuth,
  authorize,
  requireMinRole
};
