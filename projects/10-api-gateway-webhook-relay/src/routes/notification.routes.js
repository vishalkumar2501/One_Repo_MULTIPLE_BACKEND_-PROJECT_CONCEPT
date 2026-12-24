const express = require('express');
const {
  sendNotification,
  listNotifications,
  getAnalytics
} = require('../controllers/notification.controller');
const { authenticate, authenticateGateway, requireMinRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  dispatchNotificationSchema,
  listNotificationsQuerySchema
} = require('../validations/relay.validation');

const router = express.Router();

router.post('/send', authenticateGateway('notify:send'), validate(dispatchNotificationSchema), sendNotification);
router.get('/analytics/overview', authenticate, requireMinRole('viewer'), getAnalytics);
router.get('/', authenticate, validate(listNotificationsQuerySchema), listNotifications);

module.exports = router;
