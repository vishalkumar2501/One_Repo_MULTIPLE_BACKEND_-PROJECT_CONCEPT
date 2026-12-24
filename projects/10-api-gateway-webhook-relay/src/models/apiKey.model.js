const mongoose = require('mongoose');
const crypto = require('crypto');
const config = require('../config/env');

const API_SCOPES = Object.freeze(['relay:publish', 'notify:send', 'endpoints:read', 'analytics:read']);

const apiKeySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'API key name is required'],
      trim: true,
      maxlength: [80, 'Name cannot exceed 80 characters']
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    keyPrefix: {
      type: String,
      required: true,
      index: true
    },
    keyHash: {
      type: String,
      required: true,
      unique: true
    },
    scopes: {
      type: [String],
      enum: API_SCOPES,
      default: ['relay:publish', 'notify:send']
    },
    rateLimit: {
      capacity: { type: Number, default: 60, min: 1 },
      refillPerSec: { type: Number, default: 1, min: 0.05 }
    },
    isActive: {
      type: Boolean,
      default: true
    },
    expiresAt: {
      type: Date,
      default: null
    },
    lastUsedAt: {
      type: Date,
      default: null
    },
    totalRequests: {
      type: Number,
      default: 0
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.keyHash;
        delete ret.__v;
        return ret;
      }
    }
  }
);

apiKeySchema.statics.hashRawKey = function (rawKey) {
  return crypto
    .createHmac('sha256', config.gateway.apiKeyPepper)
    .update(String(rawKey))
    .digest('hex');
};

apiKeySchema.statics.generateKeyPair = function () {
  const secretPart = crypto.randomBytes(24).toString('hex');
  const rawKey = `gw_live_${secretPart}`;
  const keyPrefix = rawKey.slice(0, 14);
  const keyHash = this.hashRawKey(rawKey);
  return { rawKey, keyPrefix, keyHash };
};

const ApiKey = mongoose.model('ApiKey', apiKeySchema);

module.exports = ApiKey;
module.exports.API_SCOPES = API_SCOPES;
