const express = require('express');
const { createTask, listTasks, updateTask, moveTask } = require('../controllers/task.controller');
const { authenticate } = require('../middleware/auth');
const { requireWorkspace } = require('../middleware/workspaceAccess');
const validate = require('../middleware/validate');
const {
  createTaskSchema,
  updateTaskSchema,
  moveTaskSchema
} = require('../validations/collab.validation');

const router = express.Router();

router.use(authenticate);

router.post('/', requireWorkspace('editor'), validate(createTaskSchema), createTask);
router.get('/', requireWorkspace('viewer'), listTasks);
router.patch('/:id', requireWorkspace('editor'), validate(updateTaskSchema), updateTask);
router.patch('/:id/move', requireWorkspace('editor'), validate(moveTaskSchema), moveTask);

module.exports = router;
