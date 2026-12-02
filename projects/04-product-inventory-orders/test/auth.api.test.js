const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');

describe('Project 04 - Auth & RBAC API Tests', () => {
  let server;
  let baseUrl;
  let origFindOne;
  let origCreate;
  let origFindById;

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
    origFindOne = User.findOne;
    origCreate = User.create;
    origFindById = User.findById;
  });

  afterEach(() => {
    User.findOne = origFindOne;
    User.create = origCreate;
    User.findById = origFindById;
  });

  test('POST /api/v1/auth/register should create customer account and return JWT', async () => {
    User.findOne = () => ({ select: () => ({ lean: async () => null }) });
    User.create = async (payload) =>
      new User({ _id: '6650a2b8e3f4123456789701', ...payload, role: 'customer' });

    const res = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Warehouse Buyer',
        email: 'buyer@example.com',
        password: 'password123'
      })
    });
    const body = await res.json();

    assert.strictEqual(res.status, 201);
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.user.role, 'customer');
    assert.ok(body.data.token);
  });

  test('GET /api/v1/auth/me should reject missing Bearer token (401)', async () => {
    const res = await fetch(`${baseUrl}/api/v1/auth/me`);
    assert.strictEqual(res.status, 401);
  });
});
