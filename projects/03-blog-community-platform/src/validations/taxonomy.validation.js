const Joi = require('joi');

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const HEX_COLOR_REGEX = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/;

const objectIdParamSchema = Joi.object({
  id: Joi.string().pattern(OBJECT_ID_REGEX).required().messages({
    'string.pattern.base': 'Invalid resource ID format'
  })
});

const createCategorySchema = Joi.object({
  name: Joi.string().trim().min(2).max(50).required().messages({
    'string.min': 'Category name must be at least 2 characters',
    'string.max': 'Category name cannot exceed 50 characters',
    'any.required': 'Category name is required'
  }),
  description: Joi.string().trim().max(300).allow('').optional(),
  color: Joi.string().trim().pattern(HEX_COLOR_REGEX).optional().messages({
    'string.pattern.base': 'Color must be a valid hex code (e.g. #3B82F6)'
  }),
  isActive: Joi.boolean().optional()
});

const updateCategorySchema = Joi.object({
  name: Joi.string().trim().min(2).max(50).optional(),
  description: Joi.string().trim().max(300).allow('').optional(),
  color: Joi.string().trim().pattern(HEX_COLOR_REGEX).optional(),
  isActive: Joi.boolean().optional()
})
  .min(1)
  .messages({
    'object.min': 'At least one field must be provided to update the category'
  });

const createTagSchema = Joi.object({
  name: Joi.string().trim().lowercase().min(2).max(30).required().messages({
    'string.min': 'Tag name must be at least 2 characters',
    'string.max': 'Tag name cannot exceed 30 characters',
    'any.required': 'Tag name is required'
  }),
  description: Joi.string().trim().max(200).allow('').optional()
});

const updateTagSchema = Joi.object({
  name: Joi.string().trim().lowercase().min(2).max(30).optional(),
  description: Joi.string().trim().max(200).allow('').optional()
})
  .min(1)
  .messages({
    'object.min': 'At least one field must be provided to update the tag'
  });

const queryTaxonomySchema = Joi.object({
  search: Joi.string().trim().max(100).optional(),
  isActive: Joi.boolean().optional(),
  sortBy: Joi.string().valid('name', 'createdAt', 'articlesCount', 'usageCount').optional(),
  order: Joi.string().valid('asc', 'desc').default('asc'),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20)
});

module.exports = {
  objectIdParamSchema,
  createCategorySchema,
  updateCategorySchema,
  createTagSchema,
  updateTagSchema,
  queryTaxonomySchema
};
