const Joi = require('joi');
const { ORDER_STATUSES } = require('../models/order.model');

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const orderIdParamSchema = Joi.object({
  id: Joi.string().pattern(OBJECT_ID_REGEX).required().messages({
    'string.pattern.base': 'Invalid order ID format'
  })
});

const createOrderSchema = Joi.object({
  items: Joi.array()
    .items(
      Joi.object({
        productId: Joi.string().pattern(OBJECT_ID_REGEX).optional(),
        sku: Joi.string().trim().uppercase().optional(),
        quantity: Joi.number().integer().min(1).max(1000).required()
      }).or('productId', 'sku')
    )
    .min(1)
    .max(50)
    .required()
    .messages({
      'array.min': 'Order must include at least one item'
    }),
  shippingAddress: Joi.object({
    street: Joi.string().trim().min(2).max(120).required(),
    city: Joi.string().trim().min(2).max(60).required(),
    state: Joi.string().trim().max(60).allow('').optional(),
    postalCode: Joi.string().trim().min(3).max(20).required(),
    country: Joi.string().trim().min(2).max(60).required()
  }).required(),
  notes: Joi.string().trim().max(500).allow('').optional()
});

const transitionOrderSchema = Joi.object({
  status: Joi.string()
    .valid(...ORDER_STATUSES)
    .required(),
  note: Joi.string().trim().max(300).allow('').optional()
});

const cancelOrderSchema = Joi.object({
  reason: Joi.string().trim().min(3).max(300).optional()
});

const queryOrdersSchema = Joi.object({
  status: Joi.string()
    .valid(...ORDER_STATUSES)
    .optional(),
  customer: Joi.string().pattern(OBJECT_ID_REGEX).optional(),
  sortBy: Joi.string().valid('createdAt', 'totalAmount', 'status').default('createdAt'),
  order: Joi.string().valid('asc', 'desc').default('desc'),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20)
});

module.exports = {
  orderIdParamSchema,
  createOrderSchema,
  transitionOrderSchema,
  cancelOrderSchema,
  queryOrdersSchema
};
