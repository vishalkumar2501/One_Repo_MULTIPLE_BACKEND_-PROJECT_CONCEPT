const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const ApiKey = require('../src/models/apiKey.model');
const WebhookEndpoint = require('../src/models/webhookEndpoint.model');
const { gatewayRateLimiter } = require('../src/utils/rateLimiter');
const { generateToken } = require('../src/utils/token');

describe('Project 10 - Auth, API Key Scopes & Gateway 429 Rate Limiting Tests', () => {
  let server;
  let baseUrl;
  let originals = {};

  const devUser = new User({
    _id: '6670a2b8e3f4123456789001',
    name: 'Dev User',
    email: 'dev@relay.io',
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
    gatewayRateLimiter.clear();
    originals = {
      UserFindOne: User.findOne,
      UserCreate: User.create,
      UserFindById: User.findById,
      ApiKeyCreate: ApiKey.create,
      ApiKeyFindOne: ApiKey.findOne,
      ApiKeyUpdate: ApiKey.findByIdAndUpdate,
      EndpointFind: WebhookEndpoint.find
    };

    User.findById = async (id) => (id.toString() === devUser._id.toString() ? devUser : null);
    ApiKey.findByIdAndUpdate = async () => null;
    WebhookEndpoint.find = async () => [];
  });

  afterEach(() => {
    User.findOne = originals.UserFindOne;
    User.create = originals.UserCreate;
    User.findById = originals.UserFindById;
    ApiKey.create = originals.ApiKeyCreate;
    ApiKey.findOne = originals.ApiKeyFindOne;
    ApiKey.findByIdAndUpdate = originals.ApiKeyUpdate;
    WebhookEndpoint.find = originals.EndpointFind;
  });

  test('POST /api/v1/auth/register & POST /api/v1/api-keys should issue JWT and raw gateway key', async () => {
    User.findOne = async () => null;
    User.create = async (doc) => new User({ _id: devUser._id, ...doc, isActive: true });

    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Dev User', email: 'dev@relay.io', password: 'password123' })
    });
    const regBody = await regRes.json();
    assert.strictEqual(regRes.status, 201);
    assert.ok(regBody.data.token);

    ApiKey.create = async (doc) => new ApiKey({ _id: '6670a2b8e3f4123456789010', ...doc });

    const keyRes = await fetch(`${baseUrl}/api/v1/api-keys`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${devToken}`
      },
      body: JSON.stringify({
        name: 'CI Relay Key',
        scopes: ['relay:publish'],
        rateLimit: { capacity: 2, refillPerSec: 0.1 }
      })
    });
    const keyBody = await keyRes.json();

    assert.strictEqual(keyRes.status, 201);
    assert.ok(keyBody.data.rawKey.startsWith('gw_live_'));
    assert.strictEqual(keyBody.data.apiKey.keyHash, undefined);
  });

  test('POST /api/v1/relay/events should enforce X-Api-Key scopes (403) and rate limits (429)', async () => {
    const { rawKey, keyPrefix, keyHash } = ApiKey.generateKeyPair();
    const scopedKey = new ApiKey({
      _id: '6670a2b8e3f4123456789011',
      name: 'Burst Key',
      ownerId: devUser._id,
      keyPrefix,
      keyHash,
      scopes: ['relay:publish'],
      rateLimit: { capacity: 1, refillPerSec: 0.05 },
      isActive: true
    });

    ApiKey.findOne = async ({ keyHash: h }) => (h === keyHash ? scopedKey : null);

    // 1st relay request succeeds and emits rate-limit headers
    const firstRes = await fetch(`${baseUrl}/api/v1/relay/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Api-Key': rawKey
      },
      body: JSON.stringify({ eventType: 'user.created', data: { id: 'u1' } })
    });
    assert.strictEqual(firstRes.status, 200);
    assert.strictEqual(firstRes.headers.get('x-ratelimit-limit'), '1');
    assert.strictEqual(firstRes.headers.get('x-ratelimit-remaining'), '0');

    // 2nd immediate request hits 429 Too Many Requests
    const limitedRes = await fetch(`${baseUrl}/api/v1/relay/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Api-Key': rawKey
      },
      body: JSON.stringify({ eventType: 'user.created', data: { id: 'u2' } })
    });
    assert.strictEqual(limitedRes.status, 429);
    assert.ok(limitedRes.headers.get('retry-after'));

    // Missing scope on /api/v1/notifications/send -> 403 Forbidden
    const forbiddenRes = await fetch(`${baseUrl}/api/v1/notifications/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Api-Key': rawKey
      },
      body: JSON.stringify({ recipient: 'ops@acme.io', channel: 'email', message: 'Alert' })
    });
    assert.strictEqual(forbiddenRes.status, 403);
  });
});
