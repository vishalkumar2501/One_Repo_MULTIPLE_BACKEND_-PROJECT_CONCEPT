const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const ShortUrl = require('../src/models/shortUrl.model');
const ClickEvent = require('../src/models/clickEvent.model');
const { urlCache } = require('../src/utils/cache');
const { generateToken } = require('../src/utils/token');

describe('Project 05 - Click Stream Analytics & Cache Diagnostics Tests', () => {
  let server;
  let baseUrl;

  const ownerUser = new User({
    _id: '6650a2b8e3f41234567890b1',
    name: 'Link Owner',
    email: 'owner@example.com',
    role: 'user',
    isActive: true
  });

  const otherUser = new User({
    _id: '6650a2b8e3f41234567890b2',
    name: 'Other User',
    email: 'other@example.com',
    role: 'user',
    isActive: true
  });

  const adminUser = new User({
    _id: '6650a2b8e3f41234567890b3',
    name: 'Admin User',
    email: 'admin@example.com',
    role: 'admin',
    isActive: true
  });

  const ownerToken = generateToken({ id: ownerUser._id.toString(), role: 'user' });
  const otherToken = generateToken({ id: otherUser._id.toString(), role: 'user' });
  const adminToken = generateToken({ id: adminUser._id.toString(), role: 'admin' });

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
    originals = {
      UserFindById: User.findById,
      ShortUrlFindOne: ShortUrl.findOne,
      ShortUrlAggregate: ShortUrl.aggregate,
      ClickEventAggregate: ClickEvent.aggregate
    };

    User.findById = async (id) => {
      if (id === ownerUser._id.toString()) return ownerUser;
      if (id === otherUser._id.toString()) return otherUser;
      if (id === adminUser._id.toString()) return adminUser;
      return null;
    };
  });

  afterEach(() => {
    User.findById = originals.UserFindById;
    ShortUrl.findOne = originals.ShortUrlFindOne;
    ShortUrl.aggregate = originals.ShortUrlAggregate;
    ClickEvent.aggregate = originals.ClickEventAggregate;
  });

  test('GET /api/v1/analytics/urls/:code should enforce ownership and return faceted metrics', async () => {
    const link = new ShortUrl({
      _id: '6650a2b8e3f4123456789201',
      shortCode: 'promo26',
      originalUrl: 'https://example.com/promo',
      owner: ownerUser._id,
      clicksCount: 42
    });
    ShortUrl.findOne = async () => link;
    ClickEvent.aggregate = async () => [
      {
        totals: [{ clicksInWindow: 40, uniqueVisitors: 28 }],
        dailyTrend: [{ _id: '2026-12-12', clicks: 40 }],
        topReferrers: [{ _id: 'twitter.com', clicks: 25 }],
        byDevice: [{ _id: 'mobile', clicks: 30 }],
        byBrowser: [{ _id: 'Chrome', clicks: 32 }]
      }
    ];

    const forbiddenRes = await fetch(`${baseUrl}/api/v1/analytics/urls/promo26`, {
      headers: { Authorization: `Bearer ${otherToken}` }
    });
    assert.strictEqual(forbiddenRes.status, 403);

    const res = await fetch(`${baseUrl}/api/v1/analytics/urls/promo26?days=7`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.data.lifetimeClicks, 42);
    assert.strictEqual(body.data.uniqueVisitors, 28);
    assert.strictEqual(body.data.topReferrers[0]._id, 'twitter.com');
    assert.strictEqual(body.data.byDevice[0]._id, 'mobile');
  });

  test('GET /api/v1/analytics/overview should return summary, topLinks, and cache stats', async () => {
    ShortUrl.aggregate = async () => [
      {
        summary: [{ totalLinks: 3, activeLinks: 2, totalClicks: 150 }],
        topLinks: [{ shortCode: 'promo26', clicksCount: 100 }]
      }
    ];

    const res = await fetch(`${baseUrl}/api/v1/analytics/overview`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.data.summary.totalLinks, 3);
    assert.strictEqual(body.data.summary.totalClicks, 150);
    assert.ok(body.data.cache);
  });

  test('GET /api/v1/analytics/cache should require admin role', async () => {
    const userRes = await fetch(`${baseUrl}/api/v1/analytics/cache`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    assert.strictEqual(userRes.status, 403);

    const adminRes = await fetch(`${baseUrl}/api/v1/analytics/cache`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    const body = await adminRes.json();
    assert.strictEqual(adminRes.status, 200);
    assert.strictEqual(typeof body.data.cache.hitRate, 'number');
  });
});
