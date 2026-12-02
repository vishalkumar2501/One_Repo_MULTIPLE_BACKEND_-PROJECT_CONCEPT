const Comment = require('../models/comment.model');
const { MAX_COMMENT_DEPTH } = require('../models/comment.model');
const Article = require('../models/article.model');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * GET /api/v1/articles/:articleId/comments
 * Retrieve nested recursive comment threads for a published article.
 */
const getArticleComments = asyncHandler(async (req, res) => {
  const { articleId } = req.params;

  const article = await Article.findById(articleId).select('_id status');
  if (!article || article.status !== 'published') {
    throw ApiError.notFound('Published article not found');
  }

  const flatComments = await Comment.find({ article: articleId })
    .sort({ createdAt: 1 })
    .populate('author', 'name avatar role');

  const threads = Comment.buildCommentTree(flatComments);

  ApiResponse.ok(
    res,
    {
      articleId,
      totalCount: flatComments.length,
      threads
    },
    'Comment threads retrieved successfully'
  );
});

/**
 * POST /api/v1/articles/:articleId/comments
 * Create a top-level comment or nested reply (enforcing MAX_COMMENT_DEPTH).
 */
const createComment = asyncHandler(async (req, res) => {
  const { articleId } = req.params;
  const { content, parentComment } = req.body;

  const article = await Article.findById(articleId);
  if (!article || article.status !== 'published') {
    throw ApiError.notFound('Published article not found');
  }

  let depth = 0;
  let rootComment = null;

  if (parentComment) {
    const parent = await Comment.findById(parentComment);
    if (!parent || parent.article.toString() !== articleId) {
      throw ApiError.notFound('Parent comment not found on this article');
    }
    if (parent.status === 'deleted' || parent.status === 'hidden') {
      throw ApiError.badRequest('Cannot reply to a deleted or hidden comment');
    }
    if (parent.depth >= MAX_COMMENT_DEPTH) {
      throw ApiError.badRequest(`Maximum comment nesting depth (${MAX_COMMENT_DEPTH}) reached`);
    }
    depth = parent.depth + 1;
    rootComment = parent.rootComment || parent._id;
  }

  const comment = await Comment.create({
    article: articleId,
    author: req.user._id,
    content,
    parentComment: parentComment || null,
    rootComment,
    depth
  });

  await Article.findByIdAndUpdate(articleId, { $inc: { commentsCount: 1 } });

  ApiResponse.created(res, { comment }, 'Comment posted successfully');
});

/**
 * GET /api/v1/comments/:id
 * Retrieve a single comment along with its direct replies.
 */
const getCommentById = asyncHandler(async (req, res) => {
  const comment = await Comment.findById(req.params.id).populate('author', 'name avatar role');
  if (!comment) {
    throw ApiError.notFound('Comment not found');
  }

  const replies = await Comment.find({ parentComment: comment._id })
    .sort({ createdAt: 1 })
    .populate('author', 'name avatar role');

  ApiResponse.ok(res, { comment, replies }, 'Comment retrieved successfully');
});

/**
 * PATCH /api/v1/comments/:id
 * Edit an existing comment (author owner only).
 */
const updateComment = asyncHandler(async (req, res) => {
  const comment = await Comment.findById(req.params.id);
  if (!comment) {
    throw ApiError.notFound('Comment not found');
  }

  if (!comment.isOwnedBy(req.user.id)) {
    throw ApiError.forbidden('You can only edit your own comments');
  }

  if (comment.status === 'deleted' || comment.status === 'hidden') {
    throw ApiError.badRequest('Deleted or hidden comments cannot be edited');
  }

  comment.content = req.body.content;
  comment.isEdited = true;
  comment.editedAt = new Date();
  await comment.save();

  ApiResponse.ok(res, { comment }, 'Comment updated successfully');
});

/**
 * DELETE /api/v1/comments/:id
 * Delete a comment (owner, moderator, or admin).
 * Soft-deletes if replies exist to preserve thread hierarchy; hard-deletes leaf comments.
 */
const deleteComment = asyncHandler(async (req, res) => {
  const comment = await Comment.findById(req.params.id);
  if (!comment) {
    throw ApiError.notFound('Comment not found');
  }

  const isPrivileged = ['moderator', 'admin'].includes(req.user.role);
  if (!comment.isOwnedBy(req.user.id) && !isPrivileged) {
    throw ApiError.forbidden('You do not have permission to delete this comment');
  }

  const childCount = await Comment.countDocuments({ parentComment: comment._id });
  if (childCount > 0) {
    comment.status = 'deleted';
    comment.content = '[This comment has been deleted]';
    await comment.save();

    return ApiResponse.ok(
      res,
      { id: comment._id, softDeleted: true },
      'Comment soft-deleted to preserve reply thread'
    );
  }

  await Comment.deleteOne({ _id: comment._id });
  await Article.findByIdAndUpdate(comment.article, { $inc: { commentsCount: -1 } });

  return ApiResponse.ok(res, { id: comment._id, softDeleted: false }, 'Comment deleted successfully');
});

/**
 * POST /api/v1/comments/:id/like
 * Toggle like reaction on an active comment.
 */
const toggleLikeComment = asyncHandler(async (req, res) => {
  const comment = await Comment.findById(req.params.id);
  if (!comment || comment.status === 'deleted' || comment.status === 'hidden') {
    throw ApiError.notFound('Comment not found');
  }

  const { liked, likesCount } = comment.toggleLike(req.user._id);
  await comment.save({ validateModifiedOnly: true });

  ApiResponse.ok(
    res,
    { commentId: comment._id, liked, likesCount },
    liked ? 'Comment liked' : 'Comment unliked'
  );
});

module.exports = {
  getArticleComments,
  createComment,
  getCommentById,
  updateComment,
  deleteComment,
  toggleLikeComment
};
