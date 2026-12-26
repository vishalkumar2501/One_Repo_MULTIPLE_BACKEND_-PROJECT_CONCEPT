const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const feedService = require('../services/feed.service');

const getActivityFeed = asyncHandler(async (req, res) => {
  const data = await feedService.getActivityFeed(req.workspace, req.query);
  ApiResponse.ok(res, data, 'Workspace activity feed retrieved');
});

const getAnalytics = asyncHandler(async (req, res) => {
  const analytics = await feedService.getWorkspaceAnalytics(req.workspace);
  ApiResponse.ok(res, analytics, 'Workspace Kanban analytics retrieved');
});

module.exports = {
  getActivityFeed,
  getAnalytics
};
