const express = require('express');
const router = express.Router();
const {
  getInventoryValuation,
  getOrderAnalytics
} = require('../controllers/analytics.controller');
const { authenticate, requireMinRole } = require('../middleware/auth');

router.use(authenticate);

router.get('/inventory', requireMinRole('warehouse_staff'), getInventoryValuation);
router.get('/orders', requireMinRole('manager'), getOrderAnalytics);

module.exports = router;
