const express = require('express');
const router = express.Router();
const {
  getOverview,
  getUrlAnalytics,
  getCacheDiagnostics
} = require('../controllers/analytics.controller');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { codeParamSchema } = require('../validations/url.validation');

router.use(authenticate);

router.get('/overview', getOverview);
router.get('/cache', authorize('admin'), getCacheDiagnostics);
router.get('/urls/:code', validate({ params: codeParamSchema }), getUrlAnalytics);

module.exports = router;
