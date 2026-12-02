const express = require('express');
const router = express.Router();
const {
  getArticles,
  searchArticles,
  getArticleByIdOrSlug,
  createArticle,
  updateArticle,
  deleteArticle,
  publishArticle,
  archiveArticle,
  toggleLikeArticle,
  toggleBookmarkArticle,
  getMyBookmarks
} = require('../controllers/article.controller');
const {
  getArticleComments,
  createComment
} = require('../controllers/comment.controller');
const { authenticate, optionalAuth, requirePermission } = require('../middleware/auth');
const { commentRateLimiter } = require('../middleware/rateLimiter');
const validate = require('../middleware/validate');
const {
  objectIdParamSchema,
  createArticleSchema,
  updateArticleSchema,
  queryArticlesSchema,
  searchArticlesSchema
} = require('../validations/article.validation');
const {
  articleIdParamSchema,
  createCommentSchema
} = require('../validations/comment.validation');

// Static / dedicated routes MUST precede /:idOrSlug
router.get('/search', validate({ query: searchArticlesSchema }), searchArticles);
router.get('/bookmarks/me', authenticate, getMyBookmarks);

// Public / optionalAuth read routes
router.get('/', optionalAuth, validate({ query: queryArticlesSchema }), getArticles);
router.get('/:idOrSlug', optionalAuth, getArticleByIdOrSlug);

// Author / Admin article management routes
router.post(
  '/',
  authenticate,
  requirePermission('create:article'),
  validate({ body: createArticleSchema }),
  createArticle
);

router.patch(
  '/:id',
  authenticate,
  requirePermission('edit:own_article'),
  validate({ params: objectIdParamSchema, body: updateArticleSchema }),
  updateArticle
);

router.delete(
  '/:id',
  authenticate,
  requirePermission('delete:own_article'),
  validate({ params: objectIdParamSchema }),
  deleteArticle
);

router.patch(
  '/:id/publish',
  authenticate,
  requirePermission('publish:own_article'),
  validate({ params: objectIdParamSchema }),
  publishArticle
);

router.patch(
  '/:id/archive',
  authenticate,
  requirePermission('edit:own_article'),
  validate({ params: objectIdParamSchema }),
  archiveArticle
);

// Community engagement routes
router.post(
  '/:id/like',
  authenticate,
  requirePermission('react:article'),
  validate({ params: objectIdParamSchema }),
  toggleLikeArticle
);

router.post(
  '/:id/bookmark',
  authenticate,
  requirePermission('react:article'),
  validate({ params: objectIdParamSchema }),
  toggleBookmarkArticle
);

// Nested comment thread routes on articles
router.get(
  '/:articleId/comments',
  validate({ params: articleIdParamSchema }),
  getArticleComments
);

router.post(
  '/:articleId/comments',
  authenticate,
  requirePermission('create:comment'),
  commentRateLimiter,
  validate({ params: articleIdParamSchema, body: createCommentSchema }),
  createComment
);

module.exports = router;
