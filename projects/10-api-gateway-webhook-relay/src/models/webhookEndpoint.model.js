const mongoose = require('mongoose');
const crypto = require('crypto');

const webhookEndpointSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Endpoint name is required'],
      trim: true,
      maxlength: [80, 'Name cannot exceed 80 characters']
    },
    url: {
      type: String,
      required: [true, 'Target webhook URL is required'],
      trim: true,
      match: [/^https?:\/\/.+/, 'Webhook URL must begin with http:// or https://']
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    subscribedEvents: {
      type: [String],
      default: ['*']
    },
    signingSecret: {
      type: String,
      required: true,
      default: () => `whsec_${crypto.randomBytes(20).toString('hex')}`
    },
    customHeaders: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true
    },
    maxRetries: {
      type: Number,
      default: 3,
      min: 0,
      max: 10
    },
    failureCount: {
      type: Number,
      default: 0
    },
    lastDeliveredAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

webhookEndpointSchema.methods.matchesEventTopic = function (eventType) {
  if (!eventType || !this.isActive) return false;
  const patterns = this.subscribedEvents || [];
  return patterns.some((pattern) => {
    if (pattern === '*') return true;
    if (pattern.endsWith('.*')) {
      const prefix = pattern.slice(0, -1);
      return eventType.startsWith(prefix);
    }
    return pattern === eventType;
  });
};

const WebhookEndpoint = mongoose.model('WebhookEndpoint', webhookEndpointSchema);

module.exports = WebhookEndpoint;
