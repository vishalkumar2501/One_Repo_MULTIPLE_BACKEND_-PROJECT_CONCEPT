const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const Candidate = require('../src/models/candidate.model');
const EmailTemplate = require('../src/models/emailTemplate.model');
const EmailDeliveryLog = require('../src/models/emailDeliveryLog.model');
const { emailJobQueue } = require('../src/utils/jobQueue');
const { mailTransport } = require('../src/services/pipeline.service');
const { generateToken } = require('../src/utils/token');

describe('Project 08 - Candidate Pipeline, Stage Transitions & Templated Email Triggers Tests', () => {
  let server;
  let baseUrl;

  const interviewerUser = new User({
    _id: '6650a2b8e3f41234567890a1',
    name: 'Tech Interviewer',
    email: 'interviewer@talentflow.com',
    role: 'interviewer',
    isActive: true
  });

  const recruiterUser = new User({
    _id: '6650a2b8e3f41234567890a2',
    name: 'Sarah Recruiter',
    email: 'sarah@talentflow.com',
    role: 'recruiter',
    isActive: true
  });

  const interviewerToken = generateToken({ id: interviewerUser._id.toString(), role: 'interviewer' });
  const recruiterToken = generateToken({ id: recruiterUser._id.toString(), role: 'recruiter' });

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
      TemplateFindOne: EmailTemplate.findOne,
      TemplateCreate: EmailTemplate.create,
      CandidateFindById: Candidate.findById,
      CandidateFindOne: Candidate.findOne,
      CandidateCreate: Candidate.create,
      CandidateUpdate: Candidate.findByIdAndUpdate,
      DeliveryCreate: EmailDeliveryLog.create,
      DeliveryUpdate: EmailDeliveryLog.findByIdAndUpdate,
      TransportDispatch: mailTransport.dispatch
    };

    User.findById = async (id) => {
      if (id === interviewerUser._id.toString()) return interviewerUser;
      if (id === recruiterUser._id.toString()) return recruiterUser;
      return null;
    };
    Candidate.findByIdAndUpdate = async () => null;
    EmailDeliveryLog.findByIdAndUpdate = async () => null;
  });

  afterEach(() => {
    User.findById = originals.UserFindById;
    EmailTemplate.findOne = originals.TemplateFindOne;
    EmailTemplate.create = originals.TemplateCreate;
    Candidate.findById = originals.CandidateFindById;
    Candidate.findOne = originals.CandidateFindOne;
    Candidate.create = originals.CandidateCreate;
    Candidate.findByIdAndUpdate = originals.CandidateUpdate;
    EmailDeliveryLog.create = originals.DeliveryCreate;
    EmailDeliveryLog.findByIdAndUpdate = originals.DeliveryUpdate;
    mailTransport.dispatch = originals.TransportDispatch;
  });

  test('Candidate.transitionStage() should enforce pipeline finite state machine', () => {
    const candidate = new Candidate({
      name: 'Alex Kumar',
      email: 'alex@example.com',
      roleTitle: 'Backend Engineer',
      stage: 'applied'
    });

    assert.throws(() => candidate.transitionStage('hired'), /Invalid candidate stage transition/);
    candidate.transitionStage('screening', recruiterUser._id);
    candidate.transitionStage('interview', recruiterUser._id);
    candidate.transitionStage('offer', recruiterUser._id);
    candidate.transitionStage('hired', recruiterUser._id);

    assert.strictEqual(candidate.stage, 'hired');
    assert.strictEqual(candidate.stageHistory.length, 4);
  });

  test('POST /api/v1/templates should forbid interviewer (403) and extract variables for recruiter (201)', async () => {
    const payload = {
      code: 'STAGE_INTERVIEW',
      name: 'Interview Invite',
      stageTrigger: 'interview',
      subjectTemplate: 'Interview for {{roleTitle}} at {{companyName}}',
      bodyTemplate: 'Hi {{candidateName}}, please join {{interviewLink}}.'
    };

    const forbiddenRes = await fetch(`${baseUrl}/api/v1/templates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${interviewerToken}`
      },
      body: JSON.stringify(payload)
    });
    assert.strictEqual(forbiddenRes.status, 403);

    EmailTemplate.findOne = () => ({ select: () => ({ lean: async () => null }) });
    EmailTemplate.create = async (data) => {
      const tpl = new EmailTemplate({ _id: '6650a2b8e3f4123456789501', ...data });
      await tpl.validate();
      return tpl;
    };

    const okRes = await fetch(`${baseUrl}/api/v1/templates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${recruiterToken}`
      },
      body: JSON.stringify(payload)
    });
    const body = await okRes.json();

    assert.strictEqual(okRes.status, 201);
    assert.deepStrictEqual(body.data.template.requiredVariables, [
      'roleTitle',
      'companyName',
      'candidateName',
      'interviewLink'
    ]);
  });

  test('PATCH /api/v1/candidates/:id/stage should advance stage and queue templated mail', async () => {
    const candidate = new Candidate({
      _id: '6650a2b8e3f4123456789601',
      name: 'Alex Kumar',
      email: 'alex@example.com',
      roleTitle: 'Senior Backend Engineer',
      stage: 'screening'
    });
    candidate.save = async () => candidate;
    Candidate.findById = async () => candidate;

    EmailTemplate.findOne = async () =>
      new EmailTemplate({
        _id: '6650a2b8e3f4123456789501',
        code: 'STAGE_INTERVIEW',
        name: 'Interview Invite',
        stageTrigger: 'interview',
        subjectTemplate: 'Interview for {{roleTitle}}',
        bodyTemplate: 'Hi {{candidateName}}, your {{stage}} link: {{interviewLink}}'
      });

    let createdLog = null;
    EmailDeliveryLog.create = async (payload) => {
      createdLog = new EmailDeliveryLog({ _id: '6650a2b8e3f4123456789701', ...payload });
      return createdLog;
    };

    const dispatched = [];
    mailTransport.dispatch = async (msg) => {
      dispatched.push(msg);
      return { ok: true };
    };

    const res = await fetch(`${baseUrl}/api/v1/candidates/6650a2b8e3f4123456789601/stage`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${recruiterToken}`
      },
      body: JSON.stringify({
        stage: 'interview',
        note: 'Passed screening',
        customVariables: { interviewLink: 'https://meet.example.com/abc' }
      })
    });
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.data.candidate.stage, 'interview');
    assert.strictEqual(body.data.triggeredEmail.templateCode, 'STAGE_INTERVIEW');
    assert.strictEqual(createdLog.subject, 'Interview for Senior Backend Engineer');

    // Allow async queue microtask to dispatch
    await new Promise((r) => setTimeout(r, 20));
    assert.strictEqual(dispatched.length, 1);
    assert.strictEqual(dispatched[0].to, 'alex@example.com');
  });
});
