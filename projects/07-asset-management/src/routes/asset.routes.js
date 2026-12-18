const express = require('express');
const router = express.Router();
const {
  getAssets,
  getExpiringWarranties,
  getAssetByIdOrTag,
  getAssetDepreciation,
  createAsset,
  updateAsset,
  deleteAsset
} = require('../controllers/asset.controller');
const { authenticate, authorize, requireMinRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  idParamSchema,
  createAssetSchema,
  updateAssetSchema,
  queryAssetsSchema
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

router.delete(
  '/:id',
  authorize('admin'),
  validate({ params: idParamSchema }),
  deleteAsset
);

module.exports = router;
