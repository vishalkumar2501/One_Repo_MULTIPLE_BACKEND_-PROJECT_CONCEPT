const Workspace = require('../models/workspace.model');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * Resolves the workspace from `:workspaceId`, `X-Workspace-Id` header,
 * or query/body `workspaceId`, verifies membership, and enforces minimum workspace role.
 */
const requireWorkspace = (minRole = 'viewer') =>
  asyncHandler(async (req, _res, next) => {
    if (!req.user) {
      throw ApiError.unauthorized('Authentication required');
    }

    const workspaceId =
      req.params.workspaceId ||
      req.headers['x-workspace-id'] ||
      req.query.workspaceId ||
      (req.body && req.body.workspaceId);

    if (!workspaceId) {
      throw ApiError.badRequest('Workspace context required (workspaceId or X-Workspace-Id)');
    }

    const workspace = await Workspace.findById(workspaceId);
    if (!workspace || workspace.isArchived) {
      throw ApiError.notFound('Workspace not found or archived');
    }

    if (req.user.role !== 'admin') {
      const memberRole = workspace.getMemberRole(req.user.id);
      if (!memberRole) {
        throw ApiError.forbidden('Workspace access denied: you are not a member of this workspace');
      }
      if (!workspace.hasMinRole(req.user.id, minRole)) {
        throw ApiError.forbidden(`Insufficient workspace permissions. Minimum role: ${minRole}`);
      }
      req.workspaceRole = memberRole;
    } else {
      req.workspaceRole = 'owner';
    }

    req.workspace = workspace;
    next();
  });

module.exports = {
  requireWorkspace
};
