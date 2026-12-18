const crypto = require('crypto');
const mongoose = require('mongoose');

const BOOKING_STATUSES = Object.freeze([
  'held',
  'confirmed',
  'checked_in',
  'cancelled',
  'expired'
]);

const ticketSchema = new mongoose.Schema(
  {
    ticketCode: { type: String, required: true, trim: true },
    qrToken: { type: String, required: true },
    qrPayload: { type: String, required: true },
    checkedIn: { type: Boolean, default: false },
    checkedInAt: { type: Date, default: null },
    checkedInBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
  },
  { _id: false }
);

/**
 * Booking Schema managing atomic seat holds, confirmed QR tickets,
 * hold expiration timestamps, and check-in / cancellation lifecycles.
 */
const bookingSchema = new mongoose.Schema(
  {
    bookingReference: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true
    },
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: [true, 'Event reference is required']
    },
    attendee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Attendee reference is required']
    },
    tierCode: {
      type: String,
      required: true,
      uppercase: true,
      trim: true
    },
    tierName: {
      type: String,
      required: true,
      trim: true
    },
    seatCount: {
      type: Number,
      required: true,
      min: [1, 'At least 1 seat must be booked']
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0
    },
    status: {
      type: String,
      enum: BOOKING_STATUSES,
      default: 'held'
    },
    holdExpiresAt: {
      type: Date,
      default: null
    },
    confirmedAt: {
      type: Date,
      default: null
    },
    cancelledAt: {
      type: Date,
      default: null
    },
    cancellationReason: {
      type: String,
      trim: true,
      default: ''
    },
    tickets: {
      type: [ticketSchema],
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
    },
    toObject: {
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      }
    }
  }
);

bookingSchema.index({ attendee: 1, createdAt: -1 });
bookingSchema.index({ event: 1, status: 1 });
bookingSchema.index({ 'tickets.ticketCode': 1 });
bookingSchema.index({ holdExpiresAt: 1, status: 1 });

bookingSchema.pre('validate', function () {
  if (!this.bookingReference) {
    this.bookingReference = Booking.generateReference();
  }
  if (this.unitPrice !== undefined && this.seatCount !== undefined) {
    this.totalAmount = Math.round(this.unitPrice * this.seatCount * 100) / 100;
  }
});

bookingSchema.methods.isOwnedBy = function (userId) {
  if (!userId || !this.attendee) return false;
  const attId = this.attendee._id ? this.attendee._id.toString() : this.attendee.toString();
  return attId === userId.toString();
};

bookingSchema.methods.isHoldExpired = function () {
  return (
    this.status === 'held' &&
    Boolean(this.holdExpiresAt && new Date(this.holdExpiresAt).getTime() <= Date.now())
  );
};

bookingSchema.statics.generateReference = function () {
  const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `BKG-${dateStamp}-${rand}`;
};

const Booking = mongoose.model('Booking', bookingSchema);

module.exports = Booking;
module.exports.BOOKING_STATUSES = BOOKING_STATUSES;
