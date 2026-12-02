const Joi = require('joi');

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const articleIdParamSchema = Joi.object({
  articleId: Joi.string().pattern(OBJECT_ID_REGEX).required().messages({
    'string.pattern.base': 'Invalid article ID format'
  })
});

const commentIdParamSchema = Joi.object({
  id: Joi.string().pattern(OBJECT_ID_REGEX).required().messages({
    'string.pattern.base': 'Invalid comment ID format'
  })
});

const createCommentSchema = Joi.object({
  content: Joi.string().trim().min(1).max(2000).required().messages({
    'string.min': 'Comment content cannot be empty',
    'string.max': 'Comment cannot exceed 2000 characters',
    'any.required': 'Comment content is required'
  }),
  parentComment: Joi.string().pattern(OBJECT_ID_REGEX).allow(null).optional().messages({
    'string.pattern.base': 'Invalid parent comment ID format'
  })
});

const updateCommentSchema = Joi.object({
  content: Joi.string().trim().min(1).max(2000).required().messages({
    'string.min': 'Comment content cannot be empty',
    'string.max': 'Comment cannot exceed 2000 characters',
    'any.required': 'Comment content is required'
  })
});

const flagContentSchema = Joi.object({
  reason: Joi.string().trim().min(5).max(300).required().messages({
    'string.min': 'Flag reason must be at least 5 characters',
    'any.required': 'Flag reason is required'
  })
});

const moderateArticleSchema = Joi.object({
  action: Joi.string().valid('approve', 'flag', 'archive').required(),
  note: Joi.string().trim().max(300).allow('').optional()
});

const moderateCommentSchema = Joi.object({
  action: Joi.string().valid('restore', 'hide', 'delete').required(),
  note: Joi.string().trim().max(300).allow('').optional()
});

const updateUserStatusSchema = Joi.object({
  accountStatus: Joi.string().valid('active', 'suspended', 'deactivated').required()
});

module.exports = {
  articleIdParamSchema,
  commentIdParamSchema,
  createCommentSchema,
  updateCommentSchema,
  flagContentSchema,
  moderateArticleSchema,
  moderateCommentSchema,
  updateUserStatusSchema
};
