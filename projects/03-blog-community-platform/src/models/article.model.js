const mongoose = require('mongoose');
const { slugify, calculateReadingTime } = require('../utils/slugify');

const ARTICLE_STATUSES = Object.freeze(['draft', 'published', 'archived', 'flagged']);

/**
 * Article Schema for the Blog & Community Platform.
 * Supports SEO slugs, automatic reading time computation,
 * publication workflows, full-text search weighting, and community reactions.
 */
const articleSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Article title is required'],
      trim: true,
      minlength: [5, 'Title must be at least 5 characters long'],
      maxlength: [160, 'Title cannot exceed 160 characters']
    },
    slug: {
      type: String,
      required: [true, 'Article slug is required'],
      unique: true,
      lowercase: true,
      trim: true
    },
    excerpt: {
      type: String,
      trim: true,
      maxlength: [400, 'Excerpt cannot exceed 400 characters'],
      default: ''
    },
    content: {
      type: String,
      required: [true, 'Article content is required'],
      minlength: [20, 'Content must be at least 20 characters long']
    },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Article author is required']
    },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      default: null
    },
    tags: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Tag'
      }
    ],
    coverImage: {
      type: String,
      trim: true,
      default: ''
    },
    status: {
      type: String,
      enum: {
        values: ARTICLE_STATUSES,
        message: 'Status must be one of: draft, published, archived, flagged'
      },
      default: 'draft'
    },
    publishedAt: {
      type: Date,
      default: null
    },
    readingTime: {
      type: Number,
      default: 1,
      min: 1
    },

    // ── Engagement & Telemetry ─────────────────────────────────────────────
    viewsCount: {
      type: Number,
      default: 0,
      min: 0
    },
    likes: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
      }
    ],
    likesCount: {
      type: Number,
      default: 0,
      min: 0
    },
    bookmarks: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
      }
    ],
    bookmarksCount: {
      type: Number,
      default: 0,
      min: 0
    },
    commentsCount: {
      type: Number,
      default: 0,
      min: 0
    },

    // ── Moderation Metadata ────────────────────────────────────────────────
    moderation: {
      isFlagged: { type: Boolean, default: false },
      flagReason: { type: String, trim: true, default: '' },
      flaggedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      flaggedAt: { type: Date, default: null },
      moderatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      moderationNote: { type: String, trim: true, default: '' }
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      }
    },
    toObject: {
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      }
    }
  }
);

// ── Indexes ─────────────────────────────────────────────────────────────────

// Weighted full-text search index across title and content
articleSchema.index(
  { title: 'text', excerpt: 'text', content: 'text' },
  {
    weights: { title: 10, excerpt: 5, content: 1 },
    name: 'article_fulltext_idx'
  }
);

// Compound indexes for common feed, author, taxonomy, and trending queries
articleSchema.index({ status: 1, publishedAt: -1 });
articleSchema.index({ author: 1, status: 1, createdAt: -1 });
articleSchema.index({ category: 1, status: 1, publishedAt: -1 });
articleSchema.index({ tags: 1, status: 1 });
articleSchema.index({ likesCount: -1, viewsCount: -1 });

// ── Pre-validate & Pre-save Hooks ───────────────────────────────────────────

articleSchema.pre('validate', function () {
  if (this.title && !this.slug) {
    this.slug = slugify(this.title);
  }
  if (this.content) {
    this.readingTime = calculateReadingTime(this.content);
    if (!this.excerpt) {
      const plain = this.content.replace(/[#*_`>\[\]]/g, '').trim();
      this.excerpt = plain.length > 200 ? `${plain.slice(0, 197)}...` : plain;
    }
  }
});

articleSchema.pre('save', function () {
  if (this.status === 'published' && !this.publishedAt) {
    this.publishedAt = new Date();
  }
  if (Array.isArray(this.likes)) {
    this.likesCount = this.likes.length;
  }
  if (Array.isArray(this.bookmarks)) {
    this.bookmarksCount = this.bookmarks.length;
  }
});

// ── Instance Methods ────────────────────────────────────────────────────────

/**
 * Checks whether the given userId owns this article.
 *
 * @param {string|mongoose.Types.ObjectId} userId
 * @returns {boolean}
 */
articleSchema.methods.isOwnedBy = function (userId) {
  if (!userId || !this.author) return false;
  const authorId = this.author._id ? this.author._id.toString() : this.author.toString();
  return authorId === userId.toString();
};

/**
 * Transitions article status to published and records publishedAt timestamp.
 */
articleSchema.methods.publish = function () {
  this.status = 'published';
  if (!this.publishedAt) {
    this.publishedAt = new Date();
  }
  return this;
};

/**
 * Transitions article status to archived.
 */
articleSchema.methods.archive = function () {
  this.status = 'archived';
  return this;
};

/**
 * Toggles a user's reaction ('likes' or 'bookmarks') and keeps count in sync.
 *
 * @param {'likes'|'bookmarks'} field
 * @param {string|mongoose.Types.ObjectId} userId
 * @returns {{ active: boolean, count: number }}
 */
articleSchema.methods.toggleReaction = function (field, userId) {
  const list = Array.isArray(this[field]) ? this[field] : [];
  const uid = userId.toString();
  const existingIdx = list.findIndex((id) => id.toString() === uid);

  let active;
  if (existingIdx >= 0) {
    list.splice(existingIdx, 1);
    active = false;
  } else {
    list.push(userId);
    active = true;
  }

  this[field] = list;
  const countField = `${field}Count`;
  this[countField] = list.length;

  return { active, count: list.length };
};

// ── Static Methods ──────────────────────────────────────────────────────────

/**
 * Find an article by MongoDB ObjectId or SEO slug.
 *
 * @param {string} idOrSlug
 * @returns {Query}
 */
articleSchema.statics.findByIdOrSlug = function (idOrSlug) {
  if (!idOrSlug || typeof idOrSlug !== 'string') {
    return null;
  }
  if (mongoose.Types.ObjectId.isValid(idOrSlug)) {
    return this.findById(idOrSlug);
  }
  return this.findOne({ slug: idOrSlug.toLowerCase().trim() });
};

/**
 * Executes a full-text search across published articles with score projection,
 * multi-faceted taxonomy/author filtering, and pagination.
 *
 * @param {Object} params
 * @returns {Promise<{ articles: Array, total: number, page: number, limit: number }>}
 */
articleSchema.statics.searchArticles = async function ({
  q,
  category,
  tag,
  author,
  status = 'published',
  page = 1,
  limit = 10
}) {
  const filter = { status };
  if (q) {
    filter.$text = { $search: q };
  }
  if (category) filter.category = category;
  if (tag) filter.tags = tag;
  if (author) filter.author = author;

  const skip = (page - 1) * limit;
  const projection = q ? { score: { $meta: 'textScore' } } : {};
  const sort = q ? { score: { $meta: 'textScore' }, publishedAt: -1 } : { publishedAt: -1 };

  const [articles, total] = await Promise.all([
    this.find(filter, projection)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('author', 'name avatar bio')
      .populate('category', 'name slug color')
      .populate('tags', 'name slug'),
    this.countDocuments(filter)
  ]);

  return { articles, total, page, limit };
};

const Article = mongoose.model('Article', articleSchema);

module.exports = Article;
module.exports.ARTICLE_STATUSES = ARTICLE_STATUSES;
