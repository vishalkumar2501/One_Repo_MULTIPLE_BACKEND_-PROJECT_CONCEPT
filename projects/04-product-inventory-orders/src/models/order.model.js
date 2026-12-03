const crypto = require('crypto');
const mongoose = require('mongoose');

const ORDER_STATUSES = Object.freeze([
  'pending',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
  'refunded'
]);

const PAYMENT_STATUSES = Object.freeze(['pending', 'paid', 'refunded', 'failed']);

/**
 * Strict Order State Machine transition table.
 * Maps each current status to the set of permitted next statuses.
 */
const ORDER_TRANSITIONS = Object.freeze({
  pending: Object.freeze(['confirmed', 'cancelled']),
  confirmed: Object.freeze(['processing', 'cancelled']),
  processing: Object.freeze(['shipped', 'cancelled']),
  shipped: Object.freeze(['delivered']),
  delivered: Object.freeze(['refunded']),
  cancelled: Object.freeze([]),
  refunded: Object.freeze([])
});

const orderItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: [true, 'Product reference is required']
    },
    sku: {
      type: String,
      required: [true, 'SKU snapshot is required'],
      uppercase: true,
      trim: true
    },
    name: {
      type: String,
      required: [true, 'Product name snapshot is required'],
      trim: true
    },
    unitPrice: {
      type: Number,
      required: [true, 'Unit price snapshot is required'],
      min: [0, 'Unit price cannot be negative']
    },
    quantity: {
      type: Number,
      required: [true, 'Item quantity is required'],
      min: [1, 'Quantity must be at least 1'],
      validate: {
        validator: Number.isInteger,
        message: 'Quantity must be a whole integer'
      }
    },
    subtotal: {
      type: Number,
      required: [true, 'Item subtotal is required'],
      min: [0, 'Subtotal cannot be negative']
    }
  },
  { _id: false }
);

const statusHistoryEntrySchema = new mongoose.Schema(
  {
    status: { type: String, enum: ORDER_STATUSES, required: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    note: { type: String, trim: true, default: '' },
    changedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

/**
 * Order Schema with immutable line-item snapshots, state machine transitions,
 * and full status transition audit history.
 */
const orderSchema = new mongoose.Schema(
  {
    orderNumber: {
      type: String,
      required: [true, 'Order number is required'],
      unique: true,
      uppercase: true,
      trim: true
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Customer reference is required']
    },
    items: {
      type: [orderItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Order must contain at least one item'
      }
    },
    totalAmount: {
      type: Number,
      required: [true, 'Total amount is required'],
      min: [0, 'Total amount cannot be negative']
    },
    status: {
      type: String,
      enum: {
        values: ORDER_STATUSES,
        message: 'Invalid order status'
      },
      default: 'pending'
    },
    paymentStatus: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: 'pending'
    },
    shippingAddress: {
      street: { type: String, trim: true, default: '' },
      city: { type: String, trim: true, default: '' },
      state: { type: String, trim: true, default: '' },
      postalCode: { type: String, trim: true, default: '' },
      country: { type: String, trim: true, default: '' }
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [500, 'Order notes cannot exceed 500 characters'],
      default: ''
    },
    statusHistory: {
      type: [statusHistoryEntrySchema],
      default: []
    },
    shippedAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancellationReason: { type: String, trim: true, default: '' }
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

// ── Indexes ─────────────────────────────────────────────────────────────────

orderSchema.index({ customer: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ 'items.product': 1 });

// ── Pre-validate Hook ───────────────────────────────────────────────────────

orderSchema.pre('validate', function () {
  if (!this.orderNumber) {
    const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    this.orderNumber = `ORD-${dateStamp}-${suffix}`;
  }

  if (Array.isArray(this.items) && this.items.length > 0) {
    let computedTotal = 0;
    for (const item of this.items) {
      if (item.unitPrice !== undefined && item.quantity !== undefined) {
        item.subtotal = Math.round(item.unitPrice * item.quantity * 100) / 100;
        computedTotal += item.subtotal;
      }
    }
    this.totalAmount = Math.round(computedTotal * 100) / 100;
  }

  if (this.isNew && (!this.statusHistory || this.statusHistory.length === 0)) {
    this.statusHistory = [
      {
        status: this.status,
        changedBy: this.customer,
        note: 'Order created'
      }
    ];
  }
});

// ── Instance Methods ────────────────────────────────────────────────────────

/**
 * Checks whether the given userId placed this order.
 *
 * @param {string|mongoose.Types.ObjectId} userId
 * @returns {boolean}
 */
orderSchema.methods.isOwnedBy = function (userId) {
  if (!userId || !this.customer) return false;
  const custId = this.customer._id ? this.customer._id.toString() : this.customer.toString();
  return custId === userId.toString();
};

/**
 * Checks whether the order can legally transition to `nextStatus`.
 *
 * @param {string} nextStatus
 * @returns {boolean}
 */
orderSchema.methods.canTransitionTo = function (nextStatus) {
  const allowed = ORDER_TRANSITIONS[this.status] || [];
  return allowed.includes(nextStatus);
};

/**
 * Applies a state machine transition and records audit metadata.
 * Throws an Error if the transition is not permitted.
 *
 * @param {string} nextStatus
 * @param {string|mongoose.Types.ObjectId|null} [changedBy=null]
 * @param {string} [note='']
 * @returns {Order}
 */
orderSchema.methods.transitionTo = function (nextStatus, changedBy = null, note = '') {
  if (!this.canTransitionTo(nextStatus)) {
    throw new Error(
      `Invalid order transition from "${this.status}" to "${nextStatus}"`
    );
  }

  this.status = nextStatus;

  if (nextStatus === 'confirmed') {
    this.paymentStatus = 'paid';
  } else if (nextStatus === 'shipped') {
    this.shippedAt = new Date();
  } else if (nextStatus === 'delivered') {
    this.deliveredAt = new Date();
  } else if (nextStatus === 'cancelled') {
    this.cancelledAt = new Date();
    if (note) this.cancellationReason = note;
  } else if (nextStatus === 'refunded') {
    this.paymentStatus = 'refunded';
  }

  this.statusHistory.push({
    status: nextStatus,
    changedBy,
    note: note || `Transitioned to ${nextStatus}`,
    changedAt: new Date()
  });

  return this;
};

// ── Static Methods ──────────────────────────────────────────────────────────

/**
 * Aggregates order volume, revenue breakdown by status, and overall sales KPIs.
 */
orderSchema.statics.getSalesAnalytics = async function () {
  const [result] = await this.aggregate([
    {
      $facet: {
        overview: [
          {
            $group: {
              _id: null,
              totalOrders: { $sum: 1 },
              grossRevenue: {
                $sum: {
                  $cond: [
                    { $in: ['$status', ['confirmed', 'processing', 'shipped', 'delivered']] },
                    '$totalAmount',
                    0
                  ]
                }
              },
              averageOrderValue: { $avg: '$totalAmount' }
            }
          }
        ],
        byStatus: [
          {
            $group: {
              _id: '$status',
              count: { $sum: 1 },
              revenue: { $sum: '$totalAmount' }
            }
          },
          { $sort: { count: -1 } }
        ]
      }
    }
  ]);

  const overview = (result && result.overview && result.overview[0]) || {
    totalOrders: 0,
    grossRevenue: 0,
    averageOrderValue: 0
  };

  return {
    totalOrders: overview.totalOrders || 0,
    grossRevenue: Math.round((overview.grossRevenue || 0) * 100) / 100,
    averageOrderValue: Math.round((overview.averageOrderValue || 0) * 100) / 100,
    byStatus: (result && result.byStatus) || []
  };
};

const Order = mongoose.model('Order', orderSchema);

module.exports = Order;
module.exports.ORDER_STATUSES = ORDER_STATUSES;
module.exports.ORDER_TRANSITIONS = ORDER_TRANSITIONS;
module.exports.PAYMENT_STATUSES = PAYMENT_STATUSES;
