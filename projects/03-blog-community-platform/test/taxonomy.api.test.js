const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const Category = require('../src/models/category.model');
const Tag = require('../src/models/tag.model');
const { generateToken } = require('../src/utils/token');

describe('Project 03 - Taxonomy (Categories & Tags) Models and API Tests', () => {
  let server;
  let baseUrl;

  const adminUser = new User({
    _id: '6650a2b8e3f41234567890a1',
    name: 'Admin User',
    email: 'admin@example.com',
    role: 'admin',
    accountStatus: 'active'
  });

  const moderatorUser = new User({
    _id: '6650a2b8e3f41234567890a2',
    name: 'Moderator User',
    email: 'mod@example.com',
    role: 'moderator',
    accountStatus: 'active'
  });

  const regularUser = new User({
    _id: '6650a2b8e3f41234567890a3',
    name: 'Reader User',
    email: 'reader@example.com',
    role: 'user',
    accountStatus: 'active'
  });

  const adminToken = generateToken({ id: adminUser._id.toString(), role: 'admin' });
  const modToken = generateToken({ id: moderatorUser._id.toString(), role: 'moderator' });
  const userToken = generateToken({ id: regularUser._id.toString(), role: 'user' });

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
    originals = {
      UserFindById: User.findById,
      CatFind: Category.find,
      CatCount: Category.countDocuments,
      CatFindOne: Category.findOne,
      CatFindById: Category.findById,
      CatFindByIdOrSlug: Category.findByIdOrSlug,
      CatCreate: Category.create,
      CatDeleteOne: Category.deleteOne,
      TagFind: Tag.find,
      TagCount: Tag.countDocuments,
      TagFindOne: Tag.findOne,
      TagFindById: Tag.findById,
      TagFindByIdOrSlug: Tag.findByIdOrSlug,
      TagCreate: Tag.create,
      TagDeleteOne: Tag.deleteOne
    };

    User.findById = async (id) => {
      if (id === adminUser._id.toString()) return adminUser;
      if (id === moderatorUser._id.toString()) return moderatorUser;
      if (id === regularUser._id.toString()) return regularUser;
      return null;
    };
  });

  afterEach(() => {
    User.findById = originals.UserFindById;
    Category.find = originals.CatFind;
    Category.countDocuments = originals.CatCount;
    Category.findOne = originals.CatFindOne;
    Category.findById = originals.CatFindById;
    Category.findByIdOrSlug = originals.CatFindByIdOrSlug;
    Category.create = originals.CatCreate;
    Category.deleteOne = originals.CatDeleteOne;
    Tag.find = originals.TagFind;
    Tag.countDocuments = originals.TagCount;
    Tag.findOne = originals.TagFindOne;
    Tag.findById = originals.TagFindById;
    Tag.findByIdOrSlug = originals.TagFindByIdOrSlug;
    Tag.create = originals.TagCreate;
    Tag.deleteOne = originals.TagDeleteOne;
  });

  describe('Category & Tag Model Validation', () => {
    test('Category should auto-generate slug from name', async () => {
      const cat = new Category({ name: 'Backend Engineering' });
      await cat.validate();
      assert.strictEqual(cat.slug, 'backend-engineering');
    });

    test('Category should reject invalid hex color', async () => {
      const cat = new Category({ name: 'DevOps', color: 'not-a-color' });
      await assert.rejects(() => cat.validate(), (err) => Boolean(err.errors.color));
    });

    test('Tag should normalize name to lowercase and generate slug', async () => {
      const tag = new Tag({ name: 'Node JS' });
      await tag.validate();
      assert.strictEqual(tag.name, 'node js');
      assert.strictEqual(tag.slug, 'node-js');
    });
  });

  describe('Category API Endpoints', () => {
    test('GET /api/v1/categories should return paginated categories', async () => {
      const mockCats = [new Category({ name: 'Node.js' }), new Category({ name: 'Databases' })];
      Category.find = () => ({
        sort: () => ({
          skip: () => ({
            limit: async () => mockCats
          })
        })
      });
      Category.countDocuments = async () => 2;

      const res = await fetch(`${baseUrl}/api/v1/categories`);
      const body = await res.json();

      assert.strictEqual(res.status, 200);
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.categories.length, 2);
      assert.strictEqual(body.data.pagination.total, 2);
    });

    test('POST /api/v1/categories should forbid non-admin users (403)', async () => {
      const res = await fetch(`${baseUrl}/api/v1/categories`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userToken}`
        },
        body: JSON.stringify({ name: 'Security' })
      });

      assert.strictEqual(res.status, 403);
    });

    test('POST /api/v1/categories should allow admin to create category (201)', async () => {
      Category.findOne = async () => null;
      Category.create = async (payload) => new Category({ _id: '6650a2b8e3f4123456789101', ...payload });

      const res = await fetch(`${baseUrl}/api/v1/categories`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`
        },
        body: JSON.stringify({ name: 'System Design', color: '#10B981' })
      });
      const body = await res.json();

      assert.strictEqual(res.status, 201);
      assert.strictEqual(body.data.category.slug, 'system-design');
    });

    test('POST /api/v1/categories should return 409 on duplicate category', async () => {
      Category.findOne = async () => new Category({ name: 'System Design' });

      const res = await fetch(`${baseUrl}/api/v1/categories`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`
        },
        body: JSON.stringify({ name: 'System Design' })
      });

      assert.strictEqual(res.status, 409);
    });
  });

  describe('Tag API Endpoints', () => {
    test('POST /api/v1/tags should allow moderator to create tag (201)', async () => {
      Tag.findOne = async () => null;
      Tag.create = async (payload) => new Tag({ _id: '6650a2b8e3f4123456789201', ...payload });

      const res = await fetch(`${baseUrl}/api/v1/tags`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${modToken}`
        },
        body: JSON.stringify({ name: 'MongoDB' })
      });
      const body = await res.json();

      assert.strictEqual(res.status, 201);
      assert.strictEqual(body.data.tag.name, 'mongodb');
      assert.strictEqual(body.data.tag.slug, 'mongodb');
    });

    test('GET /api/v1/tags/:idOrSlug should return 404 when not found', async () => {
      Tag.findByIdOrSlug = async () => null;

      const res = await fetch(`${baseUrl}/api/v1/tags/non-existent`);
      assert.strictEqual(res.status, 404);
    });

    test('DELETE /api/v1/tags/:id should allow moderator to delete tag', async () => {
      Tag.findById = async () => new Tag({ _id: '6650a2b8e3f4123456789201', name: 'mongodb' });
      Tag.deleteOne = async () => ({ deletedCount: 1 });

      const res = await fetch(`${baseUrl}/api/v1/tags/6650a2b8e3f4123456789201`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${modToken}` }
      });

      assert.strictEqual(res.status, 200);
    });
  });
});
