const mongoose = require('mongoose');

const DEVICE_TYPES = Object.freeze(['desktop', 'mobile', 'tablet', 'bot', 'unknown']);

/**
 * ClickEvent Schema storing click stream telemetry per redirect:
 * hashed visitor IP, referrer domain, device type, browser, OS, and timestamp.
 */
const clickEventSchema = new mongoose.Schema(
  {
    shortUrl: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ShortUrl',
      required: true
    },
    shortCode: {
      type: String,
      required: true,
      trim: true
    },
    ipHash: {
      type: String,
      required: true,
      trim: true
    },
    referrer: {
      type: String,
      trim: true,
      default: ''
    },
    referrerDomain: {
      type: String,
      trim: true,
      lowercase: true,
      default: 'direct'
    },
    userAgent: {
      type: String,
      trim: true,
      default: ''
    },
    deviceType: {
      type: String,
      enum: DEVICE_TYPES,
      default: 'unknown'
    },
    browser: {
      type: String,
      trim: true,
      default: 'Other'
    },
    os: {
      type: String,
      trim: true,
      default: 'Other'
    },
    clickedAt: {
      type: Date,
      default: Date.now
    }
  },
  {
    timestamps: false,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      }
    }
  }
);

clickEventSchema.index({ shortUrl: 1, clickedAt: -1 });
clickEventSchema.index({ shortCode: 1, clickedAt: -1 });
clickEventSchema.index({ shortCode: 1, referrerDomain: 1 });
clickEventSchema.index({ shortCode: 1, deviceType: 1 });

const ClickEvent = mongoose.model('ClickEvent', clickEventSchema);

module.exports = ClickEvent;
module.exports.DEVICE_TYPES = DEVICE_TYPES;
