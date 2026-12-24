const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');

describe('Project 10 - Express Application & Health API Tests', () => {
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

  test('GET / should return 200 and welcome payload for Project 10', async () => {
    const res = await fetch(`${baseUrl}/`);
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.project, '10-api-gateway-webhook-relay');
  });

  test('GET /api/v1/health should return 200 with rateLimiter and circuitBreakers diagnostics', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`);
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.data.service, '10-api-gateway-webhook-relay');
    assert.strictEqual(body.data.status, 'UP');
    assert.ok(body.data.rateLimiter);
    assert.ok(Array.isArray(body.data.circuitBreakers));
  });

  test('GET /unknown-route should return structured 404 response', async () => {
    const res = await fetch(`${baseUrl}/api/v1/does-not-exist`);
    const body = await res.json();

    assert.strictEqual(res.status, 404);
    assert.strictEqual(body.success, false);
  });
});
