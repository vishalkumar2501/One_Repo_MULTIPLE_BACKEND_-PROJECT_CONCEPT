const crypto = require('crypto');

/**
 * Converts a string into a clean, URL-friendly SEO slug.
 *
 * @param {string} text - Input string (e.g. article title or category name)
 * @returns {string} URL-safe lowercase slug
 */
const slugify = (text) => {
  if (!text || typeof text !== 'string') {
    return '';
  }

  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '') // Remove diacritics
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, '-') // Replace spaces/underscores with hyphens
    .replace(/[^a-z0-9-]/g, '') // Strip remaining non-alphanumeric except hyphens
    .replace(/-+/g, '-') // Collapse consecutive hyphens
    .replace(/^-+|-+$/g, ''); // Trim leading/trailing hyphens
};

/**
 * Generates a collision-resistant unique slug for a Mongoose model.
 * Checks existing documents and appends an incremental or random suffix if needed.
 *
 * @param {import('mongoose').Model} Model - Mongoose model with a `slug` field
 * @param {string} baseText - Text to slugify
 * @param {string|import('mongoose').Types.ObjectId|null} [excludeId=null] - Document ID to exclude (for updates)
 * @returns {Promise<string>} Unique slug string
 */
const generateUniqueSlug = async (Model, baseText, excludeId = null) => {
  let baseSlug = slugify(baseText);
  if (!baseSlug) {
    baseSlug = `item-${crypto.randomBytes(3).toString('hex')}`;
  }

  let candidate = baseSlug;
  let counter = 1;

  // Try incremental suffixes up to 10 attempts, then fall back to random hex
  while (counter <= 10) {
    const query = { slug: candidate };
    if (excludeId) {
      query._id = { $ne: excludeId };
    }

    const exists = await Model.exists(query);
    if (!exists) {
      return candidate;
    }

    counter += 1;
    candidate = `${baseSlug}-${counter}`;
  }

  return `${baseSlug}-${crypto.randomBytes(3).toString('hex')}`;
};

/**
 * Computes estimated reading time in minutes based on word count (~200 WPM).
 *
 * @param {string} content - Article markdown/plain text body
 * @param {number} [wordsPerMinute=200] - Average reading speed
 * @returns {number} Estimated reading time in whole minutes (minimum 1)
 */
const calculateReadingTime = (content, wordsPerMinute = 200) => {
  if (!content || typeof content !== 'string') {
    return 1;
  }

  const words = content.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / wordsPerMinute));
};

/**
 * Escapes special RegExp metacharacters to safely build search patterns.
 *
 * @param {string} value - Raw user input
 * @returns {string} Regex-escaped string
 */
const escapeRegex = (value) => {
  if (!value || typeof value !== 'string') {
    return '';
  }
  return value.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
};

module.exports = {
  slugify,
  generateUniqueSlug,
  calculateReadingTime,
  escapeRegex
};
