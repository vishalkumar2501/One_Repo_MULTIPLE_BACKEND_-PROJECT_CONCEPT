const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const feedService = require('../services/feed.service');

const createComment = asyncHandler(async (req, res) => {
  const comment = await feedService.addTaskComment(
    req.workspace,
    req.user.id,
    req.params.taskId,
    req.body
  );
  ApiResponse.created(res, { comment }, 'Comment posted and broadcast to workspace');
});

const listComments = asyncHandler(async (req, res) => {
  const data = await feedService.listTaskComments(req.workspace, req.params.taskId);
  ApiResponse.ok(res, data, 'Task comments retrieved');
});

module.exports = {
  createComment,
  listComments
};
