const express = require('express');
const Joi = require('joi');
const router = express.Router();
const {
  flagArticle,
  moderateArticle,
  flagComment,
  moderateComment,
  getModerationQueue,
  updateUserAccountStatus
} = require('../controllers/moderation.controller');
const { authenticate, authorize, requirePermission } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { objectIdParamSchema } = require('../validations/article.validation');
const {
  commentIdParamSchema,
  flagContentSchema,
  moderateArticleSchema,
  moderateCommentSchema,
  updateUserStatusSchema
} = require('../validations/comment.validation');

const userIdParamSchema = Joi.object({
  userId: Joi.string().pattern(/^[0-9a-fA-F]{24}$/).required().messages({
    'string.pattern.base': 'Invalid user ID format'
  })
});

// Community flagging (any authenticated user)
router.post(
  '/articles/:id/flag',
  authenticate,
  validate({ params: objectIdParamSchema, body: flagContentSchema }),
  flagArticle
);

router.post(
  '/comments/:id/flag',
  authenticate,
  validate({ params: commentIdParamSchema, body: flagContentSchema }),
  flagComment
);

// Moderator / Admin review endpoints
router.get(
  '/queue',
  authenticate,
  requirePermission('moderate:comment'),
  getModerationQueue
);

router.patch(
  '/articles/:id',
  authenticate,
  requirePermission('moderate:comment'),
  validate({ params: objectIdParamSchema, body: moderateArticleSchema }),
  moderateArticle
);

router.patch(
  '/comments/:id',
  authenticate,
  requirePermission('moderate:comment'),
  validate({ params: commentIdParamSchema, body: moderateCommentSchema }),
  moderateComment
);

// Admin-only user account status management
router.patch(
  '/users/:userId/status',
  authenticate,
  authorize('admin'),
  validate({ params: userIdParamSchema, body: updateUserStatusSchema }),
  updateUserAccountStatus
);

module.exports = router;
