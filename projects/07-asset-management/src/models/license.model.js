const mongoose = require('mongoose');

const LICENSE_TYPES = Object.freeze(['per_seat', 'site', 'subscription', 'perpetual']);

const seatAssignmentSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    assignedAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);

/**
 * Software License Schema tracking seat capacity, renewal dates, and atomic seat allocations.
 */
const licenseSchema = new mongoose.Schema(
  {
    licenseCode: {
      type: String,
      required: [true, 'License code is required'],
      unique: true,
      uppercase: true,
      trim: true,
      match: [/^[A-Z0-9-]{3,32}$/, 'License code must be 3-32 uppercase alphanumeric or hyphen characters']
    },
    softwareName: {
      type: String,
      required: [true, 'Software name is required'],
      trim: true,
      maxlength: 120
    },
    vendor: {
      type: String,
      required: [true, 'Vendor name is required'],
      trim: true,
      maxlength: 80
    },
    licenseType: {
      type: String,
      enum: LICENSE_TYPES,
      default: 'per_seat'
    },
    totalSeats: {
      type: Number,
      required: [true, 'Total seats count is required'],
      min: [1, 'Must have at least 1 seat']
    },
    assignedSeats: {
      type: [seatAssignmentSchema],
      default: []
    },
    annualCost: {
      type: Number,
      default: 0,
      min: 0
    },
    purchasedAt: {
      type: Date,
      required: true
    },
    expiresAt: {
      type: Date,
      default: null
    },
    autoRenew: {
      type: Boolean,
      default: false
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true,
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

licenseSchema.index({ expiresAt: 1, isActive: 1 });
licenseSchema.index({ vendor: 1 });
licenseSchema.index({ 'assignedSeats.user': 1 });

licenseSchema.virtual('usedSeats').get(function () {
  return Array.isArray(this.assignedSeats) ? this.assignedSeats.length : 0;
});

licenseSchema.virtual('availableSeats').get(function () {
  return Math.max(0, (this.totalSeats || 0) - this.usedSeats);
});

licenseSchema.methods.hasUserSeat = function (userId) {
  if (!userId || !Array.isArray(this.assignedSeats)) return false;
  const uid = userId.toString();
  return this.assignedSeats.some((s) => s.user && s.user.toString() === uid);
};

/**
 * Atomically allocates one license seat to `userId` if active, not expired,
 * not already assigned to that user, and available seats remain.
 */
licenseSchema.statics.assignSeatAtomic = function (licenseId, userId, session = null) {
  const options = { new: true, ...(session ? { session } : {}) };
  return this.findOneAndUpdate(
    {
      _id: licenseId,
      isActive: true,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
      'assignedSeats.user': { $ne: userId },
      $expr: { $lt: [{ $size: '$assignedSeats' }, '$totalSeats'] }
    },
    {
      $push: {
        assignedSeats: { user: userId, assignedAt: new Date() }
      }
    },
    options
  );
};

/**
 * Atomically revokes a seat from `userId`.
 */
licenseSchema.statics.revokeSeatAtomic = function (licenseId, userId, session = null) {
  const options = { new: true, ...(session ? { session } : {}) };
  return this.findOneAndUpdate(
    {
      _id: licenseId,
      'assignedSeats.user': userId
    },
    {
      $pull: { assignedSeats: { user: userId } }
    },
    options
  );
};

const License = mongoose.model('License', licenseSchema);

module.exports = License;
module.exports.LICENSE_TYPES = LICENSE_TYPES;
