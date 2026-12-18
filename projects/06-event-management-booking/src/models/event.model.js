const crypto = require('crypto');
const mongoose = require('mongoose');
const { slugify } = require('../utils/queryHelpers');

const EVENT_STATUSES = Object.freeze(['draft', 'published', 'cancelled', 'completed']);
const TIER_CODE_REGEX = /^[A-Z0-9_-]{2,20}$/;

const ticketTierSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Tier name is required'],
      trim: true,
      maxlength: [60, 'Tier name cannot exceed 60 characters']
    },
    code: {
      type: String,
      required: [true, 'Tier code is required'],
      uppercase: true,
      trim: true,
      match: [TIER_CODE_REGEX, 'Tier code must be 2-20 uppercase alphanumeric characters']
    },
    price: {
      type: Number,
      required: [true, 'Ticket price is required'],
      min: [0, 'Ticket price cannot be negative']
    },
    totalSeats: {
      type: Number,
      required: [true, 'Total seats count is required'],
      min: [1, 'Tier must have at least 1 seat']
    },
    reservedSeats: {
      type: Number,
      default: 0,
      min: 0
    },
    soldSeats: {
      type: Number,
      default: 0,
      min: 0
    },
    maxPerBooking: {
      type: Number,
      default: 10,
      min: [1, 'maxPerBooking must be at least 1']
    }
  },
  {
    _id: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
  }
);

ticketTierSchema.virtual('availableSeats').get(function () {
  return Math.max(0, (this.totalSeats || 0) - (this.reservedSeats || 0) - (this.soldSeats || 0));
});

/**
 * Event Schema with multi-tier ticket inventory, atomic concurrency helpers,
 * and optimistic concurrency control.
 */
const eventSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Event title is required'],
      trim: true,
      minlength: [3, 'Event title must be at least 3 characters'],
      maxlength: [140, 'Event title cannot exceed 140 characters']
    },
    slug: {
      type: String,
      required: [true, 'Event slug is required'],
      unique: true,
      lowercase: true,
      trim: true
    },
    description: {
      type: String,
      trim: true,
      maxlength: [3000, 'Description cannot exceed 3000 characters'],
      default: ''
    },
    category: {
      type: String,
      required: [true, 'Event category is required'],
      trim: true,
      maxlength: [60, 'Category cannot exceed 60 characters']
    },
    venue: {
      name: { type: String, required: true, trim: true },
      address: { type: String, trim: true, default: '' },
      city: { type: String, required: true, trim: true },
      country: { type: String, required: true, trim: true }
    },
    startsAt: {
      type: Date,
      required: [true, 'Event start time is required']
    },
    endsAt: {
      type: Date,
      required: [true, 'Event end time is required']
    },
    organizer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Event organizer is required']
    },
    status: {
      type: String,
      enum: EVENT_STATUSES,
      default: 'draft'
    },
    ticketTiers: {
      type: [ticketTierSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Event must have at least one ticket tier'
      }
    },
    totalCapacity: {
      type: Number,
      default: 0,
      min: 0
    }
  },
  {
    timestamps: true,
    optimisticConcurrency: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      }
    },
    toObject: {
      virtuals: true,
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      }
    }
  }
);

eventSchema.index({ status: 1, startsAt: 1 });
eventSchema.index({ organizer: 1, createdAt: -1 });
eventSchema.index({ 'venue.city': 1, status: 1 });
eventSchema.index({ title: 'text', description: 'text', category: 'text' });

eventSchema.virtual('totalAvailableSeats').get(function () {
  if (!Array.isArray(this.ticketTiers)) return 0;
  return this.ticketTiers.reduce(
    (sum, t) => sum + Math.max(0, t.totalSeats - (t.reservedSeats || 0) - (t.soldSeats || 0)),
    0
  );
});

eventSchema.pre('validate', function () {
  if (this.title && !this.slug) {
    const suffix = crypto.randomBytes(2).toString('hex');
    this.slug = `${slugify(this.title)}-${suffix}`;
  }

  if (this.startsAt && this.endsAt && new Date(this.endsAt) <= new Date(this.startsAt)) {
    this.invalidate('endsAt', 'Event end time must be after start time');
  }

  if (Array.isArray(this.ticketTiers)) {
    this.totalCapacity = this.ticketTiers.reduce((sum, t) => sum + (t.totalSeats || 0), 0);
  }
});

// ── Instance Methods ────────────────────────────────────────────────────────

eventSchema.methods.isOwnedBy = function (userId) {
  if (!userId || !this.organizer) return false;
  const orgId = this.organizer._id ? this.organizer._id.toString() : this.organizer.toString();
  return orgId === userId.toString();
};

eventSchema.methods.findTier = function (tierCode) {
  if (!tierCode || !Array.isArray(this.ticketTiers)) return null;
  const normalized = tierCode.toUpperCase().trim();
  return this.ticketTiers.find((t) => t.code === normalized) || null;
};

eventSchema.methods.getTierAvailableSeats = function (tierCode) {
  const tier = this.findTier(tierCode);
  if (!tier) return 0;
  return Math.max(0, tier.totalSeats - (tier.reservedSeats || 0) - (tier.soldSeats || 0));
};

eventSchema.methods.publish = function () {
  this.status = 'published';
  return this;
};

// ── Atomic Concurrency-Safe Static Methods ──────────────────────────────────

/**
 * Atomically reserves seats on a published event's tier using a conditional
 * MongoDB `findOneAndUpdate` filter, preventing overselling under concurrent requests.
 */
eventSchema.statics.reserveSeatsAtomic = function (eventId, tierCode, seatCount, session = null) {
  const normalizedCode = tierCode.toUpperCase().trim();
  const options = { new: true, ...(session ? { session } : {}) };

  return this.findOneAndUpdate(
    {
      _id: eventId,
      status: 'published',
      ticketTiers: {
        $elemMatch: {
          code: normalizedCode,
          maxPerBooking: { $gte: seatCount }
        }
      },
      $expr: {
        $gt: [
          {
            $size: {
              $filter: {
                input: '$ticketTiers',
                as: 'tier',
                cond: {
                  $and: [
                    { $eq: ['$$tier.code', normalizedCode] },
                    {
                      $gte: [
                        { $subtract: ['$$tier.totalSeats', { $add: ['$$tier.reservedSeats', '$$tier.soldSeats'] }] },
                        seatCount
                      ]
                    }
                  ]
                }
              }
            }
          },
          0
        ]
      }
    },
    { $inc: { 'ticketTiers.$.reservedSeats': seatCount } },
    options
  );
};

/**
 * Atomically moves reserved seats into sold seats upon booking confirmation.
 */
eventSchema.statics.confirmSeatsAtomic = function (eventId, tierCode, seatCount, session = null) {
  const normalizedCode = tierCode.toUpperCase().trim();
  const options = { new: true, ...(session ? { session } : {}) };

  return this.findOneAndUpdate(
    {
      _id: eventId,
      ticketTiers: {
        $elemMatch: {
          code: normalizedCode,
          reservedSeats: { $gte: seatCount }
        }
      }
    },
    {
      $inc: {
        'ticketTiers.$.reservedSeats': -seatCount,
        'ticketTiers.$.soldSeats': seatCount
      }
    },
    options
  );
};

/**
 * Atomically releases reserved or sold seats back into available inventory on cancellation/expiry.
 */
eventSchema.statics.releaseSeatsAtomic = function (
  eventId,
  tierCode,
  seatCount,
  fromField = 'reservedSeats',
  session = null
) {
  const normalizedCode = tierCode.toUpperCase().trim();
  const options = { new: true, ...(session ? { session } : {}) };

  return this.findOneAndUpdate(
    {
      _id: eventId,
      ticketTiers: {
        $elemMatch: {
          code: normalizedCode,
          [fromField]: { $gte: seatCount }
        }
      }
    },
    { $inc: { [`ticketTiers.$.${fromField}`]: -seatCount } },
    options
  );
};

eventSchema.statics.findByIdOrSlug = function (idOrSlug) {
  if (!idOrSlug || typeof idOrSlug !== 'string') return null;
  if (mongoose.Types.ObjectId.isValid(idOrSlug)) {
    return this.findById(idOrSlug);
  }
  return this.findOne({ slug: idOrSlug.toLowerCase().trim() });
};

const Event = mongoose.model('Event', eventSchema);

module.exports = Event;
module.exports.EVENT_STATUSES = EVENT_STATUSES;
module.exports.TIER_CODE_REGEX = TIER_CODE_REGEX;
