const mongoose = require('mongoose');

const SUBSCRIPTION_STATUSES = Object.freeze([
  'trialing',
  'active',
  'past_due',
  'paused',
  'canceled',
  'expired'
]);

const ALLOWED_TRANSITIONS = Object.freeze({
  trialing: ['active', 'past_due', 'canceled', 'expired'],
  active: ['past_due', 'paused', 'canceled', 'expired'],
  past_due: ['active', 'canceled', 'expired'],
  paused: ['active', 'canceled', 'expired'],
  canceled: ['active'],
  expired: ['active']
});

const subscriptionHistorySchema = new mongoose.Schema(
  {
    action: {
      type: String,
      required: true
    },
    fromStatus: {
      type: String,
      enum: SUBSCRIPTION_STATUSES
    },
    toStatus: {
      type: String,
      enum: SUBSCRIPTION_STATUSES
    },
    fromPlanCode: String,
    toPlanCode: String,
    prorationNetCents: {
      type: Number,
      default: 0
    },
    note: String,
    changedAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);

const subscriptionSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true
    },
    planId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Plan',
      required: true
    },
    planSnapshot: {
      code: { type: String, required: true },
      name: { type: String, required: true },
      billingInterval: { type: String, enum: ['monthly', 'yearly'], required: true },
      basePriceCents: { type: Number, required: true },
      seatPriceCents: { type: Number, default: 0 },
      currency: { type: String, default: 'USD' },
      entitlements: {
        includedSeats: { type: Number, default: 5 },
        apiCallsIncluded: { type: Number, default: 10000 },
        storageGbIncluded: { type: Number, default: 10 }
      },
      meteredRates: {
        api_calls: { type: Number, default: 1 },
        storage_gb: { type: Number, default: 50 }
      }
    },
    status: {
      type: String,
      enum: SUBSCRIPTION_STATUSES,
      default: 'active',
      index: true
    },
    seatCount: {
      type: Number,
      default: 1,
      min: 1
    },
    currentPeriodStart: {
      type: Date,
      required: true
    },
    currentPeriodEnd: {
      type: Date,
      required: true
    },
    trialEndsAt: {
      type: Date,
      default: null
    },
    cancelAtPeriodEnd: {
      type: Boolean,
      default: false
    },
    canceledAt: {
      type: Date,
      default: null
    },
    creditBalanceCents: {
      type: Number,
      default: 0,
      min: 0
    },
    pendingProrationCents: {
      type: Number,
      default: 0
    },
    history: {
      type: [subscriptionHistorySchema],
      default: []
    }
  },
  {
    timestamps: true
  }
);

subscriptionSchema.index({ organizationId: 1, status: 1 });

subscriptionSchema.methods.transitionStatus = function (nextStatus, metadata = {}) {
  if (this.status === nextStatus) {
    return this;
  }
  const allowed = ALLOWED_TRANSITIONS[this.status] || [];
  if (!allowed.includes(nextStatus)) {
    throw new Error(`Invalid subscription status transition from '${this.status}' to '${nextStatus}'`);
  }

  const prevStatus = this.status;
  this.status = nextStatus;
  if (nextStatus === 'canceled') {
    this.canceledAt = new Date();
  }
  if (nextStatus === 'active') {
    this.cancelAtPeriodEnd = false;
  }

  this.history.push({
    action: metadata.action || 'status_transition',
    fromStatus: prevStatus,
    toStatus: nextStatus,
    fromPlanCode: metadata.fromPlanCode || this.planSnapshot.code,
    toPlanCode: metadata.toPlanCode || this.planSnapshot.code,
    prorationNetCents: metadata.prorationNetCents || 0,
    note: metadata.note || ''
  });

  return this;
};

const Subscription = mongoose.model('Subscription', subscriptionSchema);

module.exports = Subscription;
module.exports.SUBSCRIPTION_STATUSES = SUBSCRIPTION_STATUSES;
module.exports.ALLOWED_TRANSITIONS = ALLOWED_TRANSITIONS;
