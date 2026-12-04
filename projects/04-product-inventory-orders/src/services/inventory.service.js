const db = require('../config/db');
const Product = require('../models/product.model');
const StockMovement = require('../models/stockMovement.model');
const ApiError = require('../utils/apiError');

/**
 * Resolves a product by ObjectId or SKU, attaching a Mongoose session when available.
 */
const resolveProduct = async (identifier, session = null) => {
  const query = Product.findByIdOrSku(identifier);
  if (query && typeof query.session === 'function' && session) {
    return query.session(session);
  }
  return query;
};

/**
 * Records an immutable StockMovement entry using pre/post stock snapshots.
 */
const logMovement = async ({
  product,
  type,
  quantityDelta,
  previousStock,
  previousReserved,
  referenceOrder = null,
  reason = '',
  performedBy = null,
  session = null
}) => {
  return StockMovement.recordMovement(
    {
      product: product._id,
      sku: product.sku,
      type,
      quantityDelta,
      previousStock,
      newStock: product.stockQuantity,
      previousReserved,
      newReserved: product.reservedQuantity || 0,
      referenceOrder,
      reason,
      performedBy
    },
    session
  );
};

/**
 * Adjusts physical stock on a single SKU and logs the movement.
 */
const adjustSingleProductStock = async ({ productId, delta, reason, userId }) => {
  const product = await Product.findById(productId);
  if (!product) {
    throw ApiError.notFound('Product not found');
  }

  const previousStock = product.stockQuantity;
  const previousReserved = product.reservedQuantity || 0;

  try {
    product.adjustStock(delta);
  } catch (err) {
    throw ApiError.badRequest(err.message);
  }

  await product.save();

  await logMovement({
    product,
    type: delta > 0 ? 'restock' : 'adjustment',
    quantityDelta: delta,
    previousStock,
    previousReserved,
    reason: reason || 'Manual stock adjustment',
    performedBy: userId
  });

  return product;
};

/**
 * Atomically restocks multiple SKUs inside a single ACID transaction.
 */
const batchRestockInTransaction = async ({ items, batchReason, userId }) => {
  return db.withTransaction(async (session) => {
    const results = [];

    for (const entry of items) {
      const identifier = entry.productId || entry.sku;
      const product = await resolveProduct(identifier, session);
      if (!product) {
        throw ApiError.notFound(`Product not found for "${identifier}"`);
      }

      const previousStock = product.stockQuantity;
      const previousReserved = product.reservedQuantity || 0;

      product.adjustStock(entry.quantity);
      await product.save(session ? { session } : undefined);

      await logMovement({
        product,
        type: 'restock',
        quantityDelta: entry.quantity,
        previousStock,
        previousReserved,
        reason: entry.reason || batchReason || 'Batch purchase order restock',
        performedBy: userId,
        session
      });

      results.push({
        productId: product._id,
        sku: product.sku,
        previousStock,
        newStock: product.stockQuantity,
        stockStatus: product.stockStatus
      });
    }

    return results;
  });
};

module.exports = {
  resolveProduct,
  logMovement,
  adjustSingleProductStock,
  batchRestockInTransaction
};
