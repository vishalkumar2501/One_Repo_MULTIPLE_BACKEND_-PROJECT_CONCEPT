const db = require('../config/db');
const Order = require('../models/order.model');
const Product = require('../models/product.model');
const StockMovement = require('../models/stockMovement.model');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * Resolves a product by ObjectId or SKU, attaching the transaction session when supported.
 */
const resolveProductInSession = async (identifier, session) => {
  const query = Product.findByIdOrSku(identifier);
  if (query && typeof query.session === 'function' && session) {
    return query.session(session);
  }
  return query;
};

/**
 * Resolves an order by ID, attaching the transaction session when supported.
 */
const resolveOrderInSession = async (orderId, session) => {
  const query = Order.findById(orderId);
  if (query && typeof query.session === 'function' && session) {
    return query.session(session);
  }
  return query;
};

/**
 * POST /api/v1/orders
 * Places a new order inside a Mongoose ACID transaction:
 * validates product availability, atomically reserves stock, captures immutable
 * price/SKU snapshots, and writes inventory reservation audit records.
 */
const createOrder = asyncHandler(async (req, res) => {
  const { items, shippingAddress, notes } = req.body;

  const createdOrder = await db.withTransaction(async (session) => {
    const orderItems = [];
    const movements = [];
    let totalAmount = 0;

    for (const reqItem of items) {
      const identifier = reqItem.productId || reqItem.sku;
      const product = await resolveProductInSession(identifier, session);

      if (!product || !product.isActive) {
        throw ApiError.notFound(`Active product not found for "${identifier}"`);
      }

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

      movements.push({
        product: product._id,
        sku: product.sku,
        type: 'reservation',
        quantityDelta: -reqItem.quantity,
        previousStock: product.stockQuantity,
        newStock: product.stockQuantity,
        previousReserved,
        newReserved: product.reservedQuantity,
        reason: 'Order stock reservation',
        performedBy: req.user._id
      });
    }

    const orderPayload = {
      orderNumber: Order.generateOrderNumber ? Order.generateOrderNumber() : undefined,
      customer: req.user._id,
      items: orderItems,
      totalAmount: Math.round(totalAmount * 100) / 100,
      shippingAddress,
      notes: notes || ''
    };

    const createdDocs = await Order.create([orderPayload], session ? { session } : {});
    const order = Array.isArray(createdDocs) ? createdDocs[0] : createdDocs;

    for (const movement of movements) {
      movement.referenceOrder = order._id;
      await StockMovement.recordMovement(movement, session);
    }

    return order;
  });

  ApiResponse.created(res, { order: createdOrder }, 'Order placed and inventory reserved successfully');
});

/**
 * GET /api/v1/orders
 * Lists orders. Customers only view their own orders; staff/managers/admins can filter all.
 */
const getOrders = asyncHandler(async (req, res) => {
  const { status, customer, sortBy = 'createdAt', order = 'desc', page = 1, limit = 20 } = req.query;

  const isPrivileged = ['warehouse_staff', 'manager', 'admin'].includes(req.user.role);
  const filter = {};

  if (!isPrivileged) {
    filter.customer = req.user._id;
  } else if (customer) {
    filter.customer = customer;
  }

  if (status) {
    filter.status = status;
  }

  const sortDir = order === 'asc' ? 1 : -1;
  const skip = (page - 1) * limit;

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .sort({ [sortBy]: sortDir })
      .skip(skip)
      .limit(limit)
      .populate('customer', 'name email'),
    Order.countDocuments(filter)
  ]);

  ApiResponse.ok(
    res,
    {
      orders,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1
      }
    },
    'Orders retrieved successfully'
  );
});

/**
 * GET /api/v1/orders/:id
 * Retrieves a single order with ownership enforcement.
 */
const getOrderById = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id).populate('customer', 'name email');
  if (!order) {
    throw ApiError.notFound('Order not found');
  }

  const isPrivileged = ['warehouse_staff', 'manager', 'admin'].includes(req.user.role);
  if (!isPrivileged && !order.isOwnedBy(req.user.id)) {
    throw ApiError.forbidden('You do not have permission to view this order');
  }

  ApiResponse.ok(res, { order }, 'Order retrieved successfully');
});

/**
 * Applies inventory side-effects during order state transitions inside an ACID session.
 */
const applyInventoryTransitionEffects = async (order, nextStatus, userId, note, session) => {
  if (nextStatus === 'shipped') {
    for (const item of order.items) {
      const product = await resolveProductInSession(item.product.toString(), session);
      if (!product) continue;

      const previousStock = product.stockQuantity;
      const previousReserved = product.reservedQuantity;

      product.reservedQuantity = Math.max(0, product.reservedQuantity - item.quantity);
      product.stockQuantity = Math.max(0, product.stockQuantity - item.quantity);
      await product.save(session ? { session } : undefined);

      await StockMovement.recordMovement(
        {
          product: product._id,
          sku: product.sku,
          type: 'fulfillment',
          quantityDelta: -item.quantity,
          previousStock,
          newStock: product.stockQuantity,
          previousReserved,
          newReserved: product.reservedQuantity,
          referenceOrder: order._id,
          reason: note || `Order ${order.orderNumber} shipped`,
          performedBy: userId
        },
        session
      );
    }
  } else if (nextStatus === 'cancelled') {
    for (const item of order.items) {
      const product = await resolveProductInSession(item.product.toString(), session);
      if (!product) continue;

      const previousReserved = product.reservedQuantity;
      product.releaseStock(item.quantity);
      await product.save(session ? { session } : undefined);

      await StockMovement.recordMovement(
        {
          product: product._id,
          sku: product.sku,
          type: 'release',
          quantityDelta: item.quantity,
          previousStock: product.stockQuantity,
          newStock: product.stockQuantity,
          previousReserved,
          newReserved: product.reservedQuantity,
          referenceOrder: order._id,
          reason: note || `Order ${order.orderNumber} cancelled`,
          performedBy: userId
        },
        session
      );
    }
  } else if (nextStatus === 'refunded') {
    for (const item of order.items) {
      const product = await resolveProductInSession(item.product.toString(), session);
      if (!product) continue;

      const previousStock = product.stockQuantity;
      product.adjustStock(item.quantity);
      await product.save(session ? { session } : undefined);

      await StockMovement.recordMovement(
        {
          product: product._id,
          sku: product.sku,
          type: 'refund_return',
          quantityDelta: item.quantity,
          previousStock,
          newStock: product.stockQuantity,
          previousReserved: product.reservedQuantity,
          newReserved: product.reservedQuantity,
          referenceOrder: order._id,
          reason: note || `Order ${order.orderNumber} refunded`,
          performedBy: userId
        },
        session
      );
    }
  }
};

/**
 * PATCH /api/v1/orders/:id/status
 * Advances an order through the strict finite state machine inside an ACID transaction.
 */
const transitionOrderStatus = asyncHandler(async (req, res) => {
  const { status: nextStatus, note = '' } = req.body;

  const updatedOrder = await db.withTransaction(async (session) => {
    const order = await resolveOrderInSession(req.params.id, session);
    if (!order) {
      throw ApiError.notFound('Order not found');
    }

    try {
      order.transitionTo(nextStatus, req.user._id, note);
    } catch (err) {
      throw ApiError.badRequest(err.message);
    }

    await applyInventoryTransitionEffects(order, nextStatus, req.user._id, note, session);
    await order.save(session ? { session } : undefined);
    return order;
  });

  ApiResponse.ok(res, { order: updatedOrder }, `Order transitioned to "${nextStatus}"`);
});

/**
 * POST /api/v1/orders/:id/cancel
 * Cancels an unshipped order (or refunds a delivered order for managers/admins)
 * and atomically releases/restores stock inside an ACID transaction.
 */
const cancelOrRefundOrder = asyncHandler(async (req, res) => {
  const { reason = 'Cancelled by request' } = req.body || {};

  const updatedOrder = await db.withTransaction(async (session) => {
    const order = await resolveOrderInSession(req.params.id, session);
    if (!order) {
      throw ApiError.notFound('Order not found');
    }

    const isPrivileged = ['warehouse_staff', 'manager', 'admin'].includes(req.user.role);
    if (!isPrivileged && !order.isOwnedBy(req.user.id)) {
      throw ApiError.forbidden('You can only cancel your own orders');
    }

    const targetStatus = order.status === 'delivered' ? 'refunded' : 'cancelled';
    if (targetStatus === 'refunded' && !['manager', 'admin'].includes(req.user.role)) {
      throw ApiError.forbidden('Only managers or admins can process refunds on delivered orders');
    }

    try {
      order.transitionTo(targetStatus, req.user._id, reason);
    } catch (err) {
      throw ApiError.badRequest(err.message);
    }

    await applyInventoryTransitionEffects(order, targetStatus, req.user._id, reason, session);
    await order.save(session ? { session } : undefined);
    return order;
  });

  ApiResponse.ok(
    res,
    { order: updatedOrder },
    `Order ${updatedOrder.status} and inventory updated successfully`
  );
});

module.exports = {
  createOrder,
  getOrders,
  getOrderById,
  transitionOrderStatus,
  cancelOrRefundOrder
};
