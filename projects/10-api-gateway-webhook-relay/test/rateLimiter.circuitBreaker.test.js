const { test, describe } = require('node:test');
const assert = require('node:assert');
const { TokenBucketRateLimiter } = require('../src/utils/rateLimiter');
const { CircuitBreakerRegistry, CB_STATES } = require('../src/utils/circuitBreaker');
const { signRelayPayload, verifyRelaySignature } = require('../src/utils/webhookSigner');

describe('Project 10 - Token Bucket, Circuit Breaker & HMAC Relay Signer Unit Tests', () => {
  test('TokenBucketRateLimiter should enforce burst limit and refill tokens over time', () => {
    let nowMs = 1798100000000;
    const limiter = new TokenBucketRateLimiter({
      capacity: 2,
      refillPerSec: 1,
      nowFn: () => nowMs
    });

    const r1 = limiter.consume('key:1');
    const r2 = limiter.consume('key:1');
    const r3 = limiter.consume('key:1');

    assert.strictEqual(r1.allowed, true);
    assert.strictEqual(r1.remaining, 1);
    assert.strictEqual(r2.allowed, true);
    assert.strictEqual(r2.remaining, 0);
    assert.strictEqual(r3.allowed, false);
    assert.ok(r3.retryAfterSeconds >= 1);

    nowMs += 2000; // +2 seconds -> refilled to capacity 2
    const r4 = limiter.consume('key:1');
    assert.strictEqual(r4.allowed, true);
    assert.strictEqual(r4.remaining, 1);
  });

  test('CircuitBreakerRegistry should transition CLOSED -> OPEN -> HALF_OPEN -> CLOSED', () => {
    let nowMs = 1798100000000;
    const registry = new CircuitBreakerRegistry({
      failureThreshold: 2,
      resetTimeoutMs: 5000,
      nowFn: () => nowMs
    });

    assert.strictEqual(registry.canExecute('webhook:ep1').allowed, true);

    registry.recordFailure('webhook:ep1', '502 Bad Gateway');
    assert.strictEqual(registry.getState('webhook:ep1').state, CB_STATES.CLOSED);

    registry.recordFailure('webhook:ep1', '504 Gateway Timeout');
    const openGate = registry.canExecute('webhook:ep1');
    assert.strictEqual(openGate.allowed, false);
    assert.strictEqual(openGate.state, CB_STATES.OPEN);

    nowMs += 5500;
    const halfOpenGate = registry.canExecute('webhook:ep1');
    assert.strictEqual(halfOpenGate.allowed, true);
    assert.strictEqual(halfOpenGate.state, CB_STATES.HALF_OPEN);

    registry.recordSuccess('webhook:ep1');
    assert.strictEqual(registry.getState('webhook:ep1').state, CB_STATES.CLOSED);
  });

  test('signRelayPayload & verifyRelaySignature should authenticate valid payloads and reject tampering', () => {
    const payload = { eventId: 'evt_1', eventType: 'order.paid' };
    const signed = signRelayPayload(payload, 'whsec_test_123', 1798100000);

    const valid = verifyRelaySignature(payload, signed.header, 'whsec_test_123', 300, 1798100050);
    assert.strictEqual(valid.valid, true);

    const tampered = verifyRelaySignature(
      { eventId: 'evt_1', eventType: 'order.refunded' },
      signed.header,
      'whsec_test_123',
      300,
      1798100050
    );
    assert.strictEqual(tampered.valid, false);
  });
});
