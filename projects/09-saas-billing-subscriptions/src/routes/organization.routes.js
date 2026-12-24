const express = require('express');
const {
  createOrganization,
  listMyOrganizations,
  getOrganization,
  addMember
} = require('../controllers/organization.controller');
const { authenticate } = require('../middleware/auth');
const { requireTenant } = require('../middleware/tenantContext');
const validate = require('../middleware/validate');
const { createOrganizationSchema, addMemberSchema } = require('../validations/billing.validation');

const router = express.Router();

router.use(authenticate);

router.post('/', validate(createOrganizationSchema), createOrganization);
router.get('/', listMyOrganizations);
router.get('/:orgId', requireTenant('member'), getOrganization);
router.post('/:orgId/members', requireTenant('org_admin'), validate(addMemberSchema), addMember);

module.exports = router;
