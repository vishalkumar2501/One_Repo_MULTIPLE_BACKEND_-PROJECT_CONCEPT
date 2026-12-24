const express = require('express');
const {
  createSubscription,
  getCurrentSubscription,
  changePlan,
  cancelSubscription
} = require('../controllers/subscription.controller');
const { authenticate } = require('../middleware/auth');
const { requireTenant } = require('../middleware/tenantContext');
const validate = require('../middleware/validate');
const {
  createSubscriptionSchema,
  changePlanSchema,
  cancelSubscriptionSchema
} = require('../validations/billing.validation');

const router = express.Router();

router.use(authenticate);

router.post('/', requireTenant('org_admin'), validate(createSubscriptionSchema), createSubscription);
router.get('/current', requireTenant('billing_viewer'), getCurrentSubscription);
router.patch('/:id/plan', requireTenant('org_admin'), validate(changePlanSchema), changePlan);
router.post('/:id/cancel', requireTenant('org_admin'), validate(cancelSubscriptionSchema), cancelSubscription);

module.exports = router;
