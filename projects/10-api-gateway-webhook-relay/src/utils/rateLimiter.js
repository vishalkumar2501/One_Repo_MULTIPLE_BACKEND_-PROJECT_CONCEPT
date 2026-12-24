const config = require('../config/env');

/**
 * In-memory Token Bucket rate limiter with deterministic clock injection for testing.
 * Supports per-key custom burst capacities and refill rates.
 */
class TokenBucketRateLimiter {
  constructor(options = {}) {
    this.defaultCapacity = options.capacity || config.gateway.rateLimitCapacity;
    this.defaultRefillPerSec = options.refillPerSec || config.gateway.rateLimitRefillPerSec;
    this.nowFn = options.nowFn || (() => Date.now());
    this.buckets = new Map();
  }

  consume(key, options = {}) {
    const capacity = Math.max(1, options.capacity || this.defaultCapacity);
    const refillPerSec = Math.max(0.01, options.refillPerSec || this.defaultRefillPerSec);
    const cost = Math.max(1, options.cost || 1);
    const nowMs = this.nowFn();

    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = {
        tokens: capacity,
        lastRefillMs: nowMs,
        capacity,
        refillPerSec
      };
    } else {
      const elapsedSec = Math.max(0, (nowMs - bucket.lastRefillMs) / 1000);
      bucket.tokens = Math.min(capacity, bucket.tokens + elapsedSec * refillPerSec);
      bucket.lastRefillMs = nowMs;
      bucket.capacity = capacity;
      bucket.refillPerSec = refillPerSec;
    }

    const allowed = bucket.tokens >= cost;
    if (allowed) {
      bucket.tokens -= cost;
    }
    this.buckets.set(key, bucket);

    const remaining = Math.floor(bucket.tokens);
    const deficit = Math.max(0, cost - bucket.tokens);
    const retryAfterSeconds = allowed ? 0 : Math.ceil(deficit / refillPerSec);
    const resetSeconds = Math.ceil((capacity - bucket.tokens) / refillPerSec);

    return {
      allowed,
      limit: capacity,
      remaining,
      retryAfterSeconds,
      resetAtEpochSec: Math.ceil(nowMs / 1000) + resetSeconds
    };
  }

  stats() {
    return {
      activeBuckets: this.buckets.size,
      defaultCapacity: this.defaultCapacity,
      defaultRefillPerSec: this.defaultRefillPerSec
    };
  }

  clear() {
    this.buckets.clear();
  }
}

const gatewayRateLimiter = new TokenBucketRateLimiter();

module.exports = {
  TokenBucketRateLimiter,
  gatewayRateLimiter
};
