const express = require('express');
const router = express.Router();
const {
  getLicenses,
  getExpiringLicenses,
  createLicense,
  updateLicense,
  assignSeat,
  revokeSeat
} = require('../controllers/license.controller');
const { authenticate, requireMinRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  idParamSchema,
  createLicenseSchema,
  updateLicenseSchema,
  assignUserSchema
} = require('../validations/asset.validation');

router.use(authenticate);

router.get('/alerts/expiring', requireMinRole('it_support'), getExpiringLicenses);
router.get('/', requireMinRole('it_support'), getLicenses);

router.post(
  '/',
  requireMinRole('asset_manager'),
  validate({ body: createLicenseSchema }),
  createLicense
);

router.patch(
  '/:id',
  requireMinRole('asset_manager'),
  validate({ params: idParamSchema, body: updateLicenseSchema }),
  updateLicense
);

router.post(
  '/:id/assign',
  requireMinRole('it_support'),
  validate({ params: idParamSchema, body: assignUserSchema }),
  assignSeat
);

router.post(
  '/:id/revoke',
  requireMinRole('it_support'),
  validate({ params: idParamSchema, body: assignUserSchema }),
  revokeSeat
);

module.exports = router;
