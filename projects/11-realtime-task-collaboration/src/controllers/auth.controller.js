const User = require('../models/user.model');
const ApiError = require('../utils/apiError');
const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');

const register = asyncHandler(async (req, res) => {
  const { name, username, email, password, role } = req.body;
  const existing = await User.findOne({ email });
  if (existing) {
    throw ApiError.conflict('An account with this email already exists');
  }

  const user = await User.create({
    name,
    username: username || email.split('@')[0].toLowerCase(),
    email,
    password,
    role
  });
  const token = user.generateAuthToken();

  ApiResponse.created(res, { user: user.toSafeObject(), token }, 'Account registered successfully');
});

const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+password');
  if (!user || !(await user.comparePassword(password))) {
    throw ApiError.unauthorized('Invalid email or password');
  }
  if (!user.isActive) {
    throw ApiError.forbidden('Account is deactivated');
  }

  const token = user.generateAuthToken();
  ApiResponse.ok(res, { user: user.toSafeObject(), token }, 'Login successful');
});

const getMe = asyncHandler(async (req, res) => {
  ApiResponse.ok(res, { user: req.user }, 'Authenticated user profile retrieved');
});

module.exports = {
  register,
  login,
  getMe
};
