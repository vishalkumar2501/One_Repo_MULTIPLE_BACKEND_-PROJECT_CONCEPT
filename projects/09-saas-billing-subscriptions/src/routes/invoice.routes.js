const express = require('express');
const {
  generateInvoice,
  listInvoices,
  getInvoice,
  getRevenueAnalytics
} = require('../controllers/invoice.controller');
const { authenticate } = require('../middleware/auth');
const { requireTenant } = require('../middleware/tenantContext');
const validate = require('../middleware/validate');
const {
  generateInvoiceSchema,
  listInvoicesQuerySchema
} = require('../validations/billing.validation');

const router = express.Router();

router.use(authenticate);

router.post('/generate', requireTenant('org_admin'), validate(generateInvoiceSchema), generateInvoice);
router.get('/analytics/revenue', requireTenant('billing_viewer'), getRevenueAnalytics);
router.get('/', requireTenant('billing_viewer'), validate(listInvoicesQuerySchema), listInvoices);
router.get('/:id', requireTenant('billing_viewer'), getInvoice);

module.exports = router;
