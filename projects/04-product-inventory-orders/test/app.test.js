const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const mongoose = require('mongoose');
const app = require('../src/app');
const db = require('../src/config/db');

describe('Project 04 - Express Application, Health & DB Transaction Tests', () => {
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

  test('GET / should return 200 and welcome payload for Project 04', async () => {
    const res = await fetch(`${baseUrl}/`);
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.project, '04-product-inventory-orders');
  });

  test('GET /api/v1/health should return 200 and service metadata', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`);
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.data.service, '04-product-inventory-orders');
    assert.strictEqual(body.data.status, 'UP');
  });

  test('GET /unknown-route should return structured 404 response', async () => {
    const res = await fetch(`${baseUrl}/api/v1/does-not-exist`);
    const body = await res.json();

    assert.strictEqual(res.status, 404);
    assert.strictEqual(body.success, false);
  });

  test('withTransaction() should commit on success and abort on error', async () => {
    const events = [];
    const origStartSession = mongoose.startSession;
    mongoose.startSession = async () => ({
      startTransaction: () => events.push('start'),
      commitTransaction: async () => events.push('commit'),
      abortTransaction: async () => events.push('abort'),
      endSession: async () => events.push('end')
    });

    const result = await db.withTransaction(async () => 'committed-ok');
    assert.strictEqual(result, 'committed-ok');
    assert.deepStrictEqual(events, ['start', 'commit', 'end']);

    events.length = 0;
    await assert.rejects(
      () =>
        db.withTransaction(async () => {
          throw new Error('simulated failure');
        }),
      /simulated failure/
    );
    assert.deepStrictEqual(events, ['start', 'abort', 'end']);

    mongoose.startSession = origStartSession;
  });
});
