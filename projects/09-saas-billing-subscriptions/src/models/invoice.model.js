const mongoose = require('mongoose');
const crypto = require('crypto');
const config = require('../config/env');

const INVOICE_STATUSES = Object.freeze(['draft', 'open', 'paid', 'void', 'uncollectible']);
const LINE_ITEM_TYPES = Object.freeze([
  'base_plan',
  'extra_seats',
  'proration_adjustment',
  'usage_overage'
]);

const invoiceLineItemSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: LINE_ITEM_TYPES,
      required: true
    },
    description: {
      type: String,
      required: true,
      trim: true
    },
    quantity: {
      type: Number,
      default: 1,
      min: 0
    },
    unitPriceCents: {
      type: Number,
      required: true
    },
    amountCents: {
      type: Number,
      required: true
    },
    metric: {
      type: String,
      default: null
    }
  },
  { _id: false }
);

const invoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: {
      type: String,
      unique: true,
      required: true,
      default: () => {
        const now = new Date();
        const ym = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
        const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
        return `${config.billing.invoicePrefix}-${ym}-${rand}`;
      }
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true
    },
    subscriptionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subscription',
      required: true,
      index: true
    },
    billingPeriodKey: {
      type: String,
      required: true,
      index: true
    },
    currency: {
      type: String,
      default: 'USD',
      uppercase: true
    },
    status: {
      type: String,
      enum: INVOICE_STATUSES,
      default: 'open',
      index: true
    },
    lineItems: {
      type: [invoiceLineItemSchema],
      default: []
    },
    subtotalCents: {
      type: Number,
      required: true
    },
    taxRateBps: {
      type: Number,
      default: 0
    },
    taxCents: {
      type: Number,
      default: 0
    },
    creditAppliedCents: {
      type: Number,
      default: 0
    },
    amountDueCents: {
      type: Number,
      required: true,
      min: 0
    },
    amountPaidCents: {
      type: Number,
      default: 0,
      min: 0
    },
    idempotencyKey: {
      type: String,
      default: null
    },
    dueAt: {
      type: Date,
      required: true
    },
    paidAt: {
      type: Date,
      default: null
    },
    paymentReference: {
      type: String,
      default: null
    },
    attemptCount: {
      type: Number,
      default: 0
    },
    lastPaymentError: {
      type: String,
      default: null
    }
  },
  {
    timestamps: true
  }
);

invoiceSchema.index({ organizationId: 1, billingPeriodKey: 1, status: 1 });
invoiceSchema.index({ organizationId: 1, idempotencyKey: 1 }, { unique: true, sparse: true });

const Invoice = mongoose.model('Invoice', invoiceSchema);

module.exports = Invoice;
module.exports.INVOICE_STATUSES = INVOICE_STATUSES;
module.exports.LINE_ITEM_TYPES = LINE_ITEM_TYPES;
