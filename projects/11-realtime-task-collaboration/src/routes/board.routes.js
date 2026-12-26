const express = require('express');
const { createBoard, listBoards, updateColumn } = require('../controllers/board.controller');
const { authenticate } = require('../middleware/auth');
const { requireWorkspace } = require('../middleware/workspaceAccess');
const validate = require('../middleware/validate');
const { createBoardSchema, updateColumnWipSchema } = require('../validations/collab.validation');

const router = express.Router();

router.use(authenticate);

router.post('/', requireWorkspace('maintainer'), validate(createBoardSchema), createBoard);
router.get('/', requireWorkspace('viewer'), listBoards);
router.patch(
  '/:boardId/columns/:columnId',
  requireWorkspace('maintainer'),
  validate(updateColumnWipSchema),
  updateColumn
);

module.exports = router;
