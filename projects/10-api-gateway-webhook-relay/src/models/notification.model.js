const mongoose = require('mongoose');

const CHANNELS = Object.freeze(['email', 'sms', 'slack', 'push']);
const PRIORITIES = Object.freeze(['low', 'normal', 'high', 'critical']);
const NOTIFICATION_STATUSES = Object.freeze(['pending', 'sent', 'fallback_sent', 'failed']);

const channelAttemptSchema = new mongoose.Schema(
  {
    channel: { type: String, enum: CHANNELS, required: true },
    providerId: String,
    success: { type: Boolean, required: true },
    latencyMs: { type: Number, default: 0 },
    errorMessage: { type: String, default: null },
    attemptedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const notificationSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    recipient: {
      type: String,
      required: [true, 'Recipient is required'],
      trim: true
    },
    channel: {
      type: String,
      enum: CHANNELS,
      required: true,
      index: true
    },
    fallbackChannels: {
      type: [String],
      enum: CHANNELS,
      default: []
    },
    deliveredChannel: {
      type: String,
      enum: [...CHANNELS, null],
      default: null
    },
    priority: {
      type: String,
      enum: PRIORITIES,
      default: 'normal',
      index: true
    },
    subject: {
      type: String,
      trim: true,
      default: ''
    },
    message: {
      type: String,
      required: [true, 'Notification message is required'],
      trim: true
    },
    status: {
      type: String,
      enum: NOTIFICATION_STATUSES,
      default: 'pending',
      index: true
    },
    attempts: {
      type: [channelAttemptSchema],
      default: []
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    sentAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

notificationSchema.index({ ownerId: 1, status: 1, createdAt: -1 });

const Notification = mongoose.model('Notification', notificationSchema);

module.exports = Notification;
module.exports.CHANNELS = CHANNELS;
module.exports.PRIORITIES = PRIORITIES;
module.exports.NOTIFICATION_STATUSES = NOTIFICATION_STATUSES;
