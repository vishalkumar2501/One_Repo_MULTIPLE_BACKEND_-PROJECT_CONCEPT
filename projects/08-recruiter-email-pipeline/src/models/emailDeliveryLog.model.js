const mongoose = require('mongoose');

const DELIVERY_STATUSES = Object.freeze([
  'queued',
  'sent',
  'delivered',
  'opened',
  'bounced',
  'failed',
  'dead_letter'
]);

const deliveryEventSchema = new mongoose.Schema(
  {
    eventType: { type: String, required: true, trim: true },
    timestamp: { type: Date, default: Date.now },
    details: { type: String, trim: true, default: '' }
  },
  { _id: false }
);

/**
 * EmailDeliveryLog Schema recording outbound templated mails, queue retries,
 * dead-letter states, and webhook delivery/open/bounce events.
 */
const emailDeliveryLogSchema = new mongoose.Schema(
  {
    messageId: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },
    candidate: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Candidate',
      required: true
    },
    templateCode: {
      type: String,
      required: true,
      uppercase: true,
      trim: true
    },
    recipientEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true
    },
    subject: {
      type: String,
      required: true,
      trim: true
    },
    renderedBody: {
      type: String,
      required: true
    },
    stageTrigger: {
      type: String,
      default: 'manual'
    },
    status: {
      type: String,
      enum: DELIVERY_STATUSES,
      default: 'queued'
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0
    },
    lastError: {
      type: String,
      default: ''
    },
    deliveredAt: { type: Date, default: null },
    openedAt: { type: Date, default: null },
    bouncedAt: { type: Date, default: null },
    events: {
      type: [deliveryEventSchema],
      default: []
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      }
    }
  }
);

emailDeliveryLogSchema.index({ candidate: 1, createdAt: -1 });
emailDeliveryLogSchema.index({ status: 1, createdAt: -1 });

const EmailDeliveryLog = mongoose.model('EmailDeliveryLog', emailDeliveryLogSchema);

module.exports = EmailDeliveryLog;
module.exports.DELIVERY_STATUSES = DELIVERY_STATUSES;
