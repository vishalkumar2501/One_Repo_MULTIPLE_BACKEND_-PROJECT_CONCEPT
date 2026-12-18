const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');

describe('Project 07 - Express Application & Health API Tests', () => {
  let server;
  let baseUrl;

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

  test('GET / should return 200 and welcome payload for Project 07', async () => {
    const res = await fetch(`${baseUrl}/`);
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.project, '07-asset-management');
  });

  test('GET /api/v1/health should return 200 and service metadata', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`);
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.data.service, '07-asset-management');
    assert.strictEqual(body.data.status, 'UP');
  });

  test('GET /unknown-route should return structured 404 response', async () => {
    const res = await fetch(`${baseUrl}/api/v1/does-not-exist`);
    const body = await res.json();

    assert.strictEqual(res.status, 404);
    assert.strictEqual(body.success, false);
  });
});
