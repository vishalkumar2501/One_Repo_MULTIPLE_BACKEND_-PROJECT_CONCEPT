const EmailDeliveryLog = require('../models/emailDeliveryLog.model');
const { emailJobQueue } = require('../utils/jobQueue');
const { verifyWebhookSignature } = require('../utils/webhookSignature');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

const EVENT_TO_STATUS = Object.freeze({
  sent: { status: 'sent', timestampField: null },
  delivered: { status: 'delivered', timestampField: 'deliveredAt' },
  opened: { status: 'opened', timestampField: 'openedAt' },
  bounced: { status: 'bounced', timestampField: 'bouncedAt' },
  complained: { status: 'bounced', timestampField: 'bouncedAt' }
});

/**
 * POST /api/v1/webhooks/email-events
 * Verifies HMAC-SHA256 `X-Webhook-Signature` header and updates EmailDeliveryLog
 * idempotently on provider delivery, open, or bounce webhooks.
 */
const handleEmailWebhook = asyncHandler(async (req, res) => {
  const signature = req.headers['x-webhook-signature'];
  if (!verifyWebhookSignature(req.body, signature)) {
    throw ApiError.unauthorized('Invalid or missing webhook signature');
  }

  const { messageId, eventType, details = '', timestamp } = req.body;
  const log = await EmailDeliveryLog.findOne({ messageId });
  if (!log) {
    throw ApiError.notFound(`Delivery log for messageId "${messageId}" not found`);
  }

  const mapping = EVENT_TO_STATUS[eventType];
  const eventTime = timestamp ? new Date(timestamp) : new Date();

  log.status = mapping.status;
  if (mapping.timestampField && !log[mapping.timestampField]) {
    log[mapping.timestampField] = eventTime;
  }

  log.events.push({
    eventType,
    timestamp: eventTime,
    details: details || `Webhook event "${eventType}" processed`
  });

  await log.save();

  ApiResponse.ok(
    res,
    { messageId: log.messageId, status: log.status, eventsCount: log.events.length },
    `Webhook event "${eventType}" recorded`
  );
});

/**
 * GET /api/v1/webhooks/queue/stats
 * Returns live AsyncJobQueue telemetry and dead-letter queue entries.
 */
const getQueueStats = asyncHandler(async (_req, res) => {
  ApiResponse.ok(
    res,
    {
      stats: emailJobQueue.stats(),
      deadLetterJobs: emailJobQueue.deadLetterQueue.map((j) => ({
        id: j.id,
        type: j.type,
        attempts: j.attempts,
        lastError: j.lastError,
        createdAt: j.createdAt
      }))
    },
    'Async job queue telemetry retrieved successfully'
  );
});

/**
 * POST /api/v1/webhooks/queue/retry-dlq
 * Requeues all Dead-Letter Queue jobs for resilient recovery.
 */
const retryDeadLetterJobs = asyncHandler(async (_req, res) => {
  const requeuedCount = await emailJobQueue.retryDeadLetterQueue();

  ApiResponse.ok(
    res,
    { requeuedCount, stats: emailJobQueue.stats() },
    `Reprocessed ${requeuedCount} dead-letter job(s)`
  );
});

module.exports = {
  handleEmailWebhook,
  getQueueStats,
  retryDeadLetterJobs
};
