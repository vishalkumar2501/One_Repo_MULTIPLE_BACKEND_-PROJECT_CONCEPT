const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const FileObject = require('../src/models/fileObject.model');
const AccessAudit = require('../src/models/accessAudit.model');
const { generateToken } = require('../src/utils/token');

describe('Project 12 - Auth & File ACL Access Control Tests', () => {
  let server;
  let baseUrl;
  let originals = {};

  const ownerUser = new User({
    _id: '6690a2b8e3f4123456789001',
    name: 'Vault Owner',
    email: 'owner@vault.io',
    role: 'contributor',
    isActive: true
  });

  const readerUser = new User({
    _id: '6690a2b8e3f4123456789002',
    name: 'Vault Reader',
    email: 'reader@vault.io',
    role: 'viewer',
    isActive: true
  });

  const outsiderUser = new User({
    _id: '6690a2b8e3f4123456789003',
    name: 'Outsider',
    email: 'outsider@other.io',
    role: 'viewer',
    isActive: true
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
      FileFindOne: FileObject.findOne,
      AuditCreate: AccessAudit.create
    };

    User.findById = async (id) => {
      const target = id.toString();
      if (target === ownerUser._id.toString()) return ownerUser;
      if (target === readerUser._id.toString()) return readerUser;
      if (target === outsiderUser._id.toString()) return outsiderUser;
      return null;
    };
    AccessAudit.create = async (doc) => new AccessAudit(doc);
  });

  afterEach(() => {
    User.findOne = originals.UserFindOne;
    User.create = originals.UserCreate;
    User.findById = originals.UserFindById;
    FileObject.findOne = originals.FileFindOne;
    AccessAudit.create = originals.AuditCreate;
  });

  test('POST /api/v1/auth/register should create vault user and return JWT', async () => {
    User.findOne = async () => null;
    User.create = async (doc) => new User({ _id: '6690a2b8e3f4123456789099', ...doc, isActive: true });

    const res = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'New Contributor',
        email: 'contrib@vault.io',
        password: 'password123'
      })
    });
    const body = await res.json();

    assert.strictEqual(res.status, 201);
    assert.ok(body.data.token);
  });

  test('GET /api/v1/vault/files/:id & PATCH /acl should block outsiders (403) and grant reader ACL', async () => {
    const file = new FileObject({
      _id: '6690a2b8e3f4123456789101',
      ownerId: ownerUser._id,
      originalName: 'architecture.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1024,
      contentHash: 'a'.repeat(64),
      visibility: 'private',
      acl: []
    });
    file.save = async () => file;

    FileObject.findOne = async () => file;

    const ownerToken = generateToken({ id: ownerUser._id.toString(), role: 'contributor' });
    const readerToken = generateToken({ id: readerUser._id.toString(), role: 'viewer' });
    const outsiderToken = generateToken({ id: outsiderUser._id.toString(), role: 'viewer' });

    // Reader initially denied (403)
    const deniedRes = await fetch(`${baseUrl}/api/v1/vault/files/${file._id}`, {
      headers: { Authorization: `Bearer ${readerToken}` }
    });
    assert.strictEqual(deniedRes.status, 403);

    // Owner grants read ACL to readerUser
    const grantRes = await fetch(`${baseUrl}/api/v1/vault/files/${file._id}/acl`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`
      },
      body: JSON.stringify({
        visibility: 'shared',
        grant: { userId: readerUser._id.toString(), permission: 'read' }
      })
    });
    assert.strictEqual(grantRes.status, 200);

    // Reader can now read, outsider still blocked
    const allowedRes = await fetch(`${baseUrl}/api/v1/vault/files/${file._id}`, {
      headers: { Authorization: `Bearer ${readerToken}` }
    });
    assert.strictEqual(allowedRes.status, 200);

    const outsiderRes = await fetch(`${baseUrl}/api/v1/vault/files/${file._id}`, {
      headers: { Authorization: `Bearer ${outsiderToken}` }
    });
    assert.strictEqual(outsiderRes.status, 403);
  });
});
