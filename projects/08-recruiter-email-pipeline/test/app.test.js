const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');

describe('Project 08 - Express Application & Health API Tests', () => {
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

  test('GET / should return 200 and welcome payload for Project 08', async () => {
    const res = await fetch(`${baseUrl}/`);
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.project, '08-recruiter-email-pipeline');
  });

  test('GET /api/v1/health should return 200 with database and queue diagnostics', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`);
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.data.service, '08-recruiter-email-pipeline');
    assert.strictEqual(body.data.status, 'UP');
    assert.ok(body.data.queue);
  });

  test('GET /unknown-route should return structured 404 response', async () => {
    const res = await fetch(`${baseUrl}/api/v1/does-not-exist`);
    const body = await res.json();

    assert.strictEqual(res.status, 404);
    assert.strictEqual(body.success, false);
  });
});
