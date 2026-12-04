const Order = require('../models/order.model');
const orderService = require('../services/order.service');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const { buildPagination } = require('../utils/queryHelpers');

const createOrder = asyncHandler(async (req, res) => {
  const order = await orderService.createOrderInTransaction({
    items: req.body.items,
    shippingAddress: req.body.shippingAddress,
    notes: req.body.notes,
    userId: req.user._id
  });

  ApiResponse.created(res, { order }, 'Order placed and inventory reserved successfully');
});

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
    { orders, pagination: buildPagination(total, page, limit) },
    'Orders retrieved successfully'
  );
});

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

const transitionOrderStatus = asyncHandler(async (req, res) => {
  const order = await orderService.transitionOrderInTransaction({
    orderId: req.params.id,
    nextStatus: req.body.status,
    note: req.body.note || '',
    userId: req.user._id
  });

  ApiResponse.ok(res, { order }, `Order transitioned to "${order.status}"`);
});

const cancelOrRefundOrder = asyncHandler(async (req, res) => {
  const order = await orderService.cancelOrRefundOrderInTransaction({
    orderId: req.params.id,
    reason: (req.body && req.body.reason) || 'Cancelled by request',
    user: req.user
  });

  ApiResponse.ok(
    res,
    { order },
    `Order ${order.status} and inventory updated successfully`
  );
});

module.exports = {
  createOrder,
  getOrders,
  getOrderById,
  transitionOrderStatus,
  cancelOrRefundOrder
};
