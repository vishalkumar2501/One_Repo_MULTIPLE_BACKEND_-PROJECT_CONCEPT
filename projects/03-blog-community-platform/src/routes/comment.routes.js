const express = require('express');
const router = express.Router();
const {
  getCommentById,
  updateComment,
  deleteComment,
  toggleLikeComment
} = require('../controllers/comment.controller');
const { authenticate, requirePermission } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { commentIdParamSchema, updateCommentSchema } = require('../validations/comment.validation');

router.get('/:id', validate({ params: commentIdParamSchema }), getCommentById);

router.patch(
  '/:id',
  authenticate,
  validate({ params: commentIdParamSchema, body: updateCommentSchema }),
  updateComment
);

router.delete(
  '/:id',
  authenticate,
  validate({ params: commentIdParamSchema }),
  deleteComment
);

router.post(
  '/:id/like',
  authenticate,
  requirePermission('react:comment'),
  validate({ params: commentIdParamSchema }),
  toggleLikeComment
);

module.exports = router;
