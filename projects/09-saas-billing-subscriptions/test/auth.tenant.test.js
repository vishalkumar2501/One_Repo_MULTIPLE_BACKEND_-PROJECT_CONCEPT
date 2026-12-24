const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const Organization = require('../src/models/organization.model');
const { generateToken } = require('../src/utils/token');

describe('Project 09 - Auth & Multi-Tenant Organization Isolation Tests', () => {
  let server;
  let baseUrl;
  let originals = {};

  const ownerUser = new User({
    _id: '6660a2b8e3f4123456789001',
    name: 'Alice Owner',
    email: 'alice@acme.io',
    role: 'org_admin',
    isActive: true
  });

  const outsiderUser = new User({
    _id: '6660a2b8e3f4123456789002',
    name: 'Bob Outsider',
    email: 'bob@other.io',
    role: 'org_admin',
    isActive: true
  });

  const memberUser = new User({
    _id: '6660a2b8e3f4123456789003',
    name: 'Charlie Member',
    email: 'charlie@acme.io',
    role: 'member',
    isActive: true
  });

  const acmeOrg = new Organization({
    _id: '6660a2b8e3f4123456789101',
    name: 'Acme Cloud',
    slug: 'acme-cloud',
    billingEmail: 'billing@acme.io',
    ownerId: ownerUser._id,
    members: [
      { userId: ownerUser._id, role: 'org_admin' },
      { userId: memberUser._id, role: 'member' }
    ],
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
      OrgFindOne: Organization.findOne,
      OrgCreate: Organization.create,
      OrgFindById: Organization.findById
    };

    User.findById = async (id) => {
      const target = id.toString();
      if (target === ownerUser._id.toString()) return ownerUser;
      if (target === outsiderUser._id.toString()) return outsiderUser;
      if (target === memberUser._id.toString()) return memberUser;
      return null;
    };

    Organization.findById = async (id) => {
      if (id.toString() === acmeOrg._id.toString()) return acmeOrg;
      return null;
    };
  });

  afterEach(() => {
    User.findOne = originals.UserFindOne;
    User.create = originals.UserCreate;
    User.findById = originals.UserFindById;
    Organization.findOne = originals.OrgFindOne;
    Organization.create = originals.OrgCreate;
    Organization.findById = originals.OrgFindById;
  });

  test('POST /api/v1/auth/register should create account and return JWT', async () => {
    User.findOne = async () => null;
    User.create = async (doc) =>
      new User({
        _id: '6660a2b8e3f4123456789099',
        name: doc.name,
        email: doc.email,
        role: doc.role,
        isActive: true
      });

    const res = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'New Admin',
        email: 'admin@saas.io',
        password: 'password123'
      })
    });
    const body = await res.json();

    assert.strictEqual(res.status, 201);
    assert.strictEqual(body.success, true);
    assert.ok(body.data.token);
  });

  test('GET /api/v1/organizations/:orgId should block non-members (403) and allow tenant member (200)', async () => {
    const outsiderToken = generateToken({ id: outsiderUser._id.toString(), role: 'org_admin' });
    const memberToken = generateToken({ id: memberUser._id.toString(), role: 'member' });

    const blockedRes = await fetch(`${baseUrl}/api/v1/organizations/${acmeOrg._id}`, {
      headers: { Authorization: `Bearer ${outsiderToken}` }
    });
    assert.strictEqual(blockedRes.status, 403);

    const okRes = await fetch(`${baseUrl}/api/v1/organizations/${acmeOrg._id}`, {
      headers: { Authorization: `Bearer ${memberToken}` }
    });
    const okBody = await okRes.json();

    assert.strictEqual(okRes.status, 200);
    assert.strictEqual(okBody.data.organization.slug, 'acme-cloud');
    assert.strictEqual(okBody.data.yourTenantRole, 'member');
  });
});
