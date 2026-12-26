const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const collabService = require('../services/collab.service');

const createTask = asyncHandler(async (req, res) => {
  const task = await collabService.createTask(req.workspace, req.user.id, req.body);
  ApiResponse.created(res, { task }, 'Task created and broadcast to workspace');
});

const listTasks = asyncHandler(async (req, res) => {
  const data = await collabService.listTasks(req.workspace, req.query);
  ApiResponse.ok(res, data, 'Tasks retrieved');
});

const updateTask = asyncHandler(async (req, res) => {
  const task = await collabService.updateTask(req.workspace, req.user.id, req.params.id, req.body);
  ApiResponse.ok(res, { task }, 'Task updated');
});

const moveTask = asyncHandler(async (req, res) => {
  const result = await collabService.moveTask(req.workspace, req.user.id, req.params.id, req.body);
  ApiResponse.ok(res, result, 'Task moved on Kanban board');
});

module.exports = {
  createTask,
  listTasks,
  updateTask,
  moveTask
};
