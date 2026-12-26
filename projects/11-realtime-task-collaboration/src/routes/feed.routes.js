const express = require('express');
const { getActivityFeed, getAnalytics } = require('../controllers/feed.controller');
const { authenticate } = require('../middleware/auth');
const { requireWorkspace } = require('../middleware/workspaceAccess');
const validate = require('../middleware/validate');
const { feedQuerySchema } = require('../validations/collab.validation');

const router = express.Router();

router.use(authenticate);

router.get('/', requireWorkspace('viewer'), validate(feedQuerySchema), getActivityFeed);
router.get('/analytics', requireWorkspace('viewer'), getAnalytics);

module.exports = router;
