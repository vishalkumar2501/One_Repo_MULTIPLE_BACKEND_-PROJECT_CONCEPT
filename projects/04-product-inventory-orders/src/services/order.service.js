const db = require('../config/db');
const Order = require('../models/order.model');
const inventoryService = require('./inventory.service');
const ApiError = require('../utils/apiError');

/**
 * Resolves an Order document inside an optional transaction session.
 */
const resolveOrder = async (orderId, session = null) => {
  const query = Order.findById(orderId);
  if (query && typeof query.session === 'function' && session) {
    return query.session(session);
  }
  return query;
};

/**
 * Parameterized inventory side-effect handlers keyed by terminal/fulfillment status.
 */
const STATUS_INVENTORY_HANDLERS = {
  shipped: {
    movementType: 'fulfillment',
    deltaSign: -1,
    applyToProduct: (product, qty) => product.fulfillReservedStock(qty),
    defaultReason: (orderNumber) => `Order ${orderNumber} shipped`
  },
  cancelled: {
    movementType: 'release',
    deltaSign: 1,
    applyToProduct: (product, qty) => product.releaseStock(qty),
    defaultReason: (orderNumber) => `Order ${orderNumber} cancelled`
  },
  refunded: {
    movementType: 'refund_return',
    deltaSign: 1,
    applyToProduct: (product, qty) => product.adjustStock(qty),
    defaultReason: (orderNumber) => `Order ${orderNumber} refunded`
  }
};

/**
 * Applies inventory side-effects and records StockMovement audit logs during state transitions.
 */
const applyInventoryTransitionEffects = async (order, nextStatus, userId, note, session) => {
  const handler = STATUS_INVENTORY_HANDLERS[nextStatus];
  if (!handler) return;

  for (const item of order.items) {
    const product = await inventoryService.resolveProduct(item.product.toString(), session);
    if (!product) continue;

    const previousStock = product.stockQuantity;
    const previousReserved = product.reservedQuantity || 0;

    handler.applyToProduct(product, item.quantity);
    await product.save(session ? { session } : undefined);

    await inventoryService.logMovement({
      product,
      type: handler.movementType,
      quantityDelta: handler.deltaSign * item.quantity,
      previousStock,
      previousReserved,
      referenceOrder: order._id,
      reason: note || handler.defaultReason(order.orderNumber),
      performedBy: userId,
      session
    });
  }
};

/**
 * Places an order inside an ACID transaction with atomic stock reservation.
 */
const createOrderInTransaction = async ({ items, shippingAddress, notes, userId }) => {
  return db.withTransaction(async (session) => {
    const orderItems = [];
    const pendingMovements = [];
    let totalAmount = 0;

    for (const reqItem of items) {
      const identifier = reqItem.productId || reqItem.sku;
      const product = await inventoryService.resolveProduct(identifier, session);

      if (!product || !product.isActive) {
        throw ApiError.notFound(`Active product not found for "${identifier}"`);
      }

      const previousStock = product.stockQuantity;
      const previousReserved = product.reservedQuantity || 0;

      try {
        product.reserveStock(reqItem.quantity);
      } catch (err) {
        throw ApiError.badRequest(err.message);
      }

      await product.save(session ? { session } : undefined);

      const lineSubtotal = Math.round(product.price * reqItem.quantity * 100) / 100;
      totalAmount += lineSubtotal;

      orderItems.push({
        product: product._id,
        sku: product.sku,
        name: product.name,
        unitPrice: product.price,
        quantity: reqItem.quantity,
        subtotal: lineSubtotal
      });

      pendingMovements.push({
        product,
        type: 'reservation',
        quantityDelta: -reqItem.quantity,
        previousStock,
        previousReserved,
        reason: 'Order stock reservation',
        performedBy: userId,
        session
      });
    }

    const orderPayload = {
      orderNumber: Order.generateOrderNumber(),
      customer: userId,
      items: orderItems,
      totalAmount: Math.round(totalAmount * 100) / 100,
      shippingAddress,
      notes: notes || ''
    };

    const createdDocs = await Order.create([orderPayload], session ? { session } : {});
    const order = Array.isArray(createdDocs) ? createdDocs[0] : createdDocs;

    for (const movement of pendingMovements) {
      await inventoryService.logMovement({ ...movement, referenceOrder: order._id });
    }

    return order;
  });
};

/**
 * Advances an order through the finite state machine inside an ACID transaction.
 */
const transitionOrderInTransaction = async ({ orderId, nextStatus, note, userId }) => {
  return db.withTransaction(async (session) => {
    const order = await resolveOrder(orderId, session);
    if (!order) {
      throw ApiError.notFound('Order not found');
    }

    try {
      order.transitionTo(nextStatus, userId, note);
    } catch (err) {
      throw ApiError.badRequest(err.message);
    }

    await applyInventoryTransitionEffects(order, nextStatus, userId, note, session);
    await order.save(session ? { session } : undefined);
    return order;
  });
};

/**
 * Cancels an unshipped order or refunds a delivered order inside an ACID transaction.
 */
const cancelOrRefundOrderInTransaction = async ({ orderId, reason, user }) => {
  return db.withTransaction(async (session) => {
    const order = await resolveOrder(orderId, session);
    if (!order) {
      throw ApiError.notFound('Order not found');
    }

    const isPrivileged = ['warehouse_staff', 'manager', 'admin'].includes(user.role);
    if (!isPrivileged && !order.isOwnedBy(user.id)) {
      throw ApiError.forbidden('You can only cancel your own orders');
    }

    const targetStatus = order.status === 'delivered' ? 'refunded' : 'cancelled';
    if (targetStatus === 'refunded' && !['manager', 'admin'].includes(user.role)) {
      throw ApiError.forbidden('Only managers or admins can process refunds on delivered orders');
    }

    try {
      order.transitionTo(targetStatus, user._id, reason);
    } catch (err) {
      throw ApiError.badRequest(err.message);
    }

    await applyInventoryTransitionEffects(order, targetStatus, user._id, reason, session);
    await order.save(session ? { session } : undefined);
    return order;
  });
};

module.exports = {
  createOrderInTransaction,
  transitionOrderInTransaction,
  cancelOrRefundOrderInTransaction
};
