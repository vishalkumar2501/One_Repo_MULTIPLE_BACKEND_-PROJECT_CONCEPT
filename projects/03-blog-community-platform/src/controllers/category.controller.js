const Category = require('../models/category.model');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const { slugify, escapeRegex } = require('../utils/slugify');

/**
 * GET /api/v1/categories
 * List categories with optional active filter, search, sorting, and pagination.
 */
const getCategories = asyncHandler(async (req, res) => {
  const { search, isActive, sortBy = 'name', order = 'asc', page = 1, limit = 20 } = req.query;

  const filter = {};
  if (typeof isActive === 'boolean') {
    filter.isActive = isActive;
  }
  if (search) {
    filter.name = { $regex: escapeRegex(search), $options: 'i' };
  }

  const allowedSort = ['name', 'createdAt', 'articlesCount'];
  const sortField = allowedSort.includes(sortBy) ? sortBy : 'name';
  const sortDirection = order === 'desc' ? -1 : 1;
  const skip = (page - 1) * limit;

  const [categories, total] = await Promise.all([
    Category.find(filter).sort({ [sortField]: sortDirection }).skip(skip).limit(limit),
    Category.countDocuments(filter)
  ]);

  ApiResponse.ok(
    res,
    {
      categories,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1
      }
    },
    'Categories retrieved successfully'
  );
});

/**
 * GET /api/v1/categories/:idOrSlug
 * Retrieve a single category by ObjectId or slug.
 */
const getCategoryByIdOrSlug = asyncHandler(async (req, res) => {
  const category = await Category.findByIdOrSlug(req.params.idOrSlug);
  if (!category) {
    throw ApiError.notFound('Category not found');
  }

  ApiResponse.ok(res, { category }, 'Category retrieved successfully');
});

/**
 * POST /api/v1/categories
 * Create a new category (Admin only).
 */
const createCategory = asyncHandler(async (req, res) => {
  const slug = slugify(req.body.name);
  const existing = await Category.findOne({ $or: [{ slug }, { name: req.body.name }] });
  if (existing) {
    throw ApiError.conflict(`Category "${req.body.name}" already exists`);
  }

  const category = await Category.create({
    ...req.body,
    slug,
    createdBy: req.user._id
  });

  ApiResponse.created(res, { category }, 'Category created successfully');
});

/**
 * PATCH /api/v1/categories/:id
 * Update an existing category (Admin only).
 */
const updateCategory = asyncHandler(async (req, res) => {
  const category = await Category.findById(req.params.id);
  if (!category) {
    throw ApiError.notFound('Category not found');
  }

  if (req.body.name && req.body.name !== category.name) {
    const newSlug = slugify(req.body.name);
    const conflict = await Category.findOne({
      _id: { $ne: category._id },
      $or: [{ slug: newSlug }, { name: req.body.name }]
    });
    if (conflict) {
      throw ApiError.conflict(`Category "${req.body.name}" already exists`);
    }
    category.name = req.body.name;
    category.slug = newSlug;
  }

  if (req.body.description !== undefined) category.description = req.body.description;
  if (req.body.color !== undefined) category.color = req.body.color;
  if (req.body.isActive !== undefined) category.isActive = req.body.isActive;

  await category.save();

  ApiResponse.ok(res, { category }, 'Category updated successfully');
});

/**
 * DELETE /api/v1/categories/:id
 * Delete a category (Admin only).
 */
const deleteCategory = asyncHandler(async (req, res) => {
  const category = await Category.findById(req.params.id);
  if (!category) {
    throw ApiError.notFound('Category not found');
  }

  await Category.deleteOne({ _id: category._id });

  ApiResponse.ok(res, { id: category._id }, 'Category deleted successfully');
});

module.exports = {
  getCategories,
  getCategoryByIdOrSlug,
  createCategory,
  updateCategory,
  deleteCategory
};
