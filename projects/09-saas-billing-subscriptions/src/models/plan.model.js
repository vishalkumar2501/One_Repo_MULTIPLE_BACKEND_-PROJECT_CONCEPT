const mongoose = require('mongoose');

const BILLING_INTERVALS = Object.freeze(['monthly', 'yearly']);

const planSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: [true, 'Plan code is required'],
      unique: true,
      uppercase: true,
      trim: true,
      match: [/^[A-Z0-9_-]{2,40}$/, 'Plan code must be uppercase alphanumeric with underscores/hyphens']
    },
    name: {
      type: String,
      required: [true, 'Plan name is required'],
      trim: true,
      maxlength: [80, 'Plan name cannot exceed 80 characters']
    },
    description: {
      type: String,
      trim: true,
      maxlength: [300, 'Description cannot exceed 300 characters'],
      default: ''
    },
    billingInterval: {
      type: String,
      enum: BILLING_INTERVALS,
      default: 'monthly'
    },
    basePriceCents: {
      type: Number,
      required: true,
      min: [0, 'Base price cannot be negative']
    },
    seatPriceCents: {
      type: Number,
      default: 0,
      min: 0
    },
    currency: {
      type: String,
      default: 'USD',
      uppercase: true,
      trim: true
    },
    trialDays: {
      type: Number,
      default: 14,
      min: 0,
      max: 90
    },
    entitlements: {
      includedSeats: { type: Number, default: 5, min: 1 },
      apiCallsIncluded: { type: Number, default: 10000, min: 0 },
      storageGbIncluded: { type: Number, default: 10, min: 0 }
    },
    meteredRates: {
      api_calls: { type: Number, default: 1, min: 0 }, // cents per 1k or per unit as configured
      storage_gb: { type: Number, default: 50, min: 0 } // cents per extra GB
    },
    isActive: {
      type: Boolean,
      default: true
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  {
    timestamps: true
  }
);

planSchema.index({ billingInterval: 1, isActive: 1 });

planSchema.methods.computeCycleBaseCents = function (seatCount = 1) {
  const included = (this.entitlements && this.entitlements.includedSeats) || 1;
  const extraSeats = Math.max(0, seatCount - included);
  return Math.round(this.basePriceCents + extraSeats * (this.seatPriceCents || 0));
};

const Plan = mongoose.model('Plan', planSchema);

module.exports = Plan;
module.exports.BILLING_INTERVALS = BILLING_INTERVALS;
