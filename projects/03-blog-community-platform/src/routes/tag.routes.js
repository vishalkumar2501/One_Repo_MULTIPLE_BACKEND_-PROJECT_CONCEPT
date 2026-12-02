const express = require('express');
const router = express.Router();
const {
  getTags,
  getTagByIdOrSlug,
  createTag,
  updateTag,
  deleteTag
} = require('../controllers/tag.controller');
const { authenticate, requirePermission } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  objectIdParamSchema,
  createTagSchema,
  updateTagSchema,
  queryTaxonomySchema
} = require('../validations/taxonomy.validation');

// Public routes
router.get('/', validate({ query: queryTaxonomySchema }), getTags);
router.get('/:idOrSlug', getTagByIdOrSlug);

// Moderator & Admin protected routes
router.post(
  '/',
  authenticate,
  requirePermission('manage:tags'),
  validate({ body: createTagSchema }),
  createTag
);

router.patch(
  '/:id',
  authenticate,
  requirePermission('manage:tags'),
  validate({ params: objectIdParamSchema, body: updateTagSchema }),
  updateTag
);

router.delete(
  '/:id',
  authenticate,
  requirePermission('manage:tags'),
  validate({ params: objectIdParamSchema }),
  deleteTag
);

module.exports = router;
