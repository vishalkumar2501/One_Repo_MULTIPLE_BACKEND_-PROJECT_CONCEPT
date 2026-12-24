const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const WebhookEndpoint = require('../src/models/webhookEndpoint.model');
const RelayDelivery = require('../src/models/relayDelivery.model');
const { webhookRelayQueue } = require('../src/utils/relayQueue');
const { gatewayCircuitBreaker } = require('../src/utils/circuitBreaker');
const { gatewayRateLimiter } = require('../src/utils/rateLimiter');
const { generateToken } = require('../src/utils/token');

describe('Project 10 - Webhook Fan-Out Relay, Exponential Retries, Circuit Breaker & DLQ Tests', () => {
  let server;
  let baseUrl;
  let originals = {};

  const devUser = new User({
    _id: '6670a2b8e3f4123456789101',
    name: 'Relay Dev',
    email: 'relay@acme.io',
    role: 'developer',
    isActive: true
  });

  const devToken = generateToken({ id: devUser._id.toString(), role: 'developer' });

  before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  beforeEach(() => {
    webhookRelayQueue.clear();
    gatewayCircuitBreaker.clear();
    gatewayRateLimiter.clear();
    originals = {
      UserFindById: User.findById,
      EndpointFind: WebhookEndpoint.find,
      DeliveryCreate: RelayDelivery.create,
      DeliveryUpdate: RelayDelivery.findByIdAndUpdate,
      TransportDeliver: webhookRelayQueue.transport.deliver
    };

    User.findById = async (id) => (id.toString() === devUser._id.toString() ? devUser : null);
    RelayDelivery.findByIdAndUpdate = async () => null;
  });

  afterEach(() => {
    User.findById = originals.UserFindById;
    WebhookEndpoint.find = originals.EndpointFind;
    RelayDelivery.create = originals.DeliveryCreate;
    RelayDelivery.findByIdAndUpdate = originals.DeliveryUpdate;
    webhookRelayQueue.transport.deliver = originals.TransportDeliver;
  });

  test('WebhookEndpoint.matchesEventTopic() should match exact, wildcard prefix, and catch-all topics', () => {
    const ep = new WebhookEndpoint({
      name: 'Order Hook',
      url: 'https://hooks.acme.io/orders',
      ownerId: devUser._id,
      subscribedEvents: ['order.*', 'invoice.paid'],
      isActive: true
    });

    assert.strictEqual(ep.matchesEventTopic('order.created'), true);
    assert.strictEqual(ep.matchesEventTopic('invoice.paid'), true);
    assert.strictEqual(ep.matchesEventTopic('user.deleted'), false);
  });

  test('POST /api/v1/relay/events should retry failing endpoints into DLQ and replay via /dlq/retry', async () => {
    const failingEndpoint = new WebhookEndpoint({
      _id: '6670a2b8e3f4123456789102',
      name: 'Flaky Hook',
      url: 'https://flaky.acme.io/webhook',
      ownerId: devUser._id,
      subscribedEvents: ['payment.*'],
      maxRetries: 1,
      isActive: true
    });

    const healthyEndpoint = new WebhookEndpoint({
      _id: '6670a2b8e3f4123456789103',
      name: 'Healthy Hook',
      url: 'https://healthy.acme.io/webhook',
      ownerId: devUser._id,
      subscribedEvents: ['*'],
      maxRetries: 1,
      isActive: true
    });

    WebhookEndpoint.find = async () => [failingEndpoint, healthyEndpoint];
    RelayDelivery.create = async (doc) => new RelayDelivery({ _id: `6670a2b8e3f41234567891${Math.floor(10 + Math.random() * 89)}`, ...doc });

    let failMode = true;
    webhookRelayQueue.baseDelayMs = 5;
    webhookRelayQueue.transport.deliver = async ({ url }) => {
      if (url.includes('flaky') && failMode) {
        return { statusCode: 503, latencyMs: 4 };
      }
      return { statusCode: 200, latencyMs: 5 };
    };

    const relayRes = await fetch(`${baseUrl}/api/v1/relay/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${devToken}`
      },
      body: JSON.stringify({
        eventType: 'payment.succeeded',
        data: { amountCents: 4900 }
      })
    });
    const relayBody = await relayRes.json();

    assert.strictEqual(relayRes.status, 200);
    assert.strictEqual(relayBody.data.matchedEndpoints, 2);
    assert.strictEqual(webhookRelayQueue.stats().dlqSize, 1);

    // Recover flaky endpoint and replay DLQ
    failMode = false;
    const replayRes = await fetch(`${baseUrl}/api/v1/relay/dlq/retry`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${devToken}` }
    });
    const replayBody = await replayRes.json();

    assert.strictEqual(replayRes.status, 200);
    assert.strictEqual(replayBody.data.replayedCount, 1);
    assert.strictEqual(replayBody.data.results[0].status, 'delivered');
    assert.strictEqual(replayBody.data.queueStats.dlqSize, 0);
  });
});
