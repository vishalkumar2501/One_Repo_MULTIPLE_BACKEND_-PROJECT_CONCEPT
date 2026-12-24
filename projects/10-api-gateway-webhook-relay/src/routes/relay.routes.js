const express = require('express');
const {
  publishEvent,
  listDeliveries,
  retryDlq,
  getCircuitBreakers,
  resetCircuit
} = require('../controllers/relay.controller');
const { authenticate, authenticateGateway, requireMinRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { publishEventSchema, listDeliveriesQuerySchema } = require('../validations/relay.validation');

const router = express.Router();

router.post('/events', authenticateGateway('relay:publish'), validate(publishEventSchema), publishEvent);
router.get('/deliveries', authenticate, validate(listDeliveriesQuerySchema), listDeliveries);
router.post('/dlq/retry', authenticate, requireMinRole('developer'), retryDlq);
router.get('/circuits', authenticate, requireMinRole('viewer'), getCircuitBreakers);
router.post('/circuits/:targetKey/reset', authenticate, requireMinRole('ops_manager'), resetCircuit);

module.exports = router;
