const Article = require('../models/article.model');
const Comment = require('../models/comment.model');
const User = require('../models/user.model');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * POST /api/v1/moderation/articles/:id/flag
 * Allows any authenticated user to flag a published article for review.
 */
const flagArticle = asyncHandler(async (req, res) => {
  const article = await Article.findById(req.params.id);
  if (!article) {
    throw ApiError.notFound('Article not found');
  }

  article.status = 'flagged';
  article.moderation = {
    ...article.moderation,
    isFlagged: true,
    flagReason: req.body.reason,
    flaggedBy: req.user._id,
    flaggedAt: new Date()
  };

  await article.save();

  ApiResponse.ok(res, { article }, 'Article flagged for moderation review');
});

/**
 * PATCH /api/v1/moderation/articles/:id
 * Moderator or Admin reviews and resolves a flagged article.
 */
const moderateArticle = asyncHandler(async (req, res) => {
  const article = await Article.findById(req.params.id);
  if (!article) {
    throw ApiError.notFound('Article not found');
  }

  const { action, note = '' } = req.body;

  if (action === 'approve') {
    article.status = 'published';
    if (!article.publishedAt) article.publishedAt = new Date();
    article.moderation.isFlagged = false;
  } else if (action === 'flag') {
    article.status = 'flagged';
    article.moderation.isFlagged = true;
  } else if (action === 'archive') {
    article.status = 'archived';
    article.moderation.isFlagged = false;
  }

  article.moderation.moderatedBy = req.user._id;
  article.moderation.moderationNote = note;
  await article.save();

  ApiResponse.ok(res, { article }, `Article moderation action "${action}" applied`);
});

/**
 * POST /api/v1/moderation/comments/:id/flag
 * Allows any authenticated user to flag an inappropriate comment.
 */
const flagComment = asyncHandler(async (req, res) => {
  const comment = await Comment.findById(req.params.id);
  if (!comment || comment.status === 'deleted') {
    throw ApiError.notFound('Comment not found');
  }

  comment.status = 'flagged';
  comment.moderation = {
    ...comment.moderation,
    flagReason: req.body.reason,
    flaggedBy: req.user._id,
    flaggedAt: new Date()
  };

  await comment.save();

  ApiResponse.ok(res, { comment }, 'Comment flagged for moderation review');
});

/**
 * PATCH /api/v1/moderation/comments/:id
 * Moderator or Admin resolves a flagged comment (restore, hide, or delete).
 */
const moderateComment = asyncHandler(async (req, res) => {
  const comment = await Comment.findById(req.params.id);
  if (!comment) {
    throw ApiError.notFound('Comment not found');
  }

  const { action, note = '' } = req.body;

  if (action === 'restore') {
    comment.status = 'active';
  } else if (action === 'hide') {
    comment.status = 'hidden';
  } else if (action === 'delete') {
    comment.status = 'deleted';
    comment.content = '[This comment has been deleted]';
  }

  comment.moderation.moderatedBy = req.user._id;
  comment.moderation.moderationNote = note;
  await comment.save();

  ApiResponse.ok(res, { comment }, `Comment moderation action "${action}" applied`);
});

/**
 * GET /api/v1/moderation/queue
 * Retrieve flagged articles and flagged comments pending moderator review.
 */
const getModerationQueue = asyncHandler(async (_req, res) => {
  const [flaggedArticles, flaggedComments] = await Promise.all([
    Article.find({ status: 'flagged' })
      .sort({ 'moderation.flaggedAt': -1, updatedAt: -1 })
      .populate('author', 'name email'),
    Comment.find({ status: 'flagged' })
      .sort({ 'moderation.flaggedAt': -1, updatedAt: -1 })
      .populate('author', 'name email')
  ]);

  ApiResponse.ok(
    res,
    {
      flaggedArticlesCount: flaggedArticles.length,
      flaggedCommentsCount: flaggedComments.length,
      flaggedArticles,
      flaggedComments
    },
    'Moderation queue retrieved successfully'
  );
});

/**
 * PATCH /api/v1/moderation/users/:userId/status
 * Admin-only endpoint to suspend, activate, or deactivate a user account.
 */
const updateUserAccountStatus = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.userId);
  if (!user) {
    throw ApiError.notFound('User not found');
  }

  if (user._id.toString() === req.user.id) {
    throw ApiError.badRequest('You cannot modify your own account status');
  }

  user.accountStatus = req.body.accountStatus;
  user.isActive = req.body.accountStatus === 'active';
  await user.save({ validateModifiedOnly: true });

  ApiResponse.ok(
    res,
    { user: user.toSafeObject() },
    `User account status updated to "${req.body.accountStatus}"`
  );
});

module.exports = {
  flagArticle,
  moderateArticle,
  flagComment,
  moderateComment,
  getModerationQueue,
  updateUserAccountStatus
};
