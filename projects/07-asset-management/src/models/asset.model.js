const mongoose = require('mongoose');
const config = require('../config/env');
const { DEPRECIATION_METHODS, calculateDepreciationSchedule } = require('../utils/depreciation');

const ASSET_CATEGORIES = Object.freeze([
  'laptop',
  'desktop',
  'monitor',
  'mobile',
  'server',
  'networking',
  'peripheral',
  'other'
]);

const ASSET_STATUSES = Object.freeze([
  'available',
  'assigned',
  'maintenance',
  'retired',
  'lost',
  'disposed'
]);

/**
 * IT Equipment Asset Schema tracking hardware inventory, depreciation parameters,
 * warranty expiration, and employee custody.
 */
const assetSchema = new mongoose.Schema(
  {
    assetTag: {
      type: String,
      required: [true, 'Asset tag is required'],
      unique: true,
      uppercase: true,
      trim: true,
      match: [/^[A-Z0-9-]{3,32}$/, 'Asset tag must be 3-32 uppercase alphanumeric or hyphen characters']
    },
    name: {
      type: String,
      required: [true, 'Asset name is required'],
      trim: true,
      minlength: [2, 'Asset name must be at least 2 characters'],
      maxlength: [120, 'Asset name cannot exceed 120 characters']
    },
    serialNumber: {
      type: String,
      trim: true,
      uppercase: true,
      sparse: true,
      unique: true
    },
    category: {
      type: String,
      enum: ASSET_CATEGORIES,
      required: [true, 'Asset category is required']
    },
    brand: {
      type: String,
      trim: true,
      maxlength: 60,
      default: ''
    },
    modelName: {
      type: String,
      trim: true,
      maxlength: 80,
      default: ''
    },
    purchaseDate: {
      type: Date,
      required: [true, 'Purchase date is required']
    },
    purchasePrice: {
      type: Number,
      required: [true, 'Purchase price is required'],
      min: [0, 'Purchase price cannot be negative']
    },
    salvageValue: {
      type: Number,
      default: 0,
      min: [0, 'Salvage value cannot be negative']
    },
    usefulLifeYears: {
      type: Number,
      default: () => config.assets.defaultUsefulLifeYears,
      min: [1, 'Useful life must be at least 1 year']
    },
    depreciationMethod: {
      type: String,
      enum: DEPRECIATION_METHODS,
      default: 'straight_line'
    },
    warrantyExpiresAt: {
      type: Date,
      default: null
    },
    location: {
      type: String,
      trim: true,
      maxlength: 80,
      default: 'HQ-IT-STORAGE'
    },
    status: {
      type: String,
      enum: ASSET_STATUSES,
      default: 'available'
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    assignedAt: {
      type: Date,
      default: null
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: ''
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      }
    },
    toObject: {
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      }
    }
  }
);

assetSchema.index({ status: 1, category: 1 });
assetSchema.index({ assignedTo: 1, status: 1 });
assetSchema.index({ warrantyExpiresAt: 1 });
assetSchema.index({ assetTag: 'text', name: 'text', brand: 'text', serialNumber: 'text' });

assetSchema.pre('validate', function () {
  if (this.salvageValue > this.purchasePrice) {
    this.invalidate('salvageValue', 'Salvage value cannot exceed purchase price');
  }
});

assetSchema.methods.computeDepreciation = function (asOfDate = new Date()) {
  return calculateDepreciationSchedule({
    purchasePrice: this.purchasePrice,
    salvageValue: this.salvageValue || 0,
    usefulLifeYears: this.usefulLifeYears || config.assets.defaultUsefulLifeYears,
    purchaseDate: this.purchaseDate,
    method: this.depreciationMethod || 'straight_line',
    asOfDate
  });
};

assetSchema.methods.canAssign = function () {
  return this.status === 'available' && !this.assignedTo;
};

assetSchema.methods.isWarrantyExpiringSoon = function (days = config.assets.warrantyAlertDays) {
  if (!this.warrantyExpiresAt) return false;
  const now = Date.now();
  const limit = now + days * 24 * 60 * 60 * 1000;
  const exp = new Date(this.warrantyExpiresAt).getTime();
  return exp >= now && exp <= limit;
};

assetSchema.statics.findByIdOrTag = function (idOrTag) {
  if (!idOrTag || typeof idOrTag !== 'string') return null;
  if (mongoose.Types.ObjectId.isValid(idOrTag)) {
    return this.findById(idOrTag);
  }
  return this.findOne({ assetTag: idOrTag.toUpperCase().trim() });
};

const Asset = mongoose.model('Asset', assetSchema);

module.exports = Asset;
module.exports.ASSET_CATEGORIES = ASSET_CATEGORIES;
module.exports.ASSET_STATUSES = ASSET_STATUSES;
