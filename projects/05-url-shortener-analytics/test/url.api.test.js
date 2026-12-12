const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const ShortUrl = require('../src/models/shortUrl.model');
const ClickEvent = require('../src/models/clickEvent.model');
const { urlCache } = require('../src/utils/cache');
const { shortenRateLimiter } = require('../src/middleware/rateLimiter');
const { generateToken } = require('../src/utils/token');

describe('Project 05 - URL Shortening, TTL Links, Cache & Redirect API Tests', () => {
  let server;
  let baseUrl;

  const ownerUser = new User({
    _id: '6650a2b8e3f41234567890a1',
    name: 'Owner User',
    email: 'owner@example.com',
    role: 'user',
    isActive: true
  });

  const otherUser = new User({
    _id: '6650a2b8e3f41234567890a2',
    name: 'Other User',
    email: 'other@example.com',
    role: 'user',
    isActive: true
  });

  const ownerToken = generateToken({ id: ownerUser._id.toString(), role: 'user' });
  const otherToken = generateToken({ id: otherUser._id.toString(), role: 'user' });

  let originals = {};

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
    urlCache.clear();
    shortenRateLimiter.reset();

    originals = {
      UserFindById: User.findById,
      ShortUrlExists: ShortUrl.exists,
      ShortUrlCreate: ShortUrl.create,
      ShortUrlFindOne: ShortUrl.findOne,
      ShortUrlUpdateOne: ShortUrl.updateOne,
      ShortUrlDeleteOne: ShortUrl.deleteOne,
      ClickEventCreate: ClickEvent.create
    };

    User.findById = async (id) => {
      if (id === ownerUser._id.toString()) return ownerUser;
      if (id === otherUser._id.toString()) return otherUser;
      return null;
    };
  });

  afterEach(() => {
    User.findById = originals.UserFindById;
    ShortUrl.exists = originals.ShortUrlExists;
    ShortUrl.create = originals.ShortUrlCreate;
    ShortUrl.findOne = originals.ShortUrlFindOne;
    ShortUrl.updateOne = originals.ShortUrlUpdateOne;
    ShortUrl.deleteOne = originals.ShortUrlDeleteOne;
    ClickEvent.create = originals.ClickEventCreate;
  });

  test('POST /api/v1/urls should generate Base62 short link, warm cache, and support custom alias', async () => {
    ShortUrl.exists = async () => null;
    ShortUrl.create = async (payload) =>
      new ShortUrl({ _id: '6650a2b8e3f4123456789101', ...payload });

    const res = await fetch(`${baseUrl}/api/v1/urls`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`
      },
      body: JSON.stringify({
        originalUrl: 'https://nodejs.org/en/docs',
        title: 'Node Docs',
        ttlSeconds: 3600
      })
    });
    const body = await res.json();

    assert.strictEqual(res.status, 201);
    assert.strictEqual(body.data.shortUrl.shortCode.length, 7);
    assert.ok(body.data.shortUrl.expiresAt);
    assert.ok(urlCache.get(body.data.shortUrl.shortCode));
  });

  test('POST /api/v1/urls should reject duplicate customAlias with 409', async () => {
    ShortUrl.exists = async () => ({ _id: 'existing' });

    const res = await fetch(`${baseUrl}/api/v1/urls`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        originalUrl: 'https://expressjs.com/',
        customAlias: 'express-home'
      })
    });

    assert.strictEqual(res.status, 409);
  });

  test('GET /:code should serve cache MISS then cache HIT, redirect 302, and record click telemetry', async () => {
    const doc = new ShortUrl({
      _id: '6650a2b8e3f4123456789102',
      shortCode: 'gh-node',
      originalUrl: 'https://github.com/nodejs/node',
      isActive: true,
      clicksCount: 0
    });

    let dbLookups = 0;
    const recordedClicks = [];
    ShortUrl.findOne = async () => {
      dbLookups += 1;
      return doc;
    };
    ShortUrl.updateOne = async () => ({ modifiedCount: 1 });
    ClickEvent.create = async (payload) => {
      recordedClicks.push(payload);
      return payload;
    };

    // First request -> Cache MISS
    const res1 = await fetch(`${baseUrl}/gh-node`, {
      redirect: 'manual',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0.0.0',
        Referer: 'https://news.ycombinator.com/'
      }
    });
    assert.strictEqual(res1.status, 302);
    assert.strictEqual(res1.headers.get('location'), 'https://github.com/nodejs/node');
    assert.strictEqual(res1.headers.get('x-cache'), 'MISS');
    assert.strictEqual(dbLookups, 1);

    // Second request -> Cache HIT (no DB lookup)
    const res2 = await fetch(`${baseUrl}/gh-node`, { redirect: 'manual' });
    assert.strictEqual(res2.status, 302);
    assert.strictEqual(res2.headers.get('x-cache'), 'HIT');
    assert.strictEqual(dbLookups, 1);
    assert.strictEqual(recordedClicks.length, 2);
    assert.strictEqual(recordedClicks[0].referrerDomain, 'news.ycombinator.com');
    assert.strictEqual(recordedClicks[0].deviceType, 'desktop');
  });

  test('GET /:code should return 410 Gone for expired or click-capped links', async () => {
    ShortUrl.findOne = async () =>
      new ShortUrl({
        _id: '6650a2b8e3f4123456789103',
        shortCode: 'old-link',
        originalUrl: 'https://example.com',
        isActive: true,
        expiresAt: new Date(Date.now() - 5000)
      });

    const expiredRes = await fetch(`${baseUrl}/old-link`, { redirect: 'manual' });
    assert.strictEqual(expiredRes.status, 410);

    urlCache.clear();
    ShortUrl.findOne = async () =>
      new ShortUrl({
        _id: '6650a2b8e3f4123456789104',
        shortCode: 'cap-link',
        originalUrl: 'https://example.com',
        isActive: true,
        maxClicks: 5,
        clicksCount: 5
      });

    const cappedRes = await fetch(`${baseUrl}/cap-link`, { redirect: 'manual' });
    assert.strictEqual(cappedRes.status, 410);
  });

  test('PATCH and DELETE /api/v1/urls/:code should enforce ownership and invalidate cache', async () => {
    const doc = new ShortUrl({
      _id: '6650a2b8e3f4123456789105',
      shortCode: 'my-url',
      originalUrl: 'https://example.com/v1',
      owner: ownerUser._id,
      isActive: true
    });
    doc.save = async () => doc;
    ShortUrl.findOne = async () => doc;
    ShortUrl.deleteOne = async () => ({ deletedCount: 1 });

    urlCache.set('my-url', { shortCode: 'my-url', originalUrl: 'https://example.com/v1' });

    const forbiddenRes = await fetch(`${baseUrl}/api/v1/urls/my-url`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${otherToken}`
      },
      body: JSON.stringify({ title: 'Hijack' })
    });
    assert.strictEqual(forbiddenRes.status, 403);

    const updateRes = await fetch(`${baseUrl}/api/v1/urls/my-url`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`
      },
      body: JSON.stringify({ originalUrl: 'https://example.com/v2' })
    });
    assert.strictEqual(updateRes.status, 200);
    assert.strictEqual(urlCache.get('my-url').originalUrl, 'https://example.com/v2');

    const deleteRes = await fetch(`${baseUrl}/api/v1/urls/my-url`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    assert.strictEqual(deleteRes.status, 200);
    assert.strictEqual(urlCache.get('my-url'), null);
  });
});
