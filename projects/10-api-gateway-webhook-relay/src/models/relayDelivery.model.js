const mongoose = require('mongoose');

const DELIVERY_STATUSES = Object.freeze(['pending', 'delivering', 'delivered', 'retrying', 'dlq']);

const attemptLogSchema = new mongoose.Schema(
  {
    attemptNumber: { type: Number, required: true },
    statusCode: { type: Number, default: null },
    latencyMs: { type: Number, default: 0 },
    errorMessage: { type: String, default: null },
    attemptedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const relayDeliverySchema = new mongoose.Schema(
  {
    eventId: {
      type: String,
      required: true,
      index: true
    },
    eventType: {
      type: String,
      required: true,
      index: true
    },
    endpointId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WebhookEndpoint',
      required: true,
      index: true
    },
    endpointUrl: {
      type: String,
      required: true
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    payload: {
      type: mongoose.Schema.Types.Mixed,
      required: true
    },
    signatureHeader: {
      type: String,
      required: true
    },
    status: {
      type: String,
      enum: DELIVERY_STATUSES,
      default: 'pending',
      index: true
    },
    attempts: {
      type: Number,
      default: 0
    },
    maxRetries: {
      type: Number,
      default: 3
    },
    attemptHistory: {
      type: [attemptLogSchema],
      default: []
    },
    nextRetryAt: {
      type: Date,
      default: null
    },
    deliveredAt: {
      type: Date,
      default: null
    },
    lastError: {
      type: String,
      default: null
    }
  },
  {
    timestamps: true
  }
);

relayDeliverySchema.index({ ownerId: 1, status: 1, createdAt: -1 });

const RelayDelivery = mongoose.model('RelayDelivery', relayDeliverySchema);

module.exports = RelayDelivery;
module.exports.DELIVERY_STATUSES = DELIVERY_STATUSES;
