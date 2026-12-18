const express = require('express');
const router = express.Router();
const {
  getAssets,
  getExpiringWarranties,
  getAssetByIdOrTag,
  getAssetDepreciation,
  createAsset,
  updateAsset,
  deleteAsset,
  assignAsset,
  returnAsset,
  transitionAsset
} = require('../controllers/asset.controller');
const { authenticate, authorize, requireMinRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  idParamSchema,
  createAssetSchema,
  updateAssetSchema,
  queryAssetsSchema,
  assignUserSchema,
  returnOrTransitionSchema
} = require('../validations/asset.validation');

router.use(authenticate);

// Dedicated static routes precede :idOrTag
router.get('/alerts/warranties', requireMinRole('it_support'), getExpiringWarranties);

router.get('/', validate({ query: queryAssetsSchema }), getAssets);
router.get('/:idOrTag', getAssetByIdOrTag);
router.get('/:idOrTag/depreciation', requireMinRole('it_support'), getAssetDepreciation);

router.post(
  '/',
  requireMinRole('asset_manager'),
  validate({ body: createAssetSchema }),
  createAsset
);

router.patch(
  '/:id',
  requireMinRole('asset_manager'),
  validate({ params: idParamSchema, body: updateAssetSchema }),
  updateAsset
);

router.post(
  '/:id/assign',
  requireMinRole('it_support'),
  validate({ params: idParamSchema, body: assignUserSchema }),
  assignAsset
);

router.post(
  '/:id/return',
  requireMinRole('it_support'),
  validate({ params: idParamSchema, body: returnOrTransitionSchema }),
  returnAsset
);

router.patch(
  '/:id/status',
  requireMinRole('asset_manager'),
  validate({ params: idParamSchema, body: returnOrTransitionSchema }),
  transitionAsset
);

router.delete(
  '/:id',
  authorize('admin'),
  validate({ params: idParamSchema }),
  deleteAsset
);

module.exports = router;
