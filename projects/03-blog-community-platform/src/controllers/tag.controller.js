const Tag = require('../models/tag.model');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const { slugify, escapeRegex } = require('../utils/slugify');

/**
 * GET /api/v1/tags
 * List tags with optional search, sorting (default by usageCount desc), and pagination.
 */
const getTags = asyncHandler(async (req, res) => {
  const { search, sortBy = 'usageCount', order = 'desc', page = 1, limit = 30 } = req.query;

  const filter = {};
  if (search) {
    filter.name = { $regex: escapeRegex(search), $options: 'i' };
  }

  const allowedSort = ['name', 'createdAt', 'usageCount'];
  const sortField = allowedSort.includes(sortBy) ? sortBy : 'usageCount';
  const sortDirection = order === 'asc' ? 1 : -1;
  const skip = (page - 1) * limit;

  const [tags, total] = await Promise.all([
    Tag.find(filter).sort({ [sortField]: sortDirection }).skip(skip).limit(limit),
    Tag.countDocuments(filter)
  ]);

  ApiResponse.ok(
    res,
    {
      tags,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1
      }
    },
    'Tags retrieved successfully'
  );
});

/**
 * GET /api/v1/tags/:idOrSlug
 * Retrieve a single tag by ObjectId or slug.
 */
const getTagByIdOrSlug = asyncHandler(async (req, res) => {
  const tag = await Tag.findByIdOrSlug(req.params.idOrSlug);
  if (!tag) {
    throw ApiError.notFound('Tag not found');
  }

  ApiResponse.ok(res, { tag }, 'Tag retrieved successfully');
});

/**
 * POST /api/v1/tags
 * Create a new tag (Moderator or Admin).
 */
const createTag = asyncHandler(async (req, res) => {
  const normalizedName = req.body.name.toLowerCase().trim();
  const slug = slugify(normalizedName);

  const existing = await Tag.findOne({ $or: [{ slug }, { name: normalizedName }] });
  if (existing) {
    throw ApiError.conflict(`Tag "${normalizedName}" already exists`);
  }

  const tag = await Tag.create({
    ...req.body,
    name: normalizedName,
    slug,
    createdBy: req.user._id
  });

  ApiResponse.created(res, { tag }, 'Tag created successfully');
});

/**
 * PATCH /api/v1/tags/:id
 * Update an existing tag (Moderator or Admin).
 */
const updateTag = asyncHandler(async (req, res) => {
  const tag = await Tag.findById(req.params.id);
  if (!tag) {
    throw ApiError.notFound('Tag not found');
  }

  if (req.body.name) {
    const normalizedName = req.body.name.toLowerCase().trim();
    const newSlug = slugify(normalizedName);

    if (normalizedName !== tag.name) {
      const conflict = await Tag.findOne({
        _id: { $ne: tag._id },
        $or: [{ slug: newSlug }, { name: normalizedName }]
      });
      if (conflict) {
        throw ApiError.conflict(`Tag "${normalizedName}" already exists`);
      }
      tag.name = normalizedName;
      tag.slug = newSlug;
    }
  }

  if (req.body.description !== undefined) {
    tag.description = req.body.description;
  }

  await tag.save();

  ApiResponse.ok(res, { tag }, 'Tag updated successfully');
});

/**
 * DELETE /api/v1/tags/:id
 * Delete a tag (Moderator or Admin).
 */
const deleteTag = asyncHandler(async (req, res) => {
  const tag = await Tag.findById(req.params.id);
  if (!tag) {
    throw ApiError.notFound('Tag not found');
  }

  await Tag.deleteOne({ _id: tag._id });

  ApiResponse.ok(res, { id: tag._id }, 'Tag deleted successfully');
});

module.exports = {
  getTags,
  getTagByIdOrSlug,
  createTag,
  updateTag,
  deleteTag
};
