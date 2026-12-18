const License = require('../models/license.model');
const lifecycleService = require('../services/lifecycle.service');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const { buildPagination } = require('../utils/queryHelpers');

const getLicenses = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page || '1', 10));
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '20', 10)));
  const skip = (page - 1) * limit;

  const filter = {};
  if (req.query.vendor) filter.vendor = new RegExp(req.query.vendor, 'i');
  if (req.query.isActive !== undefined) filter.isActive = req.query.isActive === 'true';

  const [licenses, total] = await Promise.all([
    License.find(filter).sort({ expiresAt: 1, createdAt: -1 }).skip(skip).limit(limit),
    License.countDocuments(filter)
  ]);

  ApiResponse.ok(
    res,
    { licenses, pagination: buildPagination(total, page, limit) },
    'Software licenses retrieved successfully'
  );
});

const getExpiringLicenses = asyncHandler(async (req, res) => {
  const days = Math.min(365, Math.max(1, parseInt(req.query.days || '30', 10)));
  const now = new Date();
  const threshold = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

  const licenses = await License.find({
    isActive: true,
    expiresAt: { $gte: now, $lte: threshold }
  }).sort({ expiresAt: 1 });

  ApiResponse.ok(
    res,
    { windowDays: days, count: licenses.length, licenses },
    'Expiring licenses retrieved successfully'
  );
});

const createLicense = asyncHandler(async (req, res) => {
  const licenseCode = req.body.licenseCode.toUpperCase().trim();
  const existing = await License.findOne({ licenseCode }).select('_id').lean();
  if (existing) {
    throw ApiError.conflict(`License with code "${licenseCode}" already exists`);
  }

  const license = await License.create({ ...req.body, licenseCode });
  ApiResponse.created(res, { license }, 'Software license created successfully');
});

const updateLicense = asyncHandler(async (req, res) => {
  const license = await License.findById(req.params.id);
  if (!license) {
    throw ApiError.notFound('Software license not found');
  }

  if (req.body.totalSeats !== undefined && req.body.totalSeats < license.usedSeats) {
    throw ApiError.badRequest(
      `Cannot reduce totalSeats below currently assigned seats (${license.usedSeats})`
    );
  }

  for (const field of ['softwareName', 'vendor', 'totalSeats', 'annualCost', 'expiresAt', 'autoRenew', 'isActive']) {
    if (req.body[field] !== undefined) {
      license[field] = req.body[field];
    }
  }

  await license.save();
  ApiResponse.ok(res, { license }, 'Software license updated successfully');
});

const assignSeat = asyncHandler(async (req, res) => {
  const license = await lifecycleService.assignLicenseSeat({
    licenseId: req.params.id,
    employeeId: req.body.userId,
    reason: req.body.reason,
    performedBy: req.user._id
  });

  ApiResponse.ok(res, { license }, 'Software license seat assigned successfully');
});

const revokeSeat = asyncHandler(async (req, res) => {
  const license = await lifecycleService.revokeLicenseSeat({
    licenseId: req.params.id,
    employeeId: req.body.userId,
    reason: req.body.reason,
    performedBy: req.user._id
  });

  ApiResponse.ok(res, { license }, 'Software license seat revoked successfully');
});

module.exports = {
  getLicenses,
  getExpiringLicenses,
  createLicense,
  updateLicense,
  assignSeat,
  revokeSeat
};
