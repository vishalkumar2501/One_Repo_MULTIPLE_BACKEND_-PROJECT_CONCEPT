const config = require('../config/env');

/**
 * O(1) In-Memory LRU + TTL Cache built on JavaScript's insertion-ordered Map.
 * Automatically evicts least-recently-used entries when `maxItems` is reached
 * and purges expired entries lazily on read.
 */
class InMemoryCache {
  /**
   * @param {Object} [options={}]
   * @param {number} [options.maxItems] - Maximum cached entries before LRU eviction
   * @param {number} [options.defaultTtlMs] - Default time-to-live in milliseconds
   */
  constructor(options = {}) {
    this.maxItems = options.maxItems || config.cache.maxItems;
    this.defaultTtlMs = options.defaultTtlMs || config.cache.ttlMs;
    this.store = new Map();
    this.hits = 0;
    this.misses = 0;
    this.evictions = 0;
  }

  /**
   * Retrieves a cached value and refreshes its LRU recency position.
   * Returns `null` on cache miss or TTL expiration.
   *
   * @param {string} key
   * @returns {any|null}
   */
  get(key) {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return null;
    }

    if (entry.expiresAt !== null && Date.now() >= entry.expiresAt) {
      this.store.delete(key);
      this.misses += 1;
      return null;
    }

    // Refresh recency by re-inserting at the tail of Map
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits += 1;
    return entry.value;
  }

  /**
   * Inserts or updates a cache entry with an optional custom TTL.
   *
   * @param {string} key
   * @param {any} value
   * @param {number|null} [ttlMs] - Custom TTL in ms (pass `null` for no expiry, defaults to `defaultTtlMs`)
   */
  set(key, value, ttlMs = this.defaultTtlMs) {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxItems) {
      // Evict oldest (least recently used) entry at Map head
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
        this.evictions += 1;
      }
    }

    const expiresAt = ttlMs === null ? null : Date.now() + Math.max(0, ttlMs);
    this.store.set(key, { value, expiresAt });
  }

  /**
   * Deletes an entry from cache (e.g. on link update/deactivation/delete).
   *
   * @param {string} key
   * @returns {boolean}
   */
  delete(key) {
    return this.store.delete(key);
  }

  /**
   * Clears all cached entries and resets telemetry counters.
   */
  clear() {
    this.store.clear();
    this.hits = 0;
    this.misses = 0;
    this.evictions = 0;
  }

  /**
   * Returns live cache diagnostic telemetry.
   */
  stats() {
    const totalLookups = this.hits + this.misses;
    return {
      size: this.store.size,
      maxItems: this.maxItems,
      defaultTtlMs: this.defaultTtlMs,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      hitRate: totalLookups > 0 ? Math.round((this.hits / totalLookups) * 10000) / 100 : 0
    };
  }
}

// Shared singleton URL resolution cache
const urlCache = new InMemoryCache();

module.exports = {
  InMemoryCache,
  urlCache
};
