const Task = require('../models/task.model');
const Comment = require('../models/comment.model');
const ActivityLog = require('../models/activityLog.model');
const ApiError = require('../utils/apiError');
const { recordActivityAndBroadcast } = require('./collab.service');
const { extractMentions } = require('../utils/lexorank');
const { buildPagination } = require('../utils/queryHelpers');

async function addTaskComment(workspace, userId, taskId, payload) {
  const task = await Task.findOne({ _id: taskId, workspaceId: workspace._id });
  if (!task) {
    throw ApiError.notFound('Task not found in this workspace');
  }

  if (payload.parentCommentId) {
    const parent = await Comment.findOne({
      _id: payload.parentCommentId,
      taskId: task._id
    });
    if (!parent) {
      throw ApiError.notFound('Parent comment not found on this task');
    }
  }

  const mentions = extractMentions(payload.body);
  const comment = await Comment.create({
    workspaceId: workspace._id,
    taskId: task._id,
    authorId: userId,
    parentCommentId: payload.parentCommentId || null,
    body: payload.body,
    mentions
  });

  await recordActivityAndBroadcast({
    workspaceId: workspace._id,
    boardId: task.boardId,
    taskId: task._id,
    actorId: userId,
    action: 'comment.created',
    summary: `Commented on ${task.taskKey}${mentions.length ? ` (mentioned ${mentions.map((m) => `@${m}`).join(', ')})` : ''}`,
    changes: { commentId: comment._id, mentions },
    eventType: 'comment.created',
    eventPayload: { comment, mentions, taskKey: task.taskKey }
  });

  return comment;
}

async function listTaskComments(workspace, taskId) {
  const task = await Task.findOne({ _id: taskId, workspaceId: workspace._id });
  if (!task) {
    throw ApiError.notFound('Task not found in this workspace');
  }

  const comments = await Comment.find({ taskId: task._id, workspaceId: workspace._id }).sort({
    createdAt: 1
  });
  return { taskId: task._id, comments, count: comments.length };
}

async function getActivityFeed(workspace, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 25));
  const filter = { workspaceId: workspace._id };
  if (query.taskId) filter.taskId = query.taskId;
  if (query.action) filter.action = query.action;

  const [activities, total] = await Promise.all([
    ActivityLog.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    ActivityLog.countDocuments(filter)
  ]);

  return {
    activities,
    pagination: buildPagination(total, page, limit)
  };
}

async function getWorkspaceAnalytics(workspace) {
  const [taskAgg, activityCount] = await Promise.all([
    Task.aggregate([
      { $match: { workspaceId: workspace._id } },
      {
        $facet: {
          byColumn: [{ $group: { _id: '$columnId', count: { $sum: 1 } } }],
          byPriority: [{ $group: { _id: '$priority', count: { $sum: 1 } } }],
          completionSummary: [
            {
              $group: {
                _id: null,
                totalTasks: { $sum: 1 },
                completedTasks: {
                  $sum: { $cond: [{ $ne: ['$completedAt', null] }, 1, 0] }
                }
              }
            }
          ]
        }
      }
    ]),
    ActivityLog.countDocuments({ workspaceId: workspace._id })
  ]);

  const facet = taskAgg[0] || { byColumn: [], byPriority: [], completionSummary: [] };
  const summary = facet.completionSummary[0] || { totalTasks: 0, completedTasks: 0 };

  return {
    workspaceId: workspace._id,
    totalTasks: summary.totalTasks,
    completedTasks: summary.completedTasks,
    completionRatePct:
      summary.totalTasks > 0
        ? Math.round((summary.completedTasks / summary.totalTasks) * 100)
        : 0,
    totalActivityEvents: activityCount,
    byColumn: facet.byColumn,
    byPriority: facet.byPriority
  };
}

module.exports = {
  addTaskComment,
  listTaskComments,
  getActivityFeed,
  getWorkspaceAnalytics
};
