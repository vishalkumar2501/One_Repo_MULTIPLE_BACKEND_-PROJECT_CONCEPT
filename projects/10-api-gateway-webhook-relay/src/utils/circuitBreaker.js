const config = require('../config/env');

const CB_STATES = Object.freeze({
  CLOSED: 'CLOSED',
  OPEN: 'OPEN',
  HALF_OPEN: 'HALF_OPEN'
});

/**
 * Per-target 3-state Circuit Breaker (CLOSED -> OPEN -> HALF_OPEN -> CLOSED)
 * preventing cascading failures against degraded webhook endpoints or notification providers.
 */
class CircuitBreakerRegistry {
  constructor(options = {}) {
    this.failureThreshold = options.failureThreshold || config.circuitBreaker.failureThreshold;
    this.resetTimeoutMs = options.resetTimeoutMs || config.circuitBreaker.resetTimeoutMs;
    this.nowFn = options.nowFn || (() => Date.now());
    this.circuits = new Map();
  }

  _getOrInit(targetKey) {
    if (!this.circuits.has(targetKey)) {
      this.circuits.set(targetKey, {
        targetKey,
        state: CB_STATES.CLOSED,
        failureCount: 0,
        successCount: 0,
        openedAtMs: null,
        lastFailureMessage: null,
        lastChangedAt: new Date(this.nowFn()).toISOString()
      });
    }
    return this.circuits.get(targetKey);
  }

  canExecute(targetKey) {
    const circuit = this._getOrInit(targetKey);
    const nowMs = this.nowFn();

    if (circuit.state === CB_STATES.OPEN) {
      if (nowMs - circuit.openedAtMs >= this.resetTimeoutMs) {
        circuit.state = CB_STATES.HALF_OPEN;
        circuit.lastChangedAt = new Date(nowMs).toISOString();
        return { allowed: true, state: circuit.state };
      }
      return {
        allowed: false,
        state: circuit.state,
        retryInMs: Math.max(0, this.resetTimeoutMs - (nowMs - circuit.openedAtMs))
      };
    }

    return { allowed: true, state: circuit.state };
  }

  recordSuccess(targetKey) {
    const circuit = this._getOrInit(targetKey);
    const nowMs = this.nowFn();
    circuit.state = CB_STATES.CLOSED;
    circuit.failureCount = 0;
    circuit.successCount += 1;
    circuit.openedAtMs = null;
    circuit.lastFailureMessage = null;
    circuit.lastChangedAt = new Date(nowMs).toISOString();
    return { ...circuit };
  }

  recordFailure(targetKey, reason = 'Downstream failure') {
    const circuit = this._getOrInit(targetKey);
    const nowMs = this.nowFn();
    circuit.failureCount += 1;
    circuit.lastFailureMessage = reason;

    if (circuit.state === CB_STATES.HALF_OPEN || circuit.failureCount >= this.failureThreshold) {
      circuit.state = CB_STATES.OPEN;
      circuit.openedAtMs = nowMs;
    }
    circuit.lastChangedAt = new Date(nowMs).toISOString();
    return { ...circuit };
  }

  reset(targetKey) {
    const circuit = this._getOrInit(targetKey);
    const nowMs = this.nowFn();
    circuit.state = CB_STATES.CLOSED;
    circuit.failureCount = 0;
    circuit.openedAtMs = null;
    circuit.lastFailureMessage = null;
    circuit.lastChangedAt = new Date(nowMs).toISOString();
    return { ...circuit };
  }

  getState(targetKey) {
    const gate = this.canExecute(targetKey);
    const circuit = this._getOrInit(targetKey);
    return { ...circuit, currentlyAllowingTraffic: gate.allowed };
  }

  snapshotAll() {
    const items = [];
    for (const key of this.circuits.keys()) {
      items.push(this.getState(key));
    }
    return items;
  }

  clear() {
    this.circuits.clear();
  }
}

const gatewayCircuitBreaker = new CircuitBreakerRegistry();

module.exports = {
  CB_STATES,
  CircuitBreakerRegistry,
  gatewayCircuitBreaker
};
