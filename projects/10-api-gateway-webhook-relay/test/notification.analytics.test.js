const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const Notification = require('../src/models/notification.model');
const RelayDelivery = require('../src/models/relayDelivery.model');
const { channelDispatcher } = require('../src/utils/channelDispatcher');
const { gatewayCircuitBreaker } = require('../src/utils/circuitBreaker');
const { gatewayRateLimiter } = require('../src/utils/rateLimiter');
const { generateToken } = require('../src/utils/token');

describe('Project 10 - Multi-Channel Notification Hub & Gateway Analytics Tests', () => {
  let server;
  let baseUrl;
  let originals = {};

  const devUser = new User({
    _id: '6670a2b8e3f4123456789201',
    name: 'Ops Dev',
    email: 'ops@acme.io',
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
    gatewayCircuitBreaker.clear();
    gatewayRateLimiter.clear();
    originals = {
      UserFindById: User.findById,
      NotifyCreate: Notification.create,
      NotifyAggregate: Notification.aggregate,
      RelayAggregate: RelayDelivery.aggregate,
      PushAdapter: channelDispatcher.adapters.push
    };

    User.findById = async (id) => (id.toString() === devUser._id.toString() ? devUser : null);
  });

  afterEach(() => {
    User.findById = originals.UserFindById;
    Notification.create = originals.NotifyCreate;
    Notification.aggregate = originals.NotifyAggregate;
    RelayDelivery.aggregate = originals.RelayAggregate;
    channelDispatcher.adapters.push = originals.PushAdapter;
  });

  test('POST /api/v1/notifications/send should fall back to sms when primary push channel fails', async () => {
    channelDispatcher.adapters.push = async () => {
      throw new Error('FCM gateway timeout');
    };
    Notification.create = async (doc) => new Notification({ _id: '6670a2b8e3f4123456789205', ...doc });

    const res = await fetch(`${baseUrl}/api/v1/notifications/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${devToken}`
      },
      body: JSON.stringify({
        recipient: '+15550199',
        channel: 'push',
        fallbackChannels: ['sms', 'email'],
        priority: 'critical',
        message: 'Database CPU > 95%'
      })
    });
    const body = await res.json();

    assert.strictEqual(res.status, 201);
    assert.strictEqual(body.data.notification.status, 'fallback_sent');
    assert.strictEqual(body.data.notification.deliveredChannel, 'sms');
    assert.strictEqual(body.data.notification.attempts.length, 2);
    assert.strictEqual(body.data.notification.attempts[0].success, false);
    assert.strictEqual(body.data.notification.attempts[1].success, true);
  });

  test('GET /api/v1/notifications/analytics/overview should return relay, notification, and runtime telemetry', async () => {
    RelayDelivery.aggregate = async () => [
      {
        byStatus: [{ _id: 'delivered', count: 8, avgAttempts: 1.2 }],
        topEventTypes: [{ _id: 'order.paid', count: 5 }]
      }
    ];
    Notification.aggregate = async () => [
      {
        byStatus: [{ _id: 'sent', count: 4 }],
        byDeliveredChannel: [{ _id: 'slack', count: 3 }]
      }
    ];

    const res = await fetch(`${baseUrl}/api/v1/notifications/analytics/overview`, {
      headers: { Authorization: `Bearer ${devToken}` }
    });
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.data.webhookRelay.byStatus[0]._id, 'delivered');
    assert.strictEqual(body.data.notifications.byDeliveredChannel[0]._id, 'slack');
    assert.ok(body.data.runtime.rateLimiter);
    assert.ok(body.data.runtime.relayQueue);
  });
});
