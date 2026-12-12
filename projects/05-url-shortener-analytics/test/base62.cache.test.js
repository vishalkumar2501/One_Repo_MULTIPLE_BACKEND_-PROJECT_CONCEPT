const { test, describe } = require('node:test');
const assert = require('node:assert');
const {
  encodeBase62,
  decodeBase62,
  generateShortCode,
  isValidAlias
} = require('../src/utils/base62');
const { InMemoryCache } = require('../src/utils/cache');
const {
  parseUserAgent,
  extractReferrerDomain,
  hashIpAddress
} = require('../src/utils/userAgentParser');

describe('Project 05 - Base62, LRU+TTL Cache & User-Agent Parser Tests', () => {
  describe('Base62 Encoding & Alias Validation', () => {
    test('encodeBase62 and decodeBase62 should round-trip integers cleanly', () => {
      for (const n of [0, 1, 61, 62, 123456, 987654321]) {
        const encoded = encodeBase62(n);
        assert.strictEqual(decodeBase62(encoded), n);
      }
    });

    test('generateShortCode should produce valid Base62 strings of requested length', () => {
      const code = generateShortCode(7);
      assert.strictEqual(code.length, 7);
      assert.ok(/^[0-9a-zA-Z]{7}$/.test(code));
    });

    test('isValidAlias should reject reserved words and short/invalid strings', () => {
      assert.strictEqual(isValidAlias('my-link_1'), true);
      assert.strictEqual(isValidAlias('api'), false);
      assert.strictEqual(isValidAlias('ab'), false);
      assert.strictEqual(isValidAlias('bad alias!'), false);
    });
  });

  describe('InMemoryCache (LRU + TTL)', () => {
    test('should evict least-recently-used key when maxItems is exceeded', () => {
      const cache = new InMemoryCache({ maxItems: 2, defaultTtlMs: 60000 });
      cache.set('a', 1);
      cache.set('b', 2);
      // Access 'a' so 'b' becomes least recently used
      assert.strictEqual(cache.get('a'), 1);

      cache.set('c', 3);
      assert.strictEqual(cache.get('b'), null);
      assert.strictEqual(cache.get('a'), 1);
      assert.strictEqual(cache.get('c'), 3);
      assert.strictEqual(cache.stats().evictions, 1);
    });

    test('should expire entries past TTL', async () => {
      const cache = new InMemoryCache({ maxItems: 10, defaultTtlMs: 25 });
      cache.set('temp', { url: 'https://example.com' });
      assert.deepStrictEqual(cache.get('temp'), { url: 'https://example.com' });

      await new Promise((r) => setTimeout(r, 40));
      assert.strictEqual(cache.get('temp'), null);
    });
  });

  describe('User-Agent & Referrer Utilities', () => {
    test('parseUserAgent should detect mobile, desktop, and bot clients', () => {
      const mobile = parseUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'
      );
      assert.strictEqual(mobile.deviceType, 'mobile');
      assert.strictEqual(mobile.os, 'iOS');
      assert.strictEqual(mobile.browser, 'Safari');

      const bot = parseUserAgent('curl/8.4.0');
      assert.strictEqual(bot.deviceType, 'bot');
    });

    test('extractReferrerDomain and hashIpAddress should normalize metadata safely', () => {
      assert.strictEqual(extractReferrerDomain('https://www.google.com/search?q=node'), 'www.google.com');
      assert.strictEqual(extractReferrerDomain(''), 'direct');
      assert.strictEqual(hashIpAddress('127.0.0.1').length, 16);
      assert.strictEqual(hashIpAddress('127.0.0.1'), hashIpAddress('127.0.0.1'));
    });
  });
});
