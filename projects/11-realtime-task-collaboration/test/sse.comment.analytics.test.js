const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const Workspace = require('../src/models/workspace.model');
const Task = require('../src/models/task.model');
const Comment = require('../src/models/comment.model');
const ActivityLog = require('../src/models/activityLog.model');
const { workspaceEventBus } = require('../src/utils/eventBus');
const { generateToken } = require('../src/utils/token');

describe('Project 11 - Live SSE Endpoint, @Mention Comments & Kanban Analytics Tests', () => {
  let server;
  let baseUrl;
  let originals = {};

  const memberUser = new User({
    _id: '6680a2b8e3f4123456789301',
    name: 'Sarah Lead',
    username: 'sarah',
    email: 'sarah@collab.io',
    role: 'member',
    isActive: true
  });

  const ws = new Workspace({
    _id: '6680a2b8e3f4123456789302',
    name: 'Platform Team',
    slug: 'platform-team',
    keyPrefix: 'PLAT',
    ownerId: memberUser._id,
    members: [{ userId: memberUser._id, role: 'owner' }]
  });

  const memberToken = generateToken({ id: memberUser._id.toString(), role: 'member' });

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
    workspaceEventBus.clear();
    originals = {
      UserFindById: User.findById,
      WorkspaceFindById: Workspace.findById,
      TaskFindOne: Task.findOne,
      TaskAggregate: Task.aggregate,
      CommentCreate: Comment.create,
      ActivityCreate: ActivityLog.create,
      ActivityCount: ActivityLog.countDocuments
    };

    User.findById = async (id) => (id.toString() === memberUser._id.toString() ? memberUser : null);
    Workspace.findById = async (id) => (id.toString() === ws._id.toString() ? ws : null);
    ActivityLog.create = async (doc) => new ActivityLog({ _id: '6680a2b8e3f4123456789399', ...doc });
  });

  afterEach(() => {
    User.findById = originals.UserFindById;
    Workspace.findById = originals.WorkspaceFindById;
    Task.findOne = originals.TaskFindOne;
    Task.aggregate = originals.TaskAggregate;
    Comment.create = originals.CommentCreate;
    ActivityLog.create = originals.ActivityCreate;
    ActivityLog.countDocuments = originals.ActivityCount;
  });

  test('POST /api/v1/comments/tasks/:taskId should extract @mentions and publish SSE comment.created', async () => {
    const task = new Task({
      _id: '6680a2b8e3f4123456789305',
      workspaceId: ws._id,
      boardId: '6680a2b8e3f4123456789306',
      columnId: 'in_progress',
      taskKey: 'PLAT-12',
      title: 'Fix SSE reconnect',
      createdBy: memberUser._id
    });

    Task.findOne = async () => task;
    Comment.create = async (doc) => new Comment({ _id: '6680a2b8e3f4123456789310', ...doc });

    const res = await fetch(`${baseUrl}/api/v1/comments/tasks/${task._id}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${memberToken}`,
        'X-Workspace-Id': ws._id.toString()
      },
      body: JSON.stringify({
        body: 'Looping in @alex and @priya.dev to verify reconnect.'
      })
    });
    const body = await res.json();

    assert.strictEqual(res.status, 201);
    assert.deepStrictEqual(body.data.comment.mentions, ['alex', 'priya.dev']);
    const recent = workspaceEventBus.getRecentEvents(ws._id.toString(), 5);
    assert.strictEqual(recent[0].eventType, 'comment.created');
  });

  test('GET /api/v1/workspaces/:workspaceId/events should stream SSE events with Last-Event-ID replay', async () => {
    const ev1 = workspaceEventBus.publish(ws._id.toString(), 'task.created', { taskKey: 'PLAT-1' });
    const ev2 = workspaceEventBus.publish(ws._id.toString(), 'task.moved', { taskKey: 'PLAT-1' });

    const controller = new AbortController();
    const res = await fetch(`${baseUrl}/api/v1/workspaces/${ws._id}/events`, {
      headers: {
        Authorization: `Bearer ${memberToken}`,
        'Last-Event-ID': ev1.id
      },
      signal: controller.signal
    });

    assert.strictEqual(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/event-stream/);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let collected = '';
    while (!collected.includes('task.moved')) {
      const { value, done } = await reader.read();
      if (done) break;
      collected += decoder.decode(value, { stream: true });
    }
    controller.abort();

    assert.match(collected, /event: connected/);
    assert.match(collected, /event: task\.moved/);
    assert.match(collected, new RegExp(`id: ${ev2.id}`));
  });

  test('GET /api/v1/feed/analytics should return Kanban column/priority and completion metrics', async () => {
    Task.aggregate = async () => [
      {
        byColumn: [
          { _id: 'backlog', count: 3 },
          { _id: 'done', count: 2 }
        ],
        byPriority: [{ _id: 'high', count: 2 }],
        completionSummary: [{ _id: null, totalTasks: 5, completedTasks: 2 }]
      }
    ];
    ActivityLog.countDocuments = async () => 14;

    const res = await fetch(`${baseUrl}/api/v1/feed/analytics`, {
      headers: {
        Authorization: `Bearer ${memberToken}`,
        'X-Workspace-Id': ws._id.toString()
      }
    });
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.data.totalTasks, 5);
    assert.strictEqual(body.data.completedTasks, 2);
    assert.strictEqual(body.data.completionRatePct, 40);
    assert.strictEqual(body.data.totalActivityEvents, 14);
  });
});
