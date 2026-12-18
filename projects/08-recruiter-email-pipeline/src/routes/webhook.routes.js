const express = require('express');
const router = express.Router();
const {
  handleEmailWebhook,
  getQueueStats,
  retryDeadLetterJobs
} = require('../controllers/webhook.controller');
const { authenticate, requireMinRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { emailWebhookEventSchema } = require('../validations/pipeline.validation');

// External provider webhook endpoint (authenticated via HMAC signature header)
router.post('/email-events', validate({ body: emailWebhookEventSchema }), handleEmailWebhook);

// Internal queue & DLQ management endpoints
router.get('/queue/stats', authenticate, requireMinRole('recruiter'), getQueueStats);
router.post('/queue/retry-dlq', authenticate, requireMinRole('hiring_manager'), retryDeadLetterJobs);

module.exports = router;
