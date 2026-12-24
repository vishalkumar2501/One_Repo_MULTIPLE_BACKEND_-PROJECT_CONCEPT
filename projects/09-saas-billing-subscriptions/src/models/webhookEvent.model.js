const mongoose = require('mongoose');

const WEBHOOK_STATUSES = Object.freeze(['processed', 'ignored', 'failed']);

const webhookEventSchema = new mongoose.Schema(
  {
    providerEventId: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },
    eventType: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    payloadHash: {
      type: String,
      required: true
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      default: null
    },
    invoiceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Invoice',
      default: null
    },
    status: {
      type: String,
      enum: WEBHOOK_STATUSES,
      default: 'processed'
    },
    deliveryAttempts: {
      type: Number,
      default: 1
    },
    processingNote: {
      type: String,
      default: ''
    },
    processedAt: {
      type: Date,
      default: Date.now
    }
  },
  {
    timestamps: true
  }
);

const WebhookEvent = mongoose.model('WebhookEvent', webhookEventSchema);

module.exports = WebhookEvent;
module.exports.WEBHOOK_STATUSES = WEBHOOK_STATUSES;
