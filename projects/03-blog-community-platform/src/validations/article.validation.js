const Joi = require('joi');
const { ARTICLE_STATUSES } = require('../models/article.model');

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const objectIdParamSchema = Joi.object({
  id: Joi.string().pattern(OBJECT_ID_REGEX).required().messages({
    'string.pattern.base': 'Invalid article ID format'
  })
});

const createArticleSchema = Joi.object({
  title: Joi.string().trim().min(5).max(160).required().messages({
    'string.min': 'Title must be at least 5 characters',
    'string.max': 'Title cannot exceed 160 characters',
    'any.required': 'Title is required'
  }),
  excerpt: Joi.string().trim().max(400).allow('').optional(),
  content: Joi.string().trim().min(20).required().messages({
    'string.min': 'Content must be at least 20 characters',
    'any.required': 'Content is required'
  }),
  category: Joi.string().pattern(OBJECT_ID_REGEX).allow(null).optional().messages({
    'string.pattern.base': 'Category must be a valid ObjectId'
  }),
  tags: Joi.array().items(Joi.string().pattern(OBJECT_ID_REGEX)).max(10).optional(),
  coverImage: Joi.string().trim().uri().allow('').optional().messages({
    'string.uri': 'Cover image must be a valid URL'
  }),
  status: Joi.string().valid('draft', 'published').default('draft')
});

const updateArticleSchema = Joi.object({
  title: Joi.string().trim().min(5).max(160).optional(),
  excerpt: Joi.string().trim().max(400).allow('').optional(),
  content: Joi.string().trim().min(20).optional(),
  category: Joi.string().pattern(OBJECT_ID_REGEX).allow(null).optional(),
  tags: Joi.array().items(Joi.string().pattern(OBJECT_ID_REGEX)).max(10).optional(),
  coverImage: Joi.string().trim().uri().allow('').optional(),
  regenerateSlug: Joi.boolean().optional()
})
  .min(1)
  .messages({
    'object.min': 'At least one field must be provided to update the article'
  });

const queryArticlesSchema = Joi.object({
  status: Joi.string().valid(...ARTICLE_STATUSES).optional(),
  category: Joi.string().pattern(OBJECT_ID_REGEX).optional(),
  tag: Joi.string().pattern(OBJECT_ID_REGEX).optional(),
  author: Joi.string().pattern(OBJECT_ID_REGEX).optional(),
  sortBy: Joi.string()
    .valid('publishedAt', 'createdAt', 'viewsCount', 'likesCount', 'commentsCount')
    .default('publishedAt'),
  order: Joi.string().valid('asc', 'desc').default('desc'),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(50).default(10)
});

const searchArticlesSchema = Joi.object({
  q: Joi.string().trim().min(1).max(200).required().messages({
    'string.min': 'Search query cannot be empty',
    'any.required': 'Search query parameter "q" is required'
  }),
  category: Joi.string().pattern(OBJECT_ID_REGEX).optional(),
  tag: Joi.string().pattern(OBJECT_ID_REGEX).optional(),
  author: Joi.string().pattern(OBJECT_ID_REGEX).optional(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(50).default(10)
});

module.exports = {
  objectIdParamSchema,
  createArticleSchema,
  updateArticleSchema,
  queryArticlesSchema,
  searchArticlesSchema
};
