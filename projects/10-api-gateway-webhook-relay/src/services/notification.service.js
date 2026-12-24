const Notification = require('../models/notification.model');
const RelayDelivery = require('../models/relayDelivery.model');
const { channelDispatcher } = require('../utils/channelDispatcher');
const { gatewayRateLimiter } = require('../utils/rateLimiter');
const { gatewayCircuitBreaker } = require('../utils/circuitBreaker');
const { webhookRelayQueue } = require('../utils/relayQueue');
const { buildPagination } = require('../utils/queryHelpers');

async function dispatchNotification(ownerId, payload) {
  const result = await channelDispatcher.dispatchWithFallback({
    primaryChannel: payload.channel,
    fallbackChannels: payload.fallbackChannels || [],
    recipient: payload.recipient,
    subject: payload.subject || '',
    message: payload.message,
    metadata: payload.metadata || {}
  });

  const notification = await Notification.create({
    ownerId,
    recipient: payload.recipient,
    channel: payload.channel,
    fallbackChannels: payload.fallbackChannels || [],
    deliveredChannel: result.deliveredChannel,
    priority: payload.priority || 'normal',
    subject: payload.subject || '',
    message: payload.message,
    status: result.status,
    attempts: result.attempts,
    metadata: payload.metadata || {},
    sentAt: result.deliveredChannel ? new Date() : null
  });

  return notification;
}

async function listNotifications(ownerId, role, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const filter = ['ops_manager', 'admin'].includes(role) ? {} : { ownerId };
  if (query.channel) filter.channel = query.channel;
  if (query.status) filter.status = query.status;

  const [notifications, total] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Notification.countDocuments(filter)
  ]);

  return {
    notifications,
    pagination: buildPagination(total, page, limit)
  };
}

async function getGatewayAnalytics(ownerId, role) {
  const matchStage = ['ops_manager', 'admin'].includes(role) ? {} : { ownerId };

  const [relayAgg, notifyAgg] = await Promise.all([
    RelayDelivery.aggregate([
      { $match: matchStage },
      {
        $facet: {
          byStatus: [
            {
              $group: {
                _id: '$status',
                count: { $sum: 1 },
                avgAttempts: { $avg: '$attempts' }
              }
            }
          ],
          topEventTypes: [
            { $group: { _id: '$eventType', count: { $sum: 1 } } },
            { $sort: { count: -1 } },
            { $limit: 5 }
          ]
        }
      }
    ]),
    Notification.aggregate([
      { $match: matchStage },
      {
        $facet: {
          byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
          byDeliveredChannel: [
            { $match: { deliveredChannel: { $ne: null } } },
            { $group: { _id: '$deliveredChannel', count: { $sum: 1 } } }
          ]
        }
      }
    ])
  ]);

  return {
    webhookRelay: relayAgg[0] || { byStatus: [], topEventTypes: [] },
    notifications: notifyAgg[0] || { byStatus: [], byDeliveredChannel: [] },
    runtime: {
      rateLimiter: gatewayRateLimiter.stats(),
      relayQueue: webhookRelayQueue.stats(),
      circuitBreakers: gatewayCircuitBreaker.snapshotAll()
    }
  };
}

module.exports = {
  dispatchNotification,
  listNotifications,
  getGatewayAnalytics
};
