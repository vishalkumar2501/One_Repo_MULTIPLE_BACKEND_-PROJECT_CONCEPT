const mongoose = require('mongoose');

const MOVEMENT_TYPES = Object.freeze([
  'initial',
  'restock',
  'adjustment',
  'reservation',
  'release',
  'fulfillment',
  'refund_return'
]);

/**
 * Immutable audit log capturing every inventory quantity or reservation change.
 */
const stockMovementSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true
    },
    sku: {
      type: String,
      required: true,
      uppercase: true,
      trim: true
    },
    type: {
      type: String,
      enum: MOVEMENT_TYPES,
      required: true
    },
    quantityDelta: {
      type: Number,
      required: true
    },
    previousStock: {
      type: Number,
      required: true,
      min: 0
    },
    newStock: {
      type: Number,
      required: true,
      min: 0
    },
    previousReserved: {
      type: Number,
      default: 0,
      min: 0
    },
    newReserved: {
      type: Number,
      default: 0,
      min: 0
    },
    referenceOrder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      default: null
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 300,
      default: ''
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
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
    }
  }
);

stockMovementSchema.index({ product: 1, createdAt: -1 });
stockMovementSchema.index({ sku: 1, createdAt: -1 });
stockMovementSchema.index({ type: 1, createdAt: -1 });
stockMovementSchema.index({ referenceOrder: 1 });

/**
 * Records a stock movement inside an optional Mongoose transaction session.
 *
 * @param {Object} payload
 * @param {import('mongoose').ClientSession|null} [session=null]
 */
stockMovementSchema.statics.recordMovement = async function (payload, session = null) {
  const options = session ? { session } : {};
  const docs = await this.create([payload], options);
  return docs[0];
};

const StockMovement = mongoose.model('StockMovement', stockMovementSchema);

module.exports = StockMovement;
module.exports.MOVEMENT_TYPES = MOVEMENT_TYPES;
