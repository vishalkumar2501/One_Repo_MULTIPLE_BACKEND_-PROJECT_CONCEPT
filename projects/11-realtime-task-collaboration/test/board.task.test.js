const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const Workspace = require('../src/models/workspace.model');
const Board = require('../src/models/board.model');
const Task = require('../src/models/task.model');
const ActivityLog = require('../src/models/activityLog.model');
const { workspaceEventBus } = require('../src/utils/eventBus');
const { generateToken } = require('../src/utils/token');

describe('Project 11 - Kanban Boards, WIP Limits, Optimistic Moves & SSE Broadcast Tests', () => {
  let server;
  let baseUrl;
  let originals = {};

  const editorUser = new User({
    _id: '6680a2b8e3f4123456789201',
    name: 'Board Editor',
    username: 'editor',
    email: 'editor@collab.io',
    role: 'member',
    isActive: true
  });

  const ws = new Workspace({
    _id: '6680a2b8e3f4123456789202',
    name: 'Product Squad',
    slug: 'product-squad',
    keyPrefix: 'PROD',
    nextTaskNumber: 7,
    ownerId: editorUser._id,
    members: [{ userId: editorUser._id, role: 'owner' }]
  });

  const board = new Board({
    _id: '6680a2b8e3f4123456789203',
    workspaceId: ws._id,
    name: 'Q4 Delivery',
    columns: [
      { columnId: 'backlog', name: 'Backlog', position: 0, wipLimit: null, isDoneColumn: false },
      { columnId: 'in_progress', name: 'In Progress', position: 1, wipLimit: 1, isDoneColumn: false },
      { columnId: 'done', name: 'Done', position: 2, wipLimit: null, isDoneColumn: true }
    ],
    createdBy: editorUser._id
  });

  const editorToken = generateToken({ id: editorUser._id.toString(), role: 'member' });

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
      WorkspaceFindByIdAndUpdate: Workspace.findByIdAndUpdate,
      BoardFindOne: Board.findOne,
      TaskFindOne: Task.findOne,
      TaskCreate: Task.create,
      TaskCount: Task.countDocuments,
      ActivityCreate: ActivityLog.create
    };

    User.findById = async (id) => (id.toString() === editorUser._id.toString() ? editorUser : null);
    Workspace.findById = async (id) => (id.toString() === ws._id.toString() ? ws : null);
    Board.findOne = async () => board;
    ActivityLog.create = async (doc) => new ActivityLog({ _id: '6680a2b8e3f4123456789299', ...doc });
  });

  afterEach(() => {
    User.findById = originals.UserFindById;
    Workspace.findById = originals.WorkspaceFindById;
    Workspace.findByIdAndUpdate = originals.WorkspaceFindByIdAndUpdate;
    Board.findOne = originals.BoardFindOne;
    Task.findOne = originals.TaskFindOne;
    Task.create = originals.TaskCreate;
    Task.countDocuments = originals.TaskCount;
    ActivityLog.create = originals.ActivityCreate;
  });

  test('POST /api/v1/tasks should auto-assign PROD-7 key and broadcast SSE task.created event', async () => {
    Workspace.findByIdAndUpdate = async () => ({ nextTaskNumber: 7 });
    Task.findOne = () => ({ sort: async () => ({ position: 1024 }) });
    Task.create = async (docs) => {
      const doc = Array.isArray(docs) ? docs[0] : docs;
      return [new Task({ _id: '6680a2b8e3f4123456789210', ...doc })];
    };

    const res = await fetch(`${baseUrl}/api/v1/tasks`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${editorToken}`,
        'X-Workspace-Id': ws._id.toString()
      },
      body: JSON.stringify({
        boardId: board._id.toString(),
        columnId: 'backlog',
        title: 'Build SSE stream endpoint',
        priority: 'high'
      })
    });
    const body = await res.json();

    assert.strictEqual(res.status, 201);
    assert.strictEqual(body.data.task.taskKey, 'PROD-7');
    assert.strictEqual(body.data.task.position, 2048);
    assert.strictEqual(workspaceEventBus.stats().totalPublished, 1);
  });

  test('PATCH /api/v1/tasks/:id/move should enforce WIP limit (409), optimistic version (409), and move card', async () => {
    const task = new Task({
      _id: '6680a2b8e3f4123456789211',
      workspaceId: ws._id,
      boardId: board._id,
      columnId: 'backlog',
      taskKey: 'PROD-8',
      title: 'Implement WIP guards',
      position: 1024,
      version: 2,
      createdBy: editorUser._id
    });
    task.save = async () => task;

    Task.findOne = async () => task;

    // 1. Stale optimistic version -> 409
    const staleRes = await fetch(`${baseUrl}/api/v1/tasks/${task._id}/move`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${editorToken}`,
        'X-Workspace-Id': ws._id.toString()
      },
      body: JSON.stringify({ targetColumnId: 'in_progress', expectedVersion: 1 })
    });
    assert.strictEqual(staleRes.status, 409);

    // 2. WIP limit full on in_progress -> 409
    Task.countDocuments = async () => 1;
    const wipRes = await fetch(`${baseUrl}/api/v1/tasks/${task._id}/move`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${editorToken}`,
        'X-Workspace-Id': ws._id.toString()
      },
      body: JSON.stringify({ targetColumnId: 'in_progress', expectedVersion: 2 })
    });
    assert.strictEqual(wipRes.status, 409);

    // 3. Move to done column succeeds and sets completedAt + bumps version
    Task.countDocuments = async () => 0;
    const okRes = await fetch(`${baseUrl}/api/v1/tasks/${task._id}/move`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${editorToken}`,
        'X-Workspace-Id': ws._id.toString()
      },
      body: JSON.stringify({
        targetColumnId: 'done',
        prevPosition: 1024,
        nextPosition: 2048,
        expectedVersion: 2
      })
    });
    const okBody = await okRes.json();

    assert.strictEqual(okRes.status, 200);
    assert.strictEqual(okBody.data.task.columnId, 'done');
    assert.strictEqual(okBody.data.task.position, 1536);
    assert.strictEqual(okBody.data.task.version, 3);
    assert.ok(okBody.data.task.completedAt);
  });
});
