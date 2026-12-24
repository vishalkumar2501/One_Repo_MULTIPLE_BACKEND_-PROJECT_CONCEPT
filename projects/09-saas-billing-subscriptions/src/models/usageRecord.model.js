const mongoose = require('mongoose');

const USAGE_METRICS = Object.freeze(['api_calls', 'storage_gb']);

const usageRecordSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true
    },
    subscriptionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subscription',
      required: true,
      index: true
    },
    metric: {
      type: String,
      enum: USAGE_METRICS,
      required: true
    },
    quantity: {
      type: Number,
      required: true,
      min: [1, 'Usage quantity must be at least 1']
    },
    billingPeriodKey: {
      type: String,
      required: true,
      index: true
    },
    idempotencyKey: {
      type: String,
      required: true,
      trim: true
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    recordedAt: {
      type: Date,
      default: Date.now
    }
  },
  {
    timestamps: true
  }
);

usageRecordSchema.index({ organizationId: 1, idempotencyKey: 1 }, { unique: true });
usageRecordSchema.index({ subscriptionId: 1, billingPeriodKey: 1, metric: 1 });

const UsageRecord = mongoose.model('UsageRecord', usageRecordSchema);

module.exports = UsageRecord;
module.exports.USAGE_METRICS = USAGE_METRICS;
