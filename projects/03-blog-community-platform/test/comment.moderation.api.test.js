const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const Article = require('../src/models/article.model');
const Comment = require('../src/models/comment.model');
const { MAX_COMMENT_DEPTH } = require('../src/models/comment.model');
const { commentRateLimiter } = require('../src/middleware/rateLimiter');
const { generateToken } = require('../src/utils/token');

describe('Project 03 - Nested Comments & Moderation API Tests', () => {
  let server;
  let baseUrl;

  const readerUser = new User({
    _id: '6650a2b8e3f41234567890c1',
    name: 'Commenter',
    email: 'commenter@example.com',
    role: 'user',
    accountStatus: 'active'
  });

  const moderatorUser = new User({
    _id: '6650a2b8e3f41234567890c2',
    name: 'Mod',
    email: 'mod@example.com',
    role: 'moderator',
    accountStatus: 'active'
  });

  const adminUser = new User({
    _id: '6650a2b8e3f41234567890c3',
    name: 'Admin',
    email: 'admin@example.com',
    role: 'admin',
    accountStatus: 'active'
  });

  const readerToken = generateToken({ id: readerUser._id.toString(), role: 'user' });
  const modToken = generateToken({ id: moderatorUser._id.toString(), role: 'moderator' });
  const adminToken = generateToken({ id: adminUser._id.toString(), role: 'admin' });

  const articleId = '6650a2b8e3f4123456789401';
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
    commentRateLimiter.reset();
    originals = {
      UserFindById: User.findById,
      ArticleFindById: Article.findById,
      ArticleFind: Article.find,
      ArticleFindByIdAndUpdate: Article.findByIdAndUpdate,
      CommentFind: Comment.find,
      CommentFindById: Comment.findById,
      CommentCreate: Comment.create,
      CommentCount: Comment.countDocuments,
      CommentDeleteOne: Comment.deleteOne
    };

    User.findById = async (id) => {
      if (id === readerUser._id.toString()) return readerUser;
      if (id === moderatorUser._id.toString()) return moderatorUser;
      if (id === adminUser._id.toString()) return adminUser;
      return null;
    };
    Article.findByIdAndUpdate = async () => null;
  });

  afterEach(() => {
    User.findById = originals.UserFindById;
    Article.findById = originals.ArticleFindById;
    Article.find = originals.ArticleFind;
    Article.findByIdAndUpdate = originals.ArticleFindByIdAndUpdate;
    Comment.find = originals.CommentFind;
    Comment.findById = originals.CommentFindById;
    Comment.create = originals.CommentCreate;
    Comment.countDocuments = originals.CommentCount;
    Comment.deleteOne = originals.CommentDeleteOne;
  });

  describe('Comment.buildCommentTree()', () => {
    test('should construct recursive nested tree and mask deleted/hidden content', () => {
      const rootId = '6650a2b8e3f4123456789501';
      const childId = '6650a2b8e3f4123456789502';
      const grandChildId = '6650a2b8e3f4123456789503';

      const tree = Comment.buildCommentTree([
        { _id: rootId, content: 'Root comment', parentComment: null, status: 'deleted' },
        { _id: childId, content: 'Reply 1', parentComment: rootId, status: 'active' },
        { _id: grandChildId, content: 'Bad reply', parentComment: childId, status: 'hidden' }
      ]);

      assert.strictEqual(tree.length, 1);
      assert.strictEqual(tree[0].content, '[This comment has been deleted]');
      assert.strictEqual(tree[0].replies.length, 1);
      assert.strictEqual(tree[0].replies[0].replies.length, 1);
      assert.strictEqual(
        tree[0].replies[0].replies[0].content,
        '[This comment was hidden by a moderator]'
      );
    });
  });

  describe('Comment CRUD & Threading APIs', () => {
    test('GET /api/v1/articles/:articleId/comments should return nested threads', async () => {
      Article.findById = () => ({
        select: async () => ({ _id: articleId, status: 'published' })
      });

      const rootId = '6650a2b8e3f4123456789501';
      const childId = '6650a2b8e3f4123456789502';
      Comment.find = () => ({
        sort: () => ({
          populate: async () => [
            { _id: rootId, content: 'Top-level', parentComment: null, status: 'active' },
            { _id: childId, content: 'Nested reply', parentComment: rootId, status: 'active' }
          ]
        })
      });

      const res = await fetch(`${baseUrl}/api/v1/articles/${articleId}/comments`);
      const body = await res.json();

      assert.strictEqual(res.status, 200);
      assert.strictEqual(body.data.totalCount, 2);
      assert.strictEqual(body.data.threads.length, 1);
      assert.strictEqual(body.data.threads[0].replies[0].content, 'Nested reply');
    });

    test('POST /api/v1/articles/:articleId/comments should enforce MAX_COMMENT_DEPTH', async () => {
      Article.findById = async () => ({ _id: articleId, status: 'published' });
      Comment.findById = async () => ({
        _id: '6650a2b8e3f4123456789509',
        article: articleId,
        depth: MAX_COMMENT_DEPTH,
        status: 'active'
      });

      const res = await fetch(`${baseUrl}/api/v1/articles/${articleId}/comments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${readerToken}`
        },
        body: JSON.stringify({
          content: 'Too deep reply',
          parentComment: '6650a2b8e3f4123456789509'
        })
      });

      assert.strictEqual(res.status, 400);
    });

    test('DELETE /api/v1/comments/:id should soft-delete when replies exist', async () => {
      const comment = new Comment({
        _id: '6650a2b8e3f4123456789501',
        article: articleId,
        author: readerUser._id,
        content: 'Parent with children'
      });
      comment.save = async () => comment;
      Comment.findById = async () => comment;
      Comment.countDocuments = async () => 2;

      const res = await fetch(`${baseUrl}/api/v1/comments/6650a2b8e3f4123456789501`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${readerToken}` }
      });
      const body = await res.json();

      assert.strictEqual(res.status, 200);
      assert.strictEqual(body.data.softDeleted, true);
      assert.strictEqual(comment.status, 'deleted');
    });
  });

  describe('Moderation Enforcement APIs', () => {
    test('GET /api/v1/moderation/queue should forbid standard user (403)', async () => {
      const res = await fetch(`${baseUrl}/api/v1/moderation/queue`, {
        headers: { Authorization: `Bearer ${readerToken}` }
      });

      assert.strictEqual(res.status, 403);
    });

    test('POST /api/v1/moderation/comments/:id/flag and PATCH /moderation/comments/:id should work for moderator', async () => {
      const comment = new Comment({
        _id: '6650a2b8e3f4123456789501',
        article: articleId,
        author: readerUser._id,
        content: 'Spam link',
        status: 'active'
      });
      comment.save = async () => comment;
      Comment.findById = async () => comment;

      const flagRes = await fetch(
        `${baseUrl}/api/v1/moderation/comments/6650a2b8e3f4123456789501/flag`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${readerToken}`
          },
          body: JSON.stringify({ reason: 'Contains unsolicited spam links' })
        }
      );
      assert.strictEqual(flagRes.status, 200);
      assert.strictEqual(comment.status, 'flagged');

      const hideRes = await fetch(
        `${baseUrl}/api/v1/moderation/comments/6650a2b8e3f4123456789501`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${modToken}`
          },
          body: JSON.stringify({ action: 'hide', note: 'Confirmed spam' })
        }
      );
      const hideBody = await hideRes.json();

      assert.strictEqual(hideRes.status, 200);
      assert.strictEqual(hideBody.data.comment.status, 'hidden');
    });

    test('PATCH /api/v1/moderation/users/:userId/status should allow admin to suspend user', async () => {
      const target = new User({
        _id: readerUser._id,
        name: 'Commenter',
        email: 'commenter@example.com',
        role: 'user',
        accountStatus: 'active'
      });
      target.save = async () => target;

      const origFind = User.findById;
      User.findById = async (id) => {
        if (id === adminUser._id.toString()) return adminUser;
        if (id === readerUser._id.toString()) return target;
        return null;
      };

      const res = await fetch(
        `${baseUrl}/api/v1/moderation/users/${readerUser._id.toString()}/status`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`
          },
          body: JSON.stringify({ accountStatus: 'suspended' })
        }
      );
      const body = await res.json();
      User.findById = origFind;

      assert.strictEqual(res.status, 200);
      assert.strictEqual(body.data.user.accountStatus, 'suspended');
    });
  });
});
