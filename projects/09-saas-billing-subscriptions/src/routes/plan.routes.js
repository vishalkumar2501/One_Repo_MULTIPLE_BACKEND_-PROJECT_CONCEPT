const express = require('express');
const { createPlan, listPlans } = require('../controllers/plan.controller');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { createPlanSchema } = require('../validations/billing.validation');

const router = express.Router();

router.get('/', listPlans);
router.post('/', authenticate, authorize('super_admin', 'org_admin'), validate(createPlanSchema), createPlan);

module.exports = router;
