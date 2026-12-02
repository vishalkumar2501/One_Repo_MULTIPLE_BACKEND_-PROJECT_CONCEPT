const { test, describe } = require('node:test');
const assert = require('node:assert');
const { createRateLimiter } = require('../src/middleware/rateLimiter');

describe('Project 03 - Sliding-Window Rate Limiter Middleware', () => {
  const createMockRes = () => {
    const headers = {};
    return {
      headers,
      setHeader(key, value) {
        headers[key] = value;
      }
    };
  };

  test('should allow requests within window limit and set rate-limit headers', () => {
    const limiter = createRateLimiter({ windowMs: 60000, maxRequests: 3 });
    const req = { ip: '127.0.0.1' };
    const res = createMockRes();
    let passedErr = null;

    limiter(req, res, (err) => {
      passedErr = err || null;
    });

    assert.strictEqual(passedErr, null);
    assert.strictEqual(res.headers['X-RateLimit-Limit'], '3');
    assert.strictEqual(res.headers['X-RateLimit-Remaining'], '2');
  });

  test('should reject with 429 ApiError once maxRequests is exceeded', () => {
    const limiter = createRateLimiter({ windowMs: 60000, maxRequests: 2 });
    const req = { user: { id: 'user-1' } };

    for (let i = 0; i < 2; i += 1) {
      const res = createMockRes();
      let err = null;
      limiter(req, res, (e) => {
        err = e || null;
      });
      assert.strictEqual(err, null);
    }

    const blockedRes = createMockRes();
    let blockedErr = null;
    limiter(req, blockedRes, (e) => {
      blockedErr = e;
    });

    assert.ok(blockedErr);
    assert.strictEqual(blockedErr.statusCode, 429);
    assert.strictEqual(blockedRes.headers['X-RateLimit-Remaining'], '0');
    assert.ok(blockedRes.headers['Retry-After']);
  });

  test('should track separate keys independently and support reset()', () => {
    const limiter = createRateLimiter({ windowMs: 60000, maxRequests: 1 });
    const reqA = { user: { id: 'user-A' } };
    const reqB = { user: { id: 'user-B' } };

    let errA = null;
    let errB = null;
    limiter(reqA, createMockRes(), (e) => {
      errA = e || null;
    });
    limiter(reqB, createMockRes(), (e) => {
      errB = e || null;
    });

    assert.strictEqual(errA, null);
    assert.strictEqual(errB, null);

    // user-A second request should fail, then succeed after reset()
    let blockedErr = null;
    limiter(reqA, createMockRes(), (e) => {
      blockedErr = e;
    });
    assert.strictEqual(blockedErr.statusCode, 429);

    limiter.reset();
    let errAfterReset = null;
    limiter(reqA, createMockRes(), (e) => {
      errAfterReset = e || null;
    });
    assert.strictEqual(errAfterReset, null);
  });
});
