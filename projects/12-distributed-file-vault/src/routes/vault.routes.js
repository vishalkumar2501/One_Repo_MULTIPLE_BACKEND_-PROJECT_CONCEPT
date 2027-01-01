const express = require('express');
const {
  initUpload,
  uploadPart,
  completeUpload,
  abortUpload,
  listFiles,
  getFileMetadata,
  downloadFile,
  updateAcl,
  deleteFile
} = require('../controllers/vault.controller');
const { authenticate, requireMinRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  initUploadSchema,
  uploadPartSchema,
  completeUploadSchema,
  listFilesQuerySchema,
  updateAclSchema
} = require('../validations/vault.validation');

const router = express.Router();

router.use(authenticate);

router.post('/uploads/init', requireMinRole('contributor'), validate(initUploadSchema), initUpload);
router.put(
  '/uploads/:sessionId/parts/:partNumber',
  requireMinRole('contributor'),
  validate(uploadPartSchema),
  uploadPart
);
router.post(
  '/uploads/:sessionId/complete',
  requireMinRole('contributor'),
  validate(completeUploadSchema),
  completeUpload
);
router.delete('/uploads/:sessionId', requireMinRole('contributor'), abortUpload);

router.get('/files', validate(listFilesQuerySchema), listFiles);
router.get('/files/:id', getFileMetadata);
router.get('/files/:id/download', downloadFile);
router.patch('/files/:id/acl', validate(updateAclSchema), updateAcl);
router.delete('/files/:id', deleteFile);

module.exports = router;
