const express = require('express');
const router = express.Router();
const { getAuditLogs, getPortfolioSummary } = require('../controllers/audit.controller');
const { authenticate, requireMinRole } = require('../middleware/auth');

router.use(authenticate);

router.get('/logs', requireMinRole('it_support'), getAuditLogs);
router.get('/portfolio', requireMinRole('asset_manager'), getPortfolioSummary);

module.exports = router;
