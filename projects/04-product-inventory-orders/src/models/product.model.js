const mongoose = require('mongoose');
const config = require('../config/env');

const SKU_REGEX = /^[A-Z0-9][A-Z0-9-]{2,31}$/;
const STOCK_STATUSES = Object.freeze(['in_stock', 'low_stock', 'out_of_stock']);

/**
 * Product & SKU Inventory Schema.
 * Tracks physical stock, reserved quantities (for ACID order holds),
 * low-stock alert thresholds, and warehouse locations.
 */
const productSchema = new mongoose.Schema(
  {
    sku: {
      type: String,
      required: [true, 'SKU code is required'],
      unique: true,
      uppercase: true,
      trim: true,
      match: [SKU_REGEX, 'SKU must be 3-32 uppercase alphanumeric characters or hyphens']
    },
    name: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,
      minlength: [2, 'Product name must be at least 2 characters'],
      maxlength: [120, 'Product name cannot exceed 120 characters']
    },
    description: {
      type: String,
      trim: true,
      maxlength: [1000, 'Description cannot exceed 1000 characters'],
      default: ''
    },
    category: {
      type: String,
      required: [true, 'Product category is required'],
      trim: true,
      maxlength: [60, 'Category cannot exceed 60 characters']
    },
    price: {
      type: Number,
      required: [true, 'Selling price is required'],
      min: [0, 'Price cannot be negative']
    },
    costPrice: {
      type: Number,
      default: 0,
      min: [0, 'Cost price cannot be negative']
    },
    stockQuantity: {
      type: Number,
      required: [true, 'Initial stock quantity is required'],
      default: 0,
      min: [0, 'Stock quantity cannot be negative']
    },
    reservedQuantity: {
      type: Number,
      default: 0,
      min: [0, 'Reserved quantity cannot be negative']
    },
    lowStockThreshold: {
      type: Number,
      default: () => config.inventory.defaultLowStockThreshold,
      min: [0, 'Low-stock threshold cannot be negative']
    },
    warehouseLocation: {
      type: String,
      trim: true,
      maxlength: [60, 'Warehouse location cannot exceed 60 characters'],
      default: 'MAIN-WH'
    },
    isActive: {
      type: Boolean,
      default: true
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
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

// ── Indexes ─────────────────────────────────────────────────────────────────

productSchema.index({ category: 1, isActive: 1 });
productSchema.index({ stockQuantity: 1, lowStockThreshold: 1 });
productSchema.index({ name: 'text', sku: 'text', description: 'text' });

// ── Virtuals ────────────────────────────────────────────────────────────────

productSchema.virtual('availableQuantity').get(function () {
  return Math.max(0, (this.stockQuantity || 0) - (this.reservedQuantity || 0));
});

productSchema.virtual('stockStatus').get(function () {
  const available = this.availableQuantity;
  if (available <= 0) return 'out_of_stock';
  if (available <= this.lowStockThreshold) return 'low_stock';
  return 'in_stock';
});

// ── Instance Methods ────────────────────────────────────────────────────────

/**
 * Reserves stock units prior to order confirmation.
 * Throws if insufficient available quantity exists.
 *
 * @param {number} quantity
 */
productSchema.methods.reserveStock = function (quantity) {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new Error('Reservation quantity must be a positive integer');
  }
  if (this.availableQuantity < quantity) {
    throw new Error(`Insufficient available stock for SKU ${this.sku}`);
  }
  this.reservedQuantity += quantity;
  return this;
};

/**
 * Releases previously reserved stock (e.g. on order cancellation).
 *
 * @param {number} quantity
 */
productSchema.methods.releaseStock = function (quantity) {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new Error('Release quantity must be a positive integer');
  }
  this.reservedQuantity = Math.max(0, this.reservedQuantity - quantity);
  return this;
};

/**
 * Adjusts physical stock quantity by delta (positive for restock, negative for deduction).
 * Prevents stockQuantity from dropping below reservedQuantity or zero.
 *
 * @param {number} delta
 */
productSchema.methods.adjustStock = function (delta) {
  if (!Number.isInteger(delta) || delta === 0) {
    throw new Error('Stock adjustment delta must be a non-zero integer');
  }
  const nextQuantity = this.stockQuantity + delta;
  if (nextQuantity < 0) {
    throw new Error('Stock quantity cannot be negative');
  }
  if (nextQuantity < this.reservedQuantity) {
    throw new Error('Stock quantity cannot drop below currently reserved units');
  }
  this.stockQuantity = nextQuantity;
  return this;
};

// ── Static Methods ──────────────────────────────────────────────────────────

productSchema.statics.findByIdOrSku = function (idOrSku) {
  if (!idOrSku || typeof idOrSku !== 'string') return null;
  if (mongoose.Types.ObjectId.isValid(idOrSku)) {
    return this.findById(idOrSku);
  }
  return this.findOne({ sku: idOrSku.toUpperCase().trim() });
};

/**
 * Returns active products whose available stock is at or below their lowStockThreshold.
 */
productSchema.statics.findLowStockProducts = function () {
  return this.find({
    isActive: true,
    $expr: {
      $lte: [{ $subtract: ['$stockQuantity', '$reservedQuantity'] }, '$lowStockThreshold']
    }
  }).sort({ stockQuantity: 1 });
};

const Product = mongoose.model('Product', productSchema);

module.exports = Product;
module.exports.SKU_REGEX = SKU_REGEX;
module.exports.STOCK_STATUSES = STOCK_STATUSES;
