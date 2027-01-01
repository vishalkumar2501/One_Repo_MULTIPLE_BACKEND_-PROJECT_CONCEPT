const express = require('express');
const {
  createShare,
  listShares,
  revokeShare,
  downloadByPresignedToken,
  getFileAudit,
  getStorageAnalytics
} = require('../controllers/share.controller');
const { authenticate } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { createShareSchema } = require('../validations/vault.validation');

const router = express.Router();

// Public signed URL download route (authenticated via HMAC-SHA256 token)
router.get('/download/:token', downloadByPresignedToken);

// Authenticated share & audit management routes
router.use(authenticate);

router.get('/analytics/storage', getStorageAnalytics);
router.post('/files/:fileId', validate(createShareSchema), createShare);
router.get('/files/:fileId', listShares);
router.get('/files/:fileId/audit', getFileAudit);
router.delete('/:shareId', revokeShare);

module.exports = router;
