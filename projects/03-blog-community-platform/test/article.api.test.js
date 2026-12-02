const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const Article = require('../src/models/article.model');
const Category = require('../src/models/category.model');
const Tag = require('../src/models/tag.model');
const { generateToken } = require('../src/utils/token');

describe('Project 03 - Article, Publishing, Search & Engagement API Tests', () => {
  let server;
  let baseUrl;

  const authorUser = new User({
    _id: '6650a2b8e3f41234567890b1',
    name: 'Alice Author',
    email: 'alice@example.com',
    role: 'author',
    accountStatus: 'active'
  });

  const otherAuthor = new User({
    _id: '6650a2b8e3f41234567890b2',
    name: 'Bob Author',
    email: 'bob@example.com',
    role: 'author',
    accountStatus: 'active'
  });

  const readerUser = new User({
    _id: '6650a2b8e3f41234567890b3',
    name: 'Charlie Reader',
    email: 'charlie@example.com',
    role: 'user',
    accountStatus: 'active'
  });

  const authorToken = generateToken({ id: authorUser._id.toString(), role: 'author' });
  const otherAuthorToken = generateToken({ id: otherAuthor._id.toString(), role: 'author' });
  const readerToken = generateToken({ id: readerUser._id.toString(), role: 'user' });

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
      UserFindByIdAndUpdate: User.findByIdAndUpdate,
      CategoryFindByIdAndUpdate: Category.findByIdAndUpdate,
      TagUpdateMany: Tag.updateMany,
      ArticleExists: Article.exists,
      ArticleCreate: Article.create,
      ArticleFind: Article.find,
      ArticleCount: Article.countDocuments,
      ArticleFindById: Article.findById,
      ArticleFindByIdOrSlug: Article.findByIdOrSlug,
      ArticleDeleteOne: Article.deleteOne,
      ArticleSearch: Article.searchArticles
    };

    User.findById = async (id) => {
      if (id === authorUser._id.toString()) return authorUser;
      if (id === otherAuthor._id.toString()) return otherAuthor;
      if (id === readerUser._id.toString()) return readerUser;
      return null;
    };
    User.findByIdAndUpdate = async () => null;
    Category.findByIdAndUpdate = async () => null;
    Tag.updateMany = async () => null;
  });

  afterEach(() => {
    User.findById = originals.UserFindById;
    User.findByIdAndUpdate = originals.UserFindByIdAndUpdate;
    Category.findByIdAndUpdate = originals.CategoryFindByIdAndUpdate;
    Tag.updateMany = originals.TagUpdateMany;
    Article.exists = originals.ArticleExists;
    Article.create = originals.ArticleCreate;
    Article.find = originals.ArticleFind;
    Article.countDocuments = originals.ArticleCount;
    Article.findById = originals.ArticleFindById;
    Article.findByIdOrSlug = originals.ArticleFindByIdOrSlug;
    Article.deleteOne = originals.ArticleDeleteOne;
    Article.searchArticles = originals.ArticleSearch;
  });

  describe('Article Model Schema & Methods', () => {
    test('should auto-compute readingTime, slug, and excerpt on validate', async () => {
      const content = Array(420).fill('express').join(' ');
      const article = new Article({
        title: 'Mastering Express Middleware Patterns',
        content,
        author: authorUser._id
      });

      await article.validate();
      assert.strictEqual(article.slug, 'mastering-express-middleware-patterns');
      assert.strictEqual(article.readingTime, 3);
      assert.ok(article.excerpt.endsWith('...'));
      assert.strictEqual(article.status, 'draft');
    });

    test('toggleReaction should add and remove likes accurately', () => {
      const article = new Article({
        title: 'Reaction Test Article',
        content: 'Some sufficiently long content for validation check.',
        author: authorUser._id
      });

      const first = article.toggleReaction('likes', readerUser._id);
      assert.strictEqual(first.active, true);
      assert.strictEqual(first.count, 1);

      const second = article.toggleReaction('likes', readerUser._id);
      assert.strictEqual(second.active, false);
      assert.strictEqual(second.count, 0);
    });
  });

  describe('Article CRUD, Publishing & Ownership APIs', () => {
    test('POST /api/v1/articles should forbid basic user role (403)', async () => {
      const res = await fetch(`${baseUrl}/api/v1/articles`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${readerToken}`
        },
        body: JSON.stringify({
          title: 'Unauthorized Post',
          content: 'This content has enough characters to pass validation.'
        })
      });

      assert.strictEqual(res.status, 403);
    });

    test('POST /api/v1/articles should create article with unique SEO slug (201)', async () => {
      Article.exists = async ({ slug }) => (slug === 'node-streams-guide' ? { _id: '1' } : null);
      Article.create = async (payload) => new Article({ _id: '6650a2b8e3f4123456789301', ...payload });

      const res = await fetch(`${baseUrl}/api/v1/articles`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authorToken}`
        },
        body: JSON.stringify({
          title: 'Node Streams Guide',
          content: 'Deep dive into readable, writable, and transform streams in Node.js.'
        })
      });
      const body = await res.json();

      assert.strictEqual(res.status, 201);
      assert.strictEqual(body.data.article.slug, 'node-streams-guide-2');
      assert.strictEqual(body.data.article.status, 'draft');
    });

    test('PATCH /api/v1/articles/:id should forbid non-owner author (403)', async () => {
      Article.findById = async () =>
        new Article({
          _id: '6650a2b8e3f4123456789301',
          title: 'Owned Article',
          content: 'Sufficient content for validation rules to pass cleanly.',
          author: authorUser._id
        });

      const res = await fetch(`${baseUrl}/api/v1/articles/6650a2b8e3f4123456789301`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${otherAuthorToken}`
        },
        body: JSON.stringify({ title: 'Hijacked Title' })
      });

      assert.strictEqual(res.status, 403);
    });

    test('PATCH /api/v1/articles/:id/publish should publish draft article', async () => {
      const article = new Article({
        _id: '6650a2b8e3f4123456789301',
        title: 'Publishable Post',
        content: 'Sufficient content for validation rules to pass cleanly.',
        author: authorUser._id,
        status: 'draft'
      });
      article.save = async () => article;
      Article.findById = async () => article;

      const res = await fetch(`${baseUrl}/api/v1/articles/6650a2b8e3f4123456789301/publish`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${authorToken}` }
      });
      const body = await res.json();

      assert.strictEqual(res.status, 200);
      assert.strictEqual(body.data.article.status, 'published');
      assert.ok(body.data.article.publishedAt);
    });

    test('GET /api/v1/articles/:idOrSlug should increment views for published article', async () => {
      const article = new Article({
        _id: '6650a2b8e3f4123456789301',
        title: 'Public Post',
        content: 'Sufficient content for validation rules to pass cleanly.',
        author: authorUser._id,
        status: 'published',
        viewsCount: 10
      });
      article.save = async () => article;

      Article.findByIdOrSlug = () => ({
        populate: () => ({
          populate: () => ({
            populate: async () => article
          })
        })
      });

      const res = await fetch(`${baseUrl}/api/v1/articles/public-post`);
      const body = await res.json();

      assert.strictEqual(res.status, 200);
      assert.strictEqual(body.data.article.viewsCount, 11);
    });
  });

  describe('Full-Text Search & Reactions APIs', () => {
    test('GET /api/v1/articles/search should require query parameter q (400)', async () => {
      const res = await fetch(`${baseUrl}/api/v1/articles/search`);
      assert.strictEqual(res.status, 400);
    });

    test('GET /api/v1/articles/search should return matching articles', async () => {
      Article.searchArticles = async ({ q }) => ({
        articles: [
          new Article({
            _id: '6650a2b8e3f4123456789301',
            title: `Search result for ${q}`,
            content: 'Full text search with MongoDB textScore weighting.',
            author: authorUser._id,
            status: 'published'
          })
        ],
        total: 1,
        page: 1,
        limit: 10
      });

      const res = await fetch(`${baseUrl}/api/v1/articles/search?q=mongodb`);
      const body = await res.json();

      assert.strictEqual(res.status, 200);
      assert.strictEqual(body.data.query, 'mongodb');
      assert.strictEqual(body.data.articles.length, 1);
    });

    test('POST /api/v1/articles/:id/like and /bookmark should toggle engagement counts', async () => {
      const article = new Article({
        _id: '6650a2b8e3f4123456789301',
        title: 'Engaging Post',
        content: 'Sufficient content for validation rules to pass cleanly.',
        author: authorUser._id,
        status: 'published'
      });
      article.save = async () => article;
      Article.findById = async () => article;

      const likeRes = await fetch(`${baseUrl}/api/v1/articles/6650a2b8e3f4123456789301/like`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${readerToken}` }
      });
      const likeBody = await likeRes.json();

      assert.strictEqual(likeRes.status, 200);
      assert.strictEqual(likeBody.data.liked, true);
      assert.strictEqual(likeBody.data.likesCount, 1);

      const bookmarkRes = await fetch(
        `${baseUrl}/api/v1/articles/6650a2b8e3f4123456789301/bookmark`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${readerToken}` }
        }
      );
      const bookmarkBody = await bookmarkRes.json();

      assert.strictEqual(bookmarkRes.status, 200);
      assert.strictEqual(bookmarkBody.data.bookmarked, true);
      assert.strictEqual(bookmarkBody.data.bookmarksCount, 1);
    });
  });
});
