const mongoose = require('mongoose');
const { ALIAS_REGEX } = require('../utils/base62');

const HTTP_URL_REGEX = /^https?:\/\/.+/i;

/**
 * ShortUrl Schema supporting Base62 short codes, custom aliases,
 * MongoDB TTL link expiration, optional click caps, and click telemetry counters.
 */
const shortUrlSchema = new mongoose.Schema(
  {
    shortCode: {
      type: String,
      required: [true, 'Short code is required'],
      unique: true,
      trim: true,
      match: [ALIAS_REGEX, 'Short code must be 3-32 alphanumeric, underscore, or hyphen characters']
    },
    originalUrl: {
      type: String,
      required: [true, 'Original URL is required'],
      trim: true,
      maxlength: [2048, 'URL cannot exceed 2048 characters'],
      match: [HTTP_URL_REGEX, 'Original URL must start with http:// or https://']
    },
    customAlias: {
      type: Boolean,
      default: false
    },
    title: {
      type: String,
      trim: true,
      maxlength: [160, 'Title cannot exceed 160 characters'],
      default: ''
    },
    tags: [
      {
        type: String,
        trim: true,
        lowercase: true,
        maxlength: 30
      }
    ],
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    isActive: {
      type: Boolean,
      default: true
    },
    expiresAt: {
      type: Date,
      default: null
    },
    maxClicks: {
      type: Number,
      default: null,
      min: [1, 'maxClicks must be at least 1']
    },
    clicksCount: {
      type: Number,
      default: 0,
      min: 0
    },
    lastClickedAt: {
      type: Date,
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

// MongoDB TTL index automatically purges expired links
shortUrlSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
shortUrlSchema.index({ owner: 1, createdAt: -1 });
shortUrlSchema.index({ tags: 1 });

shortUrlSchema.methods.isExpired = function () {
  return Boolean(this.expiresAt && new Date(this.expiresAt).getTime() <= Date.now());
};

shortUrlSchema.methods.hasReachedClickLimit = function () {
  return Boolean(this.maxClicks && this.clicksCount >= this.maxClicks);
};

shortUrlSchema.methods.isAccessible = function () {
  return this.isActive && !this.isExpired() && !this.hasReachedClickLimit();
};

shortUrlSchema.methods.isOwnedBy = function (userId) {
  if (!userId || !this.owner) return false;
  const ownerId = this.owner._id ? this.owner._id.toString() : this.owner.toString();
  return ownerId === userId.toString();
};

const ShortUrl = mongoose.model('ShortUrl', shortUrlSchema);

module.exports = ShortUrl;
module.exports.HTTP_URL_REGEX = HTTP_URL_REGEX;
