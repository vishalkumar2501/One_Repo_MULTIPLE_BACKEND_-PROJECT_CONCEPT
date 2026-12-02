const express = require('express');
const router = express.Router();
const {
  getCategories,
  getCategoryByIdOrSlug,
  createCategory,
  updateCategory,
  deleteCategory
} = require('../controllers/category.controller');
const { authenticate, requirePermission } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  objectIdParamSchema,
  createCategorySchema,
  updateCategorySchema,
  queryTaxonomySchema
} = require('../validations/taxonomy.validation');

// Public routes
router.get('/', validate({ query: queryTaxonomySchema }), getCategories);
router.get('/:idOrSlug', getCategoryByIdOrSlug);

// Admin-protected routes
router.post(
  '/',
  authenticate,
  requirePermission('manage:categories'),
  validate({ body: createCategorySchema }),
  createCategory
);

router.patch(
  '/:id',
  authenticate,
  requirePermission('manage:categories'),
  validate({ params: objectIdParamSchema, body: updateCategorySchema }),
  updateCategory
);

router.delete(
  '/:id',
  authenticate,
  requirePermission('manage:categories'),
  validate({ params: objectIdParamSchema }),
  deleteCategory
);

module.exports = router;
