const Joi = require('joi');
const { ASSET_CATEGORIES, ASSET_STATUSES } = require('../models/asset.model');
const { LICENSE_TYPES } = require('../models/license.model');
const { DEPRECIATION_METHODS } = require('../utils/depreciation');

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const idParamSchema = Joi.object({
  id: Joi.string().pattern(OBJECT_ID_REGEX).required().messages({
    'string.pattern.base': 'Invalid resource ID format'
  })
});

const createAssetSchema = Joi.object({
  assetTag: Joi.string().trim().uppercase().pattern(/^[A-Z0-9-]{3,32}$/).required(),
  name: Joi.string().trim().min(2).max(120).required(),
  serialNumber: Joi.string().trim().uppercase().max(80).optional(),
  category: Joi.string().valid(...ASSET_CATEGORIES).required(),
  brand: Joi.string().trim().max(60).allow('').optional(),
  modelName: Joi.string().trim().max(80).allow('').optional(),
  purchaseDate: Joi.date().required(),
  purchasePrice: Joi.number().min(0).required(),
  salvageValue: Joi.number().min(0).default(0),
  usefulLifeYears: Joi.number().integer().min(1).max(30).default(3),
  depreciationMethod: Joi.string().valid(...DEPRECIATION_METHODS).default('straight_line'),
  warrantyExpiresAt: Joi.date().allow(null).optional(),
  location: Joi.string().trim().max(80).optional(),
  notes: Joi.string().trim().max(500).allow('').optional()
});

const updateAssetSchema = Joi.object({
  name: Joi.string().trim().min(2).max(120).optional(),
  brand: Joi.string().trim().max(60).allow('').optional(),
  modelName: Joi.string().trim().max(80).allow('').optional(),
  salvageValue: Joi.number().min(0).optional(),
  usefulLifeYears: Joi.number().integer().min(1).max(30).optional(),
  depreciationMethod: Joi.string().valid(...DEPRECIATION_METHODS).optional(),
  warrantyExpiresAt: Joi.date().allow(null).optional(),
  location: Joi.string().trim().max(80).optional(),
  notes: Joi.string().trim().max(500).allow('').optional()
})
  .min(1)
  .messages({ 'object.min': 'At least one field is required to update asset' });

const queryAssetsSchema = Joi.object({
  category: Joi.string().valid(...ASSET_CATEGORIES).optional(),
  status: Joi.string().valid(...ASSET_STATUSES).optional(),
  assignedTo: Joi.string().pattern(OBJECT_ID_REGEX).optional(),
  search: Joi.string().trim().max(100).optional(),
  sortBy: Joi.string().valid('createdAt', 'purchaseDate', 'purchasePrice', 'assetTag').default('createdAt'),
  order: Joi.string().valid('asc', 'desc').default('desc'),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20)
});

const createLicenseSchema = Joi.object({
  licenseCode: Joi.string().trim().uppercase().pattern(/^[A-Z0-9-]{3,32}$/).required(),
  softwareName: Joi.string().trim().min(2).max(120).required(),
  vendor: Joi.string().trim().min(2).max(80).required(),
  licenseType: Joi.string().valid(...LICENSE_TYPES).default('per_seat'),
  totalSeats: Joi.number().integer().min(1).required(),
  annualCost: Joi.number().min(0).default(0),
  purchasedAt: Joi.date().required(),
  expiresAt: Joi.date().allow(null).optional(),
  autoRenew: Joi.boolean().default(false)
});

const updateLicenseSchema = Joi.object({
  softwareName: Joi.string().trim().min(2).max(120).optional(),
  vendor: Joi.string().trim().min(2).max(80).optional(),
  totalSeats: Joi.number().integer().min(1).optional(),
  annualCost: Joi.number().min(0).optional(),
  expiresAt: Joi.date().allow(null).optional(),
  autoRenew: Joi.boolean().optional(),
  isActive: Joi.boolean().optional()
})
  .min(1)
  .messages({ 'object.min': 'At least one field is required to update license' });

const assignUserSchema = Joi.object({
  userId: Joi.string().pattern(OBJECT_ID_REGEX).required(),
  reason: Joi.string().trim().max(300).optional()
});

const returnOrTransitionSchema = Joi.object({
  status: Joi.string().valid('available', 'maintenance', 'retired', 'lost', 'disposed').optional(),
  reason: Joi.string().trim().max(300).optional()
});

module.exports = {
  idParamSchema,
  createAssetSchema,
  updateAssetSchema,
  queryAssetsSchema,
  createLicenseSchema,
  updateLicenseSchema,
  assignUserSchema,
  returnOrTransitionSchema
};
