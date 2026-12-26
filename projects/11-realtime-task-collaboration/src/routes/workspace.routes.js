const express = require('express');
const {
  createWorkspace,
  listMyWorkspaces,
  getWorkspace,
  addMember
} = require('../controllers/workspace.controller');
const {
  streamWorkspaceEvents,
  getRecentStreamEvents
} = require('../controllers/stream.controller');
const { authenticate } = require('../middleware/auth');
const { requireWorkspace } = require('../middleware/workspaceAccess');
const validate = require('../middleware/validate');
const {
  createWorkspaceSchema,
  addWorkspaceMemberSchema
} = require('../validations/collab.validation');

const router = express.Router();

router.use(authenticate);

router.post('/', validate(createWorkspaceSchema), createWorkspace);
router.get('/', listMyWorkspaces);
router.get('/:workspaceId', requireWorkspace('viewer'), getWorkspace);
router.post(
  '/:workspaceId/members',
  requireWorkspace('maintainer'),
  validate(addWorkspaceMemberSchema),
  addMember
);
router.get('/:workspaceId/events', requireWorkspace('viewer'), streamWorkspaceEvents);
router.get('/:workspaceId/events/recent', requireWorkspace('viewer'), getRecentStreamEvents);

module.exports = router;
