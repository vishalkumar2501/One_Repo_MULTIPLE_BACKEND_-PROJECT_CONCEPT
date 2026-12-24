const express = require('express');
const { recordUsage, getUsageSummary } = require('../controllers/usage.controller');
const { authenticate } = require('../middleware/auth');
const { requireTenant } = require('../middleware/tenantContext');
const validate = require('../middleware/validate');
const { recordUsageSchema, usageSummaryQuerySchema } = require('../validations/billing.validation');

const router = express.Router();

router.use(authenticate);

router.post('/', requireTenant('member'), validate(recordUsageSchema), recordUsage);
router.get('/summary', requireTenant('billing_viewer'), validate(usageSummaryQuerySchema), getUsageSummary);

module.exports = router;
