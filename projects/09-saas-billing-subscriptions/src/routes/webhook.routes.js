const express = require('express');
const { handlePaymentWebhook, listWebhookEvents } = require('../controllers/webhook.controller');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { paymentWebhookSchema } = require('../validations/billing.validation');

const router = express.Router();

router.post('/payment-events', validate(paymentWebhookSchema), handlePaymentWebhook);
router.get('/events', authenticate, authorize('org_admin', 'super_admin'), listWebhookEvents);

module.exports = router;
