const Joi = require('joi');

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const SKU_REGEX = /^[A-Z0-9][A-Z0-9-]{2,31}$/;

const productIdParamSchema = Joi.object({
  id: Joi.string().pattern(OBJECT_ID_REGEX).required().messages({
    'string.pattern.base': 'Invalid product ID format'
  })
});

const createProductSchema = Joi.object({
  sku: Joi.string().trim().uppercase().pattern(SKU_REGEX).required().messages({
    'string.pattern.base': 'SKU must be 3-32 uppercase alphanumeric characters or hyphens',
    'any.required': 'SKU is required'
  }),
  name: Joi.string().trim().min(2).max(120).required(),
  description: Joi.string().trim().max(1000).allow('').optional(),
  category: Joi.string().trim().min(2).max(60).required(),
  price: Joi.number().min(0).required(),
  costPrice: Joi.number().min(0).default(0),
  stockQuantity: Joi.number().integer().min(0).default(0),
  lowStockThreshold: Joi.number().integer().min(0).optional(),
  warehouseLocation: Joi.string().trim().max(60).optional(),
  isActive: Joi.boolean().default(true)
});

const updateProductSchema = Joi.object({
  name: Joi.string().trim().min(2).max(120).optional(),
  description: Joi.string().trim().max(1000).allow('').optional(),
  category: Joi.string().trim().min(2).max(60).optional(),
  price: Joi.number().min(0).optional(),
  costPrice: Joi.number().min(0).optional(),
  lowStockThreshold: Joi.number().integer().min(0).optional(),
  warehouseLocation: Joi.string().trim().max(60).optional(),
  isActive: Joi.boolean().optional()
})
  .min(1)
  .messages({
    'object.min': 'At least one field must be provided to update the product'
  });

const adjustStockSchema = Joi.object({
  delta: Joi.number().integer().invalid(0).required().messages({
    'any.invalid': 'Stock delta must be a non-zero integer',
    'any.required': 'Stock delta is required'
  }),
  reason: Joi.string().trim().max(200).optional()
});

const queryProductsSchema = Joi.object({
  category: Joi.string().trim().optional(),
  search: Joi.string().trim().max(100).optional(),
  isActive: Joi.boolean().optional(),
  minPrice: Joi.number().min(0).optional(),
  maxPrice: Joi.number().min(0).optional(),
  sortBy: Joi.string().valid('createdAt', 'name', 'price', 'stockQuantity').default('createdAt'),
  order: Joi.string().valid('asc', 'desc').default('desc'),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20)
});

const batchRestockSchema = Joi.object({
  items: Joi.array()
    .items(
      Joi.object({
        productId: Joi.string().pattern(OBJECT_ID_REGEX).optional(),
        sku: Joi.string().trim().uppercase().optional(),
        quantity: Joi.number().integer().min(1).max(100000).required(),
        reason: Joi.string().trim().max(200).optional()
      }).or('productId', 'sku')
    )
    .min(1)
    .max(100)
    .required(),
  reason: Joi.string().trim().max(200).optional()
});

const queryMovementsSchema = Joi.object({
  productId: Joi.string().pattern(OBJECT_ID_REGEX).optional(),
  sku: Joi.string().trim().uppercase().optional(),
  type: Joi.string()
    .valid('initial', 'restock', 'adjustment', 'reservation', 'release', 'fulfillment', 'refund_return')
    .optional(),
  referenceOrder: Joi.string().pattern(OBJECT_ID_REGEX).optional(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20)
});

module.exports = {
  productIdParamSchema,
  createProductSchema,
  updateProductSchema,
  adjustStockSchema,
  queryProductsSchema,
  batchRestockSchema,
  queryMovementsSchema
};
