const mongoose = require('mongoose');

const MAX_COMMENT_DEPTH = 5;
const COMMENT_STATUSES = Object.freeze(['active', 'flagged', 'hidden', 'deleted']);

/**
 * Nested Comment Schema supporting hierarchical parent-child threads,
 * bounded reply depth, soft deletion, reactions, and moderation state.
 */
const commentSchema = new mongoose.Schema(
  {
    article: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Article',
      required: [true, 'Article reference is required']
    },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Comment author is required']
    },
    content: {
      type: String,
      required: [true, 'Comment content is required'],
      trim: true,
      minlength: [1, 'Comment cannot be empty'],
      maxlength: [2000, 'Comment cannot exceed 2000 characters']
    },
    parentComment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Comment',
      default: null
    },
    rootComment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Comment',
      default: null
    },
    depth: {
      type: Number,
      default: 0,
      min: [0, 'Depth cannot be negative'],
      max: [MAX_COMMENT_DEPTH, `Reply depth cannot exceed ${MAX_COMMENT_DEPTH} levels`]
    },
    status: {
      type: String,
      enum: {
        values: COMMENT_STATUSES,
        message: 'Status must be one of: active, flagged, hidden, deleted'
      },
      default: 'active'
    },
    isEdited: {
      type: Boolean,
      default: false
    },
    editedAt: {
      type: Date,
      default: null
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
    moderation: {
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

commentSchema.index({ article: 1, parentComment: 1, createdAt: 1 });
commentSchema.index({ article: 1, status: 1, createdAt: -1 });
commentSchema.index({ rootComment: 1, createdAt: 1 });
commentSchema.index({ author: 1, createdAt: -1 });

commentSchema.pre('save', function () {
  if (Array.isArray(this.likes)) {
    this.likesCount = this.likes.length;
  }
});

// ── Instance Methods ────────────────────────────────────────────────────────

/**
 * Checks whether the given userId authored this comment.
 *
 * @param {string|mongoose.Types.ObjectId} userId
 * @returns {boolean}
 */
commentSchema.methods.isOwnedBy = function (userId) {
  if (!userId || !this.author) return false;
  const authorId = this.author._id ? this.author._id.toString() : this.author.toString();
  return authorId === userId.toString();
};

/**
 * Toggles a user's like on this comment.
 *
 * @param {string|mongoose.Types.ObjectId} userId
 * @returns {{ liked: boolean, likesCount: number }}
 */
commentSchema.methods.toggleLike = function (userId) {
  const list = Array.isArray(this.likes) ? this.likes : [];
  const uid = userId.toString();
  const idx = list.findIndex((id) => id.toString() === uid);

  let liked;
  if (idx >= 0) {
    list.splice(idx, 1);
    liked = false;
  } else {
    list.push(userId);
    liked = true;
  }

  this.likes = list;
  this.likesCount = list.length;
  return { liked, likesCount: list.length };
};

// ── Static Methods ──────────────────────────────────────────────────────────

/**
 * Transforms a flat array of comment documents/objects into a nested
 * recursive tree structure (`replies: [...]`) in O(n) time.
 * Masks content for `deleted` or `hidden` comments while preserving thread continuity.
 *
 * @param {Array<Object>} flatComments
 * @returns {Array<Object>} Top-level comment nodes with nested `replies`
 */
commentSchema.statics.buildCommentTree = function (flatComments) {
  if (!Array.isArray(flatComments) || flatComments.length === 0) {
    return [];
  }

  const nodeMap = new Map();
  const roots = [];

  for (const raw of flatComments) {
    const obj = typeof raw.toObject === 'function' ? raw.toObject() : { ...raw };
    if (obj.status === 'deleted') {
      obj.content = '[This comment has been deleted]';
    } else if (obj.status === 'hidden') {
      obj.content = '[This comment was hidden by a moderator]';
    }
    obj.replies = [];
    nodeMap.set(obj._id.toString(), obj);
  }

  for (const node of nodeMap.values()) {
    const parentId = node.parentComment ? node.parentComment.toString() : null;
    if (parentId && nodeMap.has(parentId)) {
      nodeMap.get(parentId).replies.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
};

const Comment = mongoose.model('Comment', commentSchema);

module.exports = Comment;
module.exports.MAX_COMMENT_DEPTH = MAX_COMMENT_DEPTH;
module.exports.COMMENT_STATUSES = COMMENT_STATUSES;
