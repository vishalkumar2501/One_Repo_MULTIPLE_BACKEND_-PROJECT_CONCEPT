const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const Workspace = require('../src/models/workspace.model');
const { generateToken } = require('../src/utils/token');

describe('Project 11 - Auth & Workspace Isolation RBAC Tests', () => {
  let server;
  let baseUrl;
  let originals = {};

  const ownerUser = new User({
    _id: '6680a2b8e3f4123456789001',
    name: 'Lead Owner',
    username: 'lead.owner',
    email: 'lead@collab.io',
    role: 'member',
    isActive: true
  });

  const viewerUser = new User({
    _id: '6680a2b8e3f4123456789002',
    name: 'Team Viewer',
    username: 'viewer',
    email: 'viewer@collab.io',
    role: 'member',
    isActive: true
  });

  const outsiderUser = new User({
    _id: '6680a2b8e3f4123456789003',
    name: 'Outsider User',
    username: 'outsider',
    email: 'outsider@other.io',
    role: 'member',
    isActive: true
  });

  const engWorkspace = new Workspace({
    _id: '6680a2b8e3f4123456789101',
    name: 'Engineering Core',
    slug: 'engineering-core',
    keyPrefix: 'ENG',
    ownerId: ownerUser._id,
    members: [
      { userId: ownerUser._id, role: 'owner' },
      { userId: viewerUser._id, role: 'viewer' }
    ]
  });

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
    originals = {
      UserFindOne: User.findOne,
      UserCreate: User.create,
      UserFindById: User.findById,
      WorkspaceFindById: Workspace.findById
    };

    User.findById = async (id) => {
      const target = id.toString();
      if (target === ownerUser._id.toString()) return ownerUser;
      if (target === viewerUser._id.toString()) return viewerUser;
      if (target === outsiderUser._id.toString()) return outsiderUser;
      return null;
    };
    Workspace.findById = async (id) =>
      id.toString() === engWorkspace._id.toString() ? engWorkspace : null;
  });

  afterEach(() => {
    User.findOne = originals.UserFindOne;
    User.create = originals.UserCreate;
    User.findById = originals.UserFindById;
    Workspace.findById = originals.WorkspaceFindById;
  });

  test('POST /api/v1/auth/register should register user with auto-derived username and JWT', async () => {
    User.findOne = async () => null;
    User.create = async (doc) => new User({ _id: '6680a2b8e3f4123456789099', ...doc, isActive: true });

    const res = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'New Dev',
        email: 'newdev@collab.io',
        password: 'password123'
      })
    });
    const body = await res.json();

    assert.strictEqual(res.status, 201);
    assert.strictEqual(body.data.user.username, 'newdev');
    assert.ok(body.data.token);
  });

  test('GET /api/v1/workspaces/:workspaceId should block outsiders (403) and enforce role on writes', async () => {
    const outsiderToken = generateToken({ id: outsiderUser._id.toString(), role: 'member' });
    const viewerToken = generateToken({ id: viewerUser._id.toString(), role: 'member' });

    const blockedRes = await fetch(`${baseUrl}/api/v1/workspaces/${engWorkspace._id}`, {
      headers: { Authorization: `Bearer ${outsiderToken}` }
    });
    assert.strictEqual(blockedRes.status, 403);

    const viewerReadRes = await fetch(`${baseUrl}/api/v1/workspaces/${engWorkspace._id}`, {
      headers: { Authorization: `Bearer ${viewerToken}` }
    });
    const readBody = await viewerReadRes.json();
    assert.strictEqual(viewerReadRes.status, 200);
    assert.strictEqual(readBody.data.yourWorkspaceRole, 'viewer');

    // Viewer cannot create a board (requires maintainer+)
    const forbiddenBoardRes = await fetch(`${baseUrl}/api/v1/boards`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${viewerToken}`,
        'X-Workspace-Id': engWorkspace._id.toString()
      },
      body: JSON.stringify({ name: 'Sprint 1' })
    });
    assert.strictEqual(forbiddenBoardRes.status, 403);
  });
});
