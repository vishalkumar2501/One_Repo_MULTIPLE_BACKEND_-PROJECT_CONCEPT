const ShortUrl = require('../models/shortUrl.model');
const urlService = require('../services/url.service');
const config = require('../config/env');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const { urlCache } = require('../utils/cache');
const { escapeRegex, buildPagination } = require('../utils/queryHelpers');

const ensureOwnerOrAdmin = (doc, user) => {
  if (user.role === 'admin') return;
  if (!doc.isOwnedBy(user.id)) {
    throw ApiError.forbidden('You do not have permission to manage this short URL');
  }
};

/**
 * POST /api/v1/urls
 * Creates a shortened URL (Base62 or custom alias, optional TTL/maxClicks).
 */
const createUrl = asyncHandler(async (req, res) => {
  const shortUrlDoc = await urlService.createShortUrl({
    payload: req.body,
    userId: req.user ? req.user._id : null
  });

  const shortLink = `${config.baseUrl}/${shortUrlDoc.shortCode}`;

  ApiResponse.created(
    res,
    { shortUrl: shortUrlDoc, shortLink },
    'Short URL created successfully'
  );
});

/**
 * GET /api/v1/urls
 * Lists shortened URLs owned by the authenticated user (or all for admin).
 */
const getMyUrls = asyncHandler(async (req, res) => {
  const { search, tag, isActive, sortBy = 'createdAt', order = 'desc', page = 1, limit = 20 } = req.query;

  const filter = {};
  if (req.user.role !== 'admin') {
    filter.owner = req.user._id;
  }
  if (typeof isActive === 'boolean') filter.isActive = isActive;
  if (tag) filter.tags = tag;

  if (search) {
    const safe = escapeRegex(search);
    filter.$or = [
      { shortCode: { $regex: safe, $options: 'i' } },
      { originalUrl: { $regex: safe, $options: 'i' } },
      { title: { $regex: safe, $options: 'i' } }
    ];
  }

  const sortDir = order === 'asc' ? 1 : -1;
  const skip = (page - 1) * limit;

  const [urls, total] = await Promise.all([
    ShortUrl.find(filter).sort({ [sortBy]: sortDir }).skip(skip).limit(limit),
    ShortUrl.countDocuments(filter)
  ]);

  ApiResponse.ok(
    res,
    {
      urls,
      pagination: buildPagination(total, page, limit)
    },
    'Short URLs retrieved successfully'
  );
});

/**
 * GET /api/v1/urls/:code
 * Retrieves metadata for a single short URL (owner or admin).
 */
const getUrlDetails = asyncHandler(async (req, res) => {
  const doc = await ShortUrl.findOne({ shortCode: req.params.code });
  if (!doc) {
    throw ApiError.notFound('Short URL not found');
  }

  ensureOwnerOrAdmin(doc, req.user);

  ApiResponse.ok(
    res,
    {
      shortUrl: doc,
      shortLink: `${config.baseUrl}/${doc.shortCode}`,
      isExpired: doc.isExpired(),
      hasReachedClickLimit: doc.hasReachedClickLimit()
    },
    'Short URL details retrieved successfully'
  );
});

/**
 * PATCH /api/v1/urls/:code
 * Updates destination URL, title, tags, TTL, or active state and invalidates/refreshes cache.
 */
const updateUrl = asyncHandler(async (req, res) => {
  const doc = await ShortUrl.findOne({ shortCode: req.params.code });
  if (!doc) {
    throw ApiError.notFound('Short URL not found');
  }

  ensureOwnerOrAdmin(doc, req.user);

  const updatable = ['originalUrl', 'title', 'tags', 'isActive', 'expiresAt', 'maxClicks'];
  for (const field of updatable) {
    if (req.body[field] !== undefined) {
      doc[field] = req.body[field];
    }
  }

  await doc.save();

  // Invalidate stale cache and re-warm if still active
  urlCache.delete(doc.shortCode);
  if (doc.isAccessible()) {
    const ttlMs = urlService.computeCacheTtl(doc.expiresAt);
    if (ttlMs > 0) {
      urlCache.set(doc.shortCode, urlService.toCacheEntry(doc), ttlMs);
    }
  }

  ApiResponse.ok(res, { shortUrl: doc }, 'Short URL updated successfully');
});

/**
 * DELETE /api/v1/urls/:code
 * Deletes a short URL and evicts it from the cache.
 */
const deleteUrl = asyncHandler(async (req, res) => {
  const doc = await ShortUrl.findOne({ shortCode: req.params.code });
  if (!doc) {
    throw ApiError.notFound('Short URL not found');
  }

  ensureOwnerOrAdmin(doc, req.user);

  await ShortUrl.deleteOne({ _id: doc._id });
  urlCache.delete(doc.shortCode);

  ApiResponse.ok(res, { shortCode: doc.shortCode }, 'Short URL deleted successfully');
});

/**
 * GET /:code (or /api/v1/r/:code)
 * Public high-throughput redirect endpoint with cache-first lookup and click stream logging.
 */
const redirectShortUrl = asyncHandler(async (req, res) => {
  const { originalUrl, cacheHit } = await urlService.resolveAndTrackClick({
    shortCode: req.params.code,
    req
  });

  res.setHeader('X-Cache', cacheHit ? 'HIT' : 'MISS');
  return res.redirect(302, originalUrl);
});

module.exports = {
  createUrl,
  getMyUrls,
  getUrlDetails,
  updateUrl,
  deleteUrl,
  redirectShortUrl
};
