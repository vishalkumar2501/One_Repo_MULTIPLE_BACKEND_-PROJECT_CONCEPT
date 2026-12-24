const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const notificationService = require('../services/notification.service');

const sendNotification = asyncHandler(async (req, res) => {
  const ownerId = req.gatewayPrincipal.ownerId;
  const notification = await notificationService.dispatchNotification(ownerId, req.body);

  const statusCode = notification.status === 'failed' ? 502 : 201;
  const message =
    notification.status === 'fallback_sent'
      ? `Primary channel failed; delivered via fallback '${notification.deliveredChannel}'`
      : notification.status === 'sent'
        ? `Notification delivered via '${notification.deliveredChannel}'`
        : 'All notification delivery channels failed';

  ApiResponse.success(res, { notification }, message, statusCode);
});

const listNotifications = asyncHandler(async (req, res) => {
  const data = await notificationService.listNotifications(req.user.id, req.user.role, req.query);
  ApiResponse.ok(res, data, 'Notifications retrieved');
});

const getAnalytics = asyncHandler(async (req, res) => {
  const analytics = await notificationService.getGatewayAnalytics(req.user.id, req.user.role);
  ApiResponse.ok(res, analytics, 'Gateway & notification analytics retrieved');
});

module.exports = {
  sendNotification,
  listNotifications,
  getAnalytics
};
