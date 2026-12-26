const express = require('express');
const { createComment, listComments } = require('../controllers/comment.controller');
const { authenticate } = require('../middleware/auth');
const { requireWorkspace } = require('../middleware/workspaceAccess');
const validate = require('../middleware/validate');
const { createCommentSchema } = require('../validations/collab.validation');

const router = express.Router();

router.use(authenticate);

router.post('/tasks/:taskId', requireWorkspace('editor'), validate(createCommentSchema), createComment);
router.get('/tasks/:taskId', requireWorkspace('viewer'), listComments);

module.exports = router;
