const Asset = require('../models/asset.model');
const AuditLog = require('../models/auditLog.model');
const lifecycleService = require('../services/lifecycle.service');
const config = require('../config/env');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const { escapeRegex, buildPagination } = require('../utils/queryHelpers');

const getAssets = asyncHandler(async (req, res) => {
  const {
    category,
    status,
    assignedTo,
    search,
    sortBy = 'createdAt',
    order = 'desc',
    page = 1,
    limit = 20
  } = req.query;

  const filter = {};
  if (req.user.role === 'employee') {
    filter.assignedTo = req.user._id;
  } else if (assignedTo) {
    filter.assignedTo = assignedTo;
  }

  if (category) filter.category = category;
  if (status) filter.status = status;

  if (search) {
    const safe = escapeRegex(search);
    filter.$or = [
      { assetTag: { $regex: safe, $options: 'i' } },
      { name: { $regex: safe, $options: 'i' } },
      { brand: { $regex: safe, $options: 'i' } },
      { serialNumber: { $regex: safe, $options: 'i' } }
    ];
  }

  const sortDir = order === 'asc' ? 1 : -1;
  const skip = (page - 1) * limit;

  const [assets, total] = await Promise.all([
    Asset.find(filter)
      .sort({ [sortBy]: sortDir })
      .skip(skip)
      .limit(limit)
      .populate('assignedTo', 'name email department'),
    Asset.countDocuments(filter)
  ]);

  ApiResponse.ok(
    res,
    { assets, pagination: buildPagination(total, page, limit) },
    'Assets retrieved successfully'
  );
});

const getExpiringWarranties = asyncHandler(async (req, res) => {
  const days = Math.min(365, Math.max(1, parseInt(req.query.days || config.assets.warrantyAlertDays, 10)));
  const now = new Date();
  const threshold = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

  const assets = await Asset.find({
    status: { $nin: ['retired', 'disposed'] },
    warrantyExpiresAt: { $gte: now, $lte: threshold }
  }).sort({ warrantyExpiresAt: 1 });

  ApiResponse.ok(
    res,
    { windowDays: days, count: assets.length, assets },
    'Expiring warranty assets retrieved successfully'
  );
});

const getAssetByIdOrTag = asyncHandler(async (req, res) => {
  const asset = await Asset.findByIdOrTag(req.params.idOrTag).populate(
    'assignedTo',
    'name email department'
  );
  if (!asset) {
    throw ApiError.notFound('Asset not found');
  }

  if (
    req.user.role === 'employee' &&
    (!asset.assignedTo || asset.assignedTo._id.toString() !== req.user.id)
  ) {
    throw ApiError.forbidden('You can only view assets assigned to you');
  }

  ApiResponse.ok(res, { asset }, 'Asset retrieved successfully');
});

const getAssetDepreciation = asyncHandler(async (req, res) => {
  const asset = await Asset.findByIdOrTag(req.params.idOrTag);
  if (!asset) {
    throw ApiError.notFound('Asset not found');
  }

  const asOfDate = req.query.asOfDate ? new Date(req.query.asOfDate) : new Date();
  if (Number.isNaN(asOfDate.getTime())) {
    throw ApiError.badRequest('Invalid asOfDate format');
  }

  const schedule = asset.computeDepreciation(asOfDate);

  ApiResponse.ok(
    res,
    {
      assetId: asset._id,
      assetTag: asset.assetTag,
      name: asset.name,
      depreciation: schedule
    },
    'Asset depreciation schedule computed successfully'
  );
});

const createAsset = asyncHandler(async (req, res) => {
  const assetTag = req.body.assetTag.toUpperCase().trim();
  const existing = await Asset.findOne({ assetTag }).select('_id').lean();
  if (existing) {
    throw ApiError.conflict(`Asset with tag "${assetTag}" already exists`);
  }

  if (req.body.salvageValue > req.body.purchasePrice) {
    throw ApiError.badRequest('Salvage value cannot exceed purchase price');
  }

  const asset = await Asset.create({
    ...req.body,
    assetTag,
    createdBy: req.user._id
  });

  await AuditLog.record({
    entityType: 'asset',
    entityId: asset._id,
    entityTag: asset.assetTag,
    action: 'created',
    newStatus: asset.status,
    performedBy: req.user._id,
    reason: 'Initial asset registration'
  });

  ApiResponse.created(res, { asset }, 'Asset registered successfully');
});

const updateAsset = asyncHandler(async (req, res) => {
  const asset = await Asset.findById(req.params.id);
  if (!asset) {
    throw ApiError.notFound('Asset not found');
  }

  const updatable = [
    'name',
    'brand',
    'modelName',
    'salvageValue',
    'usefulLifeYears',
    'depreciationMethod',
    'warrantyExpiresAt',
    'location',
    'notes'
  ];

  for (const field of updatable) {
    if (req.body[field] !== undefined) {
      asset[field] = req.body[field];
    }
  }

  await asset.save();

  await AuditLog.record({
    entityType: 'asset',
    entityId: asset._id,
    entityTag: asset.assetTag,
    action: 'updated',
    previousStatus: asset.status,
    newStatus: asset.status,
    performedBy: req.user._id,
    reason: 'Asset metadata updated'
  });

  ApiResponse.ok(res, { asset }, 'Asset updated successfully');
});

const deleteAsset = asyncHandler(async (req, res) => {
  const asset = await Asset.findById(req.params.id);
  if (!asset) {
    throw ApiError.notFound('Asset not found');
  }
  if (asset.status === 'assigned') {
    throw ApiError.badRequest('Cannot delete an assigned asset. Return it from the employee first.');
  }

  await Asset.deleteOne({ _id: asset._id });
  ApiResponse.ok(res, { id: asset._id }, 'Asset deleted successfully');
});

const assignAsset = asyncHandler(async (req, res) => {
  const asset = await lifecycleService.assignAssetToEmployee({
    assetId: req.params.id,
    employeeId: req.body.userId,
    reason: req.body.reason,
    performedBy: req.user._id
  });

  ApiResponse.ok(res, { asset }, 'Asset assigned to employee successfully');
});

const returnAsset = asyncHandler(async (req, res) => {
  const asset = await lifecycleService.returnAssetFromEmployee({
    assetId: req.params.id,
    nextStatus: (req.body && req.body.status) || 'available',
    reason: req.body && req.body.reason,
    performedBy: req.user._id
  });

  ApiResponse.ok(res, { asset }, 'Asset returned to inventory successfully');
});

const transitionAsset = asyncHandler(async (req, res) => {
  const asset = await lifecycleService.transitionAssetStatus({
    assetId: req.params.id,
    nextStatus: req.body.status,
    reason: req.body.reason,
    performedBy: req.user._id
  });

  ApiResponse.ok(res, { asset }, `Asset transitioned to "${asset.status}"`);
});

module.exports = {
  getAssets,
  getExpiringWarranties,
  getAssetByIdOrTag,
  getAssetDepreciation,
  createAsset,
  updateAsset,
  deleteAsset,
  assignAsset,
  returnAsset,
  transitionAsset
};
