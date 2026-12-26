const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const collabService = require('../services/collab.service');

const createWorkspace = asyncHandler(async (req, res) => {
  const workspace = await collabService.createWorkspace(req.user.id, req.body);
  ApiResponse.created(res, { workspace }, 'Workspace created successfully');
});

const listMyWorkspaces = asyncHandler(async (req, res) => {
  const workspaces = await collabService.listUserWorkspaces(req.user.id);
  ApiResponse.ok(res, { workspaces, count: workspaces.length }, 'Workspaces retrieved');
});

const getWorkspace = asyncHandler(async (req, res) => {
  ApiResponse.ok(
    res,
    { workspace: req.workspace, yourWorkspaceRole: req.workspaceRole },
    'Workspace details retrieved'
  );
});

const addMember = asyncHandler(async (req, res) => {
  const workspace = await collabService.addWorkspaceMember(req.workspace, req.user.id, req.body);
  ApiResponse.ok(res, { workspace }, 'Workspace member updated');
});

module.exports = {
  createWorkspace,
  listMyWorkspaces,
  getWorkspace,
  addMember
};
