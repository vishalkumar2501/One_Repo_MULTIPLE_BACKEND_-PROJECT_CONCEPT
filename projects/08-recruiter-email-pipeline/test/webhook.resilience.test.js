const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const Candidate = require('../src/models/candidate.model');
const EmailDeliveryLog = require('../src/models/emailDeliveryLog.model');
const { emailJobQueue } = require('../src/utils/jobQueue');
const { mailTransport } = require('../src/services/pipeline.service');
const { signWebhookPayload } = require('../src/utils/webhookSignature');
const { generateToken } = require('../src/utils/token');

describe('Project 08 - Webhook Listener, DLQ Recovery & Funnel Analytics Tests', () => {
  let server;
  let baseUrl;

  const recruiterUser = new User({
    _id: '6650a2b8e3f41234567890b1',
    name: 'Sarah Recruiter',
    email: 'sarah@talentflow.com',
    role: 'recruiter',
    isActive: true
  });

  const managerUser = new User({
    _id: '6650a2b8e3f41234567890b2',
    name: 'Hiring Manager',
    email: 'hm@talentflow.com',
    role: 'hiring_manager',
    isActive: true
  });

  const recruiterToken = generateToken({ id: recruiterUser._id.toString(), role: 'recruiter' });
  const managerToken = generateToken({ id: managerUser._id.toString(), role: 'hiring_manager' });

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
    emailJobQueue.clear();
    originals = {
      UserFindById: User.findById,
      DeliveryFindOne: EmailDeliveryLog.findOne,
      DeliveryUpdate: EmailDeliveryLog.findByIdAndUpdate,
      DeliveryAggregate: EmailDeliveryLog.aggregate,
      CandidateAggregate: Candidate.aggregate,
      CandidateUpdate: Candidate.findByIdAndUpdate,
      TransportDispatch: mailTransport.dispatch
    };

    User.findById = async (id) => {
      if (id === recruiterUser._id.toString()) return recruiterUser;
      if (id === managerUser._id.toString()) return managerUser;
      return null;
    };
    EmailDeliveryLog.findByIdAndUpdate = async () => null;
    Candidate.findByIdAndUpdate = async () => null;
  });

  afterEach(() => {
    User.findById = originals.UserFindById;
    EmailDeliveryLog.findOne = originals.DeliveryFindOne;
    EmailDeliveryLog.findByIdAndUpdate = originals.DeliveryUpdate;
    EmailDeliveryLog.aggregate = originals.DeliveryAggregate;
    Candidate.aggregate = originals.CandidateAggregate;
    Candidate.findByIdAndUpdate = originals.CandidateUpdate;
    mailTransport.dispatch = originals.TransportDispatch;
  });

  test('POST /api/v1/webhooks/email-events should reject invalid signature (401) and update delivery log', async () => {
    const logDoc = new EmailDeliveryLog({
      _id: '6650a2b8e3f4123456789701',
      messageId: 'msg_abc123',
      candidate: '6650a2b8e3f4123456789601',
      templateCode: 'STAGE_OFFER',
      recipientEmail: 'alex@example.com',
      subject: 'Offer Letter',
      renderedBody: 'Congrats!',
      status: 'sent',
      events: [{ eventType: 'sent', details: 'Sent' }]
    });
    logDoc.save = async () => logDoc;
    EmailDeliveryLog.findOne = async () => logDoc;

    const payload = {
      messageId: 'msg_abc123',
      eventType: 'delivered',
      details: '250 OK'
    };

    const unauthRes = await fetch(`${baseUrl}/api/v1/webhooks/email-events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Signature': 'bad-signature'
      },
      body: JSON.stringify(payload)
    });
    assert.strictEqual(unauthRes.status, 401);

    const validSig = signWebhookPayload(payload);
    const okRes = await fetch(`${baseUrl}/api/v1/webhooks/email-events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Signature': validSig
      },
      body: JSON.stringify(payload)
    });
    const body = await okRes.json();

    assert.strictEqual(okRes.status, 200);
    assert.strictEqual(body.data.status, 'delivered');
    assert.ok(logDoc.deliveredAt);
    assert.strictEqual(logDoc.events.length, 2);
  });

  test('POST /api/v1/webhooks/queue/retry-dlq should reprocess failed dead-letter jobs', async () => {
    let failMode = true;
    mailTransport.dispatch = async () => {
      if (failMode) throw new Error('SMTP 503 Unavailable');
      return { ok: true };
    };

    emailJobQueue.enqueue(
      'dispatch_templated_email',
      {
        deliveryLogId: '6650a2b8e3f4123456789702',
        messageId: 'msg_dlq1',
        to: 'candidate@example.com',
        subject: 'Update',
        body: 'Hello'
      },
      { autoProcess: false, maxRetries: 1 }
    );
    await emailJobQueue.processAll();
    assert.strictEqual(emailJobQueue.stats().deadLetter, 1);

    // Recruiter cannot retry DLQ (requires hiring_manager)
    const forbiddenRes = await fetch(`${baseUrl}/api/v1/webhooks/queue/retry-dlq`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${recruiterToken}` }
    });
    assert.strictEqual(forbiddenRes.status, 403);

    failMode = false;
    const retryRes = await fetch(`${baseUrl}/api/v1/webhooks/queue/retry-dlq`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${managerToken}` }
    });
    const retryBody = await retryRes.json();

    assert.strictEqual(retryRes.status, 200);
    assert.strictEqual(retryBody.data.requeuedCount, 1);
    assert.strictEqual(retryBody.data.stats.deadLetter, 0);
    assert.strictEqual(retryBody.data.stats.completed, 1);
  });

  test('GET /api/v1/candidates/analytics/funnel should return stage and email delivery breakdown', async () => {
    Candidate.aggregate = async () => [
      { _id: 'applied', count: 12 },
      { _id: 'interview', count: 5 }
    ];
    EmailDeliveryLog.aggregate = async () => [
      { _id: 'delivered', count: 15 },
      { _id: 'bounced', count: 1 }
    ];

    const res = await fetch(`${baseUrl}/api/v1/candidates/analytics/funnel`, {
      headers: { Authorization: `Bearer ${recruiterToken}` }
    });
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.data.stageBreakdown.length, 2);
    assert.strictEqual(body.data.emailDeliveryBreakdown[0]._id, 'delivered');
  });
});
