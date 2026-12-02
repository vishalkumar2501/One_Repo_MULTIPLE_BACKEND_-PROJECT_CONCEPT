const { test, describe } = require('node:test');
const assert = require('node:assert');
const {
  slugify,
  generateUniqueSlug,
  calculateReadingTime,
  escapeRegex
} = require('../src/utils/slugify');

describe('Project 03 - Slugify, Reading Time & Regex Utilities', () => {
  describe('slugify()', () => {
    test('should convert title to lowercase hyphenated SEO slug', () => {
      assert.strictEqual(
        slugify('Building Scalable Node.js APIs in 2026!'),
        'building-scalable-nodejs-apis-in-2026'
      );
    });

    test('should strip diacritics and collapse consecutive spaces/hyphens', () => {
      assert.strictEqual(slugify('  Café  --  Résumé___Guide  '), 'cafe-resume-guide');
    });

    test('should return empty string for null or non-string input', () => {
      assert.strictEqual(slugify(null), '');
      assert.strictEqual(slugify(undefined), '');
      assert.strictEqual(slugify(123), '');
    });
  });

  describe('generateUniqueSlug()', () => {
    test('should return base slug when no collision exists', async () => {
      const FakeModel = { exists: async () => null };
      const result = await generateUniqueSlug(FakeModel, 'Clean Architecture Guide');
      assert.strictEqual(result, 'clean-architecture-guide');
    });

    test('should append incremental suffix when collisions exist', async () => {
      const taken = new Set(['clean-architecture', 'clean-architecture-2']);
      const FakeModel = {
        exists: async ({ slug }) => (taken.has(slug) ? { _id: '1' } : null)
      };

      const result = await generateUniqueSlug(FakeModel, 'Clean Architecture');
      assert.strictEqual(result, 'clean-architecture-3');
    });

    test('should pass excludeId in query when provided', async () => {
      let capturedQuery = null;
      const FakeModel = {
        exists: async (query) => {
          capturedQuery = query;
          return null;
        }
      };

      await generateUniqueSlug(FakeModel, 'My Post', '6650a2b8e3f41234567890aa');
      assert.deepStrictEqual(capturedQuery._id, { $ne: '6650a2b8e3f41234567890aa' });
    });
  });

  describe('calculateReadingTime()', () => {
    test('should return at least 1 minute for short content', () => {
      assert.strictEqual(calculateReadingTime('Hello world'), 1);
      assert.strictEqual(calculateReadingTime(''), 1);
    });

    test('should calculate proportional minutes at 200 WPM', () => {
      const words = Array(450).fill('word').join(' ');
      assert.strictEqual(calculateReadingTime(words), 3);
    });
  });

  describe('escapeRegex()', () => {
    test('should escape special regex characters safely', () => {
      assert.strictEqual(escapeRegex('node.js (v20)+?'), 'node\\.js\\ \\(v20\\)\\+\\?');
    });
  });
});
