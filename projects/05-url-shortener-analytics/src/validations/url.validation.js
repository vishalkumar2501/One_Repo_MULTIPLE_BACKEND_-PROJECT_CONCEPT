const Joi = require('joi');
const { ALIAS_REGEX } = require('../utils/base62');

const codeParamSchema = Joi.object({
  code: Joi.string().trim().pattern(ALIAS_REGEX).required().messages({
    'string.pattern.base': 'Invalid short code format'
  })
});

const createShortUrlSchema = Joi.object({
  originalUrl: Joi.string()
    .trim()
    .uri({ scheme: ['http', 'https'] })
    .max(2048)
    .required()
    .messages({
      'string.uri': 'originalUrl must be a valid HTTP or HTTPS URL',
      'any.required': 'originalUrl is required'
    }),
  customAlias: Joi.string().trim().pattern(ALIAS_REGEX).optional().messages({
    'string.pattern.base': 'customAlias must be 3-32 alphanumeric, hyphen, or underscore characters'
  }),
  title: Joi.string().trim().max(160).allow('').optional(),
  tags: Joi.array().items(Joi.string().trim().lowercase().max(30)).max(10).optional(),
  ttlSeconds: Joi.number().integer().min(10).max(31536000).optional(),
  expiresAt: Joi.date().greater('now').optional(),
  maxClicks: Joi.number().integer().min(1).max(10000000).optional()
});

const updateShortUrlSchema = Joi.object({
  originalUrl: Joi.string()
    .trim()
    .uri({ scheme: ['http', 'https'] })
    .max(2048)
    .optional(),
  title: Joi.string().trim().max(160).allow('').optional(),
  tags: Joi.array().items(Joi.string().trim().lowercase().max(30)).max(10).optional(),
  isActive: Joi.boolean().optional(),
  expiresAt: Joi.date().allow(null).optional(),
  maxClicks: Joi.number().integer().min(1).allow(null).optional()
})
  .min(1)
  .messages({
    'object.min': 'At least one field must be provided to update the short URL'
  });

const queryUrlsSchema = Joi.object({
  search: Joi.string().trim().max(100).optional(),
  tag: Joi.string().trim().lowercase().optional(),
  isActive: Joi.boolean().optional(),
  sortBy: Joi.string().valid('createdAt', 'clicksCount', 'lastClickedAt').default('createdAt'),
  order: Joi.string().valid('asc', 'desc').default('desc'),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20)
});

module.exports = {
  codeParamSchema,
  createShortUrlSchema,
  updateShortUrlSchema,
  queryUrlsSchema
};
