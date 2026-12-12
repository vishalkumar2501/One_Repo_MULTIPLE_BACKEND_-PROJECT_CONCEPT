const express = require('express');
const router = express.Router();
const {
  createUrl,
  getMyUrls,
  getUrlDetails,
  updateUrl,
  deleteUrl
} = require('../controllers/url.controller');
const { authenticate, optionalAuth } = require('../middleware/auth');
const { shortenRateLimiter } = require('../middleware/rateLimiter');
const validate = require('../middleware/validate');
const {
  codeParamSchema,
  createShortUrlSchema,
  updateShortUrlSchema,
  queryUrlsSchema
} = require('../validations/url.validation');

// Allow anonymous or authenticated creation, protected by sliding-window rate limiter
router.post('/', optionalAuth, shortenRateLimiter, validate({ body: createShortUrlSchema }), createUrl);

// Authenticated link management
router.get('/', authenticate, validate({ query: queryUrlsSchema }), getMyUrls);
router.get('/:code', authenticate, validate({ params: codeParamSchema }), getUrlDetails);
router.patch(
  '/:code',
  authenticate,
  validate({ params: codeParamSchema, body: updateShortUrlSchema }),
  updateUrl
);
router.delete('/:code', authenticate, validate({ params: codeParamSchema }), deleteUrl);

module.exports = router;
