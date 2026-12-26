const User = require('../models/user.model');
const { ROLE_HIERARCHY } = require('../models/user.model');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const { verifyToken } = require('../utils/token');

const extractBearerToken = (authHeader, queryToken = null) => {
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    if (token && token.trim()) return token.trim();
  }
  if (queryToken && typeof queryToken === 'string' && queryToken.trim()) {
    return queryToken.trim();
  }
  return null;
};

const authenticate = asyncHandler(async (req, _res, next) => {
  const token = extractBearerToken(req.headers.authorization, req.query.token);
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
    username: user.username,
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

module.exports = {
  authenticate,
  authorize,
  requireMinRole
};
