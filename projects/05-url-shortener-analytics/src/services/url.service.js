const ShortUrl = require('../models/shortUrl.model');
const ClickEvent = require('../models/clickEvent.model');
const config = require('../config/env');
const ApiError = require('../utils/apiError');
const { generateShortCode, isValidAlias } = require('../utils/base62');
const { urlCache } = require('../utils/cache');
const {
  parseUserAgent,
  extractReferrerDomain,
  hashIpAddress
} = require('../utils/userAgentParser');

/**
 * Generates a collision-resistant Base62 short code checking existing DB documents.
 */
const allocateUniqueShortCode = async () => {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = generateShortCode(7);
    const exists = await ShortUrl.exists({ shortCode: candidate });
    if (!exists) return candidate;
  }
  return generateShortCode(9);
};

/**
 * Builds a cache-safe descriptor for fast redirect lookups.
 */
const toCacheEntry = (doc) => ({
  _id: doc._id,
  shortCode: doc.shortCode,
  originalUrl: doc.originalUrl,
  isActive: doc.isActive,
  expiresAt: doc.expiresAt,
  maxClicks: doc.maxClicks,
  clicksCount: doc.clicksCount
});

/**
 * Computes effective cache TTL aligned with link expiration if shorter than default.
 */
const computeCacheTtl = (expiresAt) => {
  if (!expiresAt) return config.cache.ttlMs;
  const remainingMs = new Date(expiresAt).getTime() - Date.now();
  if (remainingMs <= 0) return 0;
  return Math.min(config.cache.ttlMs, remainingMs);
};

/**
 * Creates a shortened URL (with optional custom alias, TTL seconds, and click limit)
 * and warms the in-memory LRU cache.
 */
const createShortUrl = async ({ payload, userId = null }) => {
  let shortCode;
  let customAlias = false;

  if (payload.customAlias) {
    if (!isValidAlias(payload.customAlias)) {
      throw ApiError.badRequest(
        'Custom alias must be 3-32 alphanumeric/hyphen/underscore characters and not a reserved keyword'
      );
    }
    const taken = await ShortUrl.exists({ shortCode: payload.customAlias });
    if (taken) {
      throw ApiError.conflict(`Alias "${payload.customAlias}" is already taken`);
    }
    shortCode = payload.customAlias;
    customAlias = true;
  } else {
    shortCode = await allocateUniqueShortCode();
  }

  let expiresAt = payload.expiresAt ? new Date(payload.expiresAt) : null;
  if (!expiresAt && payload.ttlSeconds) {
    expiresAt = new Date(Date.now() + payload.ttlSeconds * 1000);
  }

  const shortUrlDoc = await ShortUrl.create({
    shortCode,
    originalUrl: payload.originalUrl,
    customAlias,
    title: payload.title || '',
    tags: payload.tags || [],
    owner: userId,
    expiresAt,
    maxClicks: payload.maxClicks || null
  });

  const ttlMs = computeCacheTtl(shortUrlDoc.expiresAt);
  if (ttlMs > 0) {
    urlCache.set(shortCode, toCacheEntry(shortUrlDoc), ttlMs);
  }

  return shortUrlDoc;
};

/**
 * Resolves a shortCode using cache-first lookup, falling back to MongoDB on miss.
 * Enforces active status, TTL expiration, and click-cap limits (`410 Gone`).
 */
const resolveAndTrackClick = async ({ shortCode, req }) => {
  let cacheHit = false;
  let linkData = urlCache.get(shortCode);

  if (linkData) {
    cacheHit = true;
  } else {
    const doc = await ShortUrl.findOne({ shortCode });
    if (!doc) {
      throw ApiError.notFound(`Short URL "${shortCode}" not found`);
    }
    linkData = toCacheEntry(doc);
    const ttlMs = computeCacheTtl(doc.expiresAt);
    if (ttlMs > 0 && doc.isActive) {
      urlCache.set(shortCode, linkData, ttlMs);
    }
  }

  if (!linkData.isActive) {
    urlCache.delete(shortCode);
    throw ApiError.gone('This short link has been deactivated');
  }

  if (linkData.expiresAt && new Date(linkData.expiresAt).getTime() <= Date.now()) {
    urlCache.delete(shortCode);
    throw ApiError.gone('This short link has expired');
  }

  if (linkData.maxClicks && linkData.clicksCount >= linkData.maxClicks) {
    urlCache.delete(shortCode);
    throw ApiError.gone('This short link has reached its maximum click limit');
  }

  // Update cached click count optimistically so maxClicks stays accurate under cache hits
  linkData.clicksCount = (linkData.clicksCount || 0) + 1;

  const userAgent = req.headers['user-agent'] || '';
  const referrer = req.headers.referer || req.headers.referrer || '';
  const parsedUa = parseUserAgent(userAgent);
  const referrerDomain = extractReferrerDomain(referrer);
  const ipHash = hashIpAddress(req.ip || req.socket?.remoteAddress || 'unknown');

  await Promise.all([
    ShortUrl.updateOne(
      { _id: linkData._id },
      { $inc: { clicksCount: 1 }, $set: { lastClickedAt: new Date() } }
    ),
    ClickEvent.create({
      shortUrl: linkData._id,
      shortCode,
      ipHash,
      referrer,
      referrerDomain,
      userAgent,
      deviceType: parsedUa.deviceType,
      browser: parsedUa.browser,
      os: parsedUa.os,
      clickedAt: new Date()
    })
  ]);

  return {
    originalUrl: linkData.originalUrl,
    shortCode,
    cacheHit
  };
};

module.exports = {
  createShortUrl,
  resolveAndTrackClick,
  toCacheEntry,
  computeCacheTtl
};
