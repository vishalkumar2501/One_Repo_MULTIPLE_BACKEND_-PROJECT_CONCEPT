const Article = require('../models/article.model');
const User = require('../models/user.model');
const Tag = require('../models/tag.model');
const Category = require('../models/category.model');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const { generateUniqueSlug } = require('../utils/slugify');

/**
 * Checks whether the current user is allowed to modify or delete the article.
 */
const ensureOwnershipOrAdmin = (article, user) => {
  if (!article.isOwnedBy(user.id) && user.role !== 'admin') {
    throw ApiError.forbidden('You do not have permission to modify this article');
  }
};

/**
 * GET /api/v1/articles
 * List articles with filtering, sorting, and pagination.
 * Unauthenticated or non-admin users only see published articles (unless querying own drafts).
 */
const getArticles = asyncHandler(async (req, res) => {
  const {
    status,
    category,
    tag,
    author,
    sortBy = 'publishedAt',
    order = 'desc',
    page = 1,
    limit = 10
  } = req.query;

  const filter = {};
  if (category) filter.category = category;
  if (tag) filter.tags = tag;
  if (author) filter.author = author;

  const isPrivileged = req.user && ['admin', 'moderator'].includes(req.user.role);
  const isQueryingOwn = req.user && author && author === req.user.id;

  if (status && status !== 'published') {
    if (!isPrivileged && !isQueryingOwn) {
      throw ApiError.forbidden('Only authors (for their own posts) or moderators/admins can query non-published articles');
    }
    filter.status = status;
  } else {
    filter.status = status || 'published';
  }

  const sortDir = order === 'asc' ? 1 : -1;
  const skip = (page - 1) * limit;

  const [articles, total] = await Promise.all([
    Article.find(filter)
      .sort({ [sortBy]: sortDir, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('author', 'name avatar bio')
      .populate('category', 'name slug color')
      .populate('tags', 'name slug'),
    Article.countDocuments(filter)
  ]);

  ApiResponse.ok(
    res,
    {
      articles,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
        hasNextPage: page * limit < total,
        hasPrevPage: page > 1
      }
    },
    'Articles retrieved successfully'
  );
});

/**
 * GET /api/v1/articles/search
 * Full-text search across published articles using MongoDB weighted text index.
 */
const searchArticles = asyncHandler(async (req, res) => {
  const { q, category, tag, author, page = 1, limit = 10 } = req.query;

  const result = await Article.searchArticles({
    q,
    category,
    tag,
    author,
    status: 'published',
    page,
    limit
  });

  ApiResponse.ok(
    res,
    {
      query: q,
      articles: result.articles,
      pagination: {
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: Math.ceil(result.total / result.limit) || 1
      }
    },
    'Search completed successfully'
  );
});

/**
 * GET /api/v1/articles/:idOrSlug
 * Retrieve a single article by ObjectId or SEO slug.
 * Increments view count for published articles.
 */
const getArticleByIdOrSlug = asyncHandler(async (req, res) => {
  const article = await Article.findByIdOrSlug(req.params.idOrSlug)
    .populate('author', 'name avatar bio socialLinks')
    .populate('category', 'name slug color')
    .populate('tags', 'name slug');

  if (!article) {
    throw ApiError.notFound('Article not found');
  }

  if (article.status !== 'published') {
    const isPrivileged = req.user && ['admin', 'moderator'].includes(req.user.role);
    const isOwner = req.user && article.isOwnedBy(req.user.id);
    if (!isPrivileged && !isOwner) {
      throw ApiError.notFound('Article not found');
    }
  } else {
    article.viewsCount = (article.viewsCount || 0) + 1;
    await article.save({ validateModifiedOnly: true });
  }

  ApiResponse.ok(res, { article }, 'Article retrieved successfully');
});

/**
 * POST /api/v1/articles
 * Create a new article with collision-resistant SEO slug and reading time calculation.
 */
const createArticle = asyncHandler(async (req, res) => {
  const { title, excerpt, content, category, tags, coverImage, status } = req.body;

  const slug = await generateUniqueSlug(Article, title);

  const article = await Article.create({
    title,
    slug,
    excerpt,
    content,
    author: req.user._id,
    category: category || null,
    tags: tags || [],
    coverImage: coverImage || '',
    status: status || 'draft'
  });

  // Best-effort counter updates
  await User.findByIdAndUpdate(req.user._id, { $inc: { articlesCount: 1 } });
  if (category) {
    await Category.findByIdAndUpdate(category, { $inc: { articlesCount: 1 } });
  }
  if (Array.isArray(tags) && tags.length > 0) {
    await Tag.updateMany({ _id: { $in: tags } }, { $inc: { usageCount: 1 } });
  }

  ApiResponse.created(res, { article }, 'Article created successfully');
});

/**
 * PATCH /api/v1/articles/:id
 * Update an existing article (author owner or admin).
 */
const updateArticle = asyncHandler(async (req, res) => {
  const article = await Article.findById(req.params.id);
  if (!article) {
    throw ApiError.notFound('Article not found');
  }

  ensureOwnershipOrAdmin(article, req.user);

  const { title, excerpt, content, category, tags, coverImage, regenerateSlug } = req.body;

  if (title !== undefined) {
    article.title = title;
    if (regenerateSlug) {
      article.slug = await generateUniqueSlug(Article, title, article._id);
    }
  }
  if (excerpt !== undefined) article.excerpt = excerpt;
  if (content !== undefined) article.content = content;
  if (category !== undefined) article.category = category;
  if (tags !== undefined) article.tags = tags;
  if (coverImage !== undefined) article.coverImage = coverImage;

  await article.save();

  ApiResponse.ok(res, { article }, 'Article updated successfully');
});

/**
 * DELETE /api/v1/articles/:id
 * Delete an article (author owner or admin).
 */
const deleteArticle = asyncHandler(async (req, res) => {
  const article = await Article.findById(req.params.id);
  if (!article) {
    throw ApiError.notFound('Article not found');
  }

  ensureOwnershipOrAdmin(article, req.user);

  await Article.deleteOne({ _id: article._id });
  await User.findByIdAndUpdate(article.author, { $inc: { articlesCount: -1 } });

  ApiResponse.ok(res, { id: article._id }, 'Article deleted successfully');
});

/**
 * PATCH /api/v1/articles/:id/publish
 * Publish a draft or archived article.
 */
const publishArticle = asyncHandler(async (req, res) => {
  const article = await Article.findById(req.params.id);
  if (!article) {
    throw ApiError.notFound('Article not found');
  }

  ensureOwnershipOrAdmin(article, req.user);

  if (article.status === 'flagged' && req.user.role !== 'admin') {
    throw ApiError.forbidden('Flagged articles require moderator/admin review before publishing');
  }

  article.publish();
  await article.save();

  ApiResponse.ok(res, { article }, 'Article published successfully');
});

/**
 * PATCH /api/v1/articles/:id/archive
 * Archive an article.
 */
const archiveArticle = asyncHandler(async (req, res) => {
  const article = await Article.findById(req.params.id);
  if (!article) {
    throw ApiError.notFound('Article not found');
  }

  ensureOwnershipOrAdmin(article, req.user);

  article.archive();
  await article.save();

  ApiResponse.ok(res, { article }, 'Article archived successfully');
});

/**
 * POST /api/v1/articles/:id/like
 * Toggle like reaction on a published article.
 */
const toggleLikeArticle = asyncHandler(async (req, res) => {
  const article = await Article.findById(req.params.id);
  if (!article || article.status !== 'published') {
    throw ApiError.notFound('Published article not found');
  }

  const { active, count } = article.toggleReaction('likes', req.user._id);
  await article.save({ validateModifiedOnly: true });

  ApiResponse.ok(
    res,
    { articleId: article._id, liked: active, likesCount: count },
    active ? 'Article liked' : 'Article unliked'
  );
});

/**
 * POST /api/v1/articles/:id/bookmark
 * Toggle bookmark reaction on a published article.
 */
const toggleBookmarkArticle = asyncHandler(async (req, res) => {
  const article = await Article.findById(req.params.id);
  if (!article || article.status !== 'published') {
    throw ApiError.notFound('Published article not found');
  }

  const { active, count } = article.toggleReaction('bookmarks', req.user._id);
  await article.save({ validateModifiedOnly: true });

  ApiResponse.ok(
    res,
    { articleId: article._id, bookmarked: active, bookmarksCount: count },
    active ? 'Article bookmarked' : 'Article removed from bookmarks'
  );
});

/**
 * GET /api/v1/articles/bookmarks/me
 * List published articles bookmarked by the authenticated user.
 */
const getMyBookmarks = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page || '1', 10));
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit || '10', 10)));
  const skip = (page - 1) * limit;

  const filter = { bookmarks: req.user._id, status: 'published' };
  const [articles, total] = await Promise.all([
    Article.find(filter)
      .sort({ publishedAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('author', 'name avatar')
      .populate('category', 'name slug color'),
    Article.countDocuments(filter)
  ]);

  ApiResponse.ok(
    res,
    {
      articles,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1
      }
    },
    'Bookmarked articles retrieved successfully'
  );
});

module.exports = {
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
};
