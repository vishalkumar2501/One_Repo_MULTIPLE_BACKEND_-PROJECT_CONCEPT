const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const shareService = require('../services/share.service');

const createShare = asyncHandler(async (req, res) => {
  const result = await shareService.createPresignedShare(req.user, req.params.fileId, req.body);
  ApiResponse.created(res, result, 'Presigned share link generated');
});

const listShares = asyncHandler(async (req, res) => {
  const data = await shareService.listFileShares(req.user, req.params.fileId);
  ApiResponse.ok(res, data, 'File share links retrieved');
});

const revokeShare = asyncHandler(async (req, res) => {
  const shareLink = await shareService.revokeShareLink(req.user, req.params.shareId);
  ApiResponse.ok(res, { shareLink }, 'Presigned share link revoked');
});

const downloadByPresignedToken = asyncHandler(async (req, res) => {
  const password = req.headers['x-share-password'] || req.query.password || null;
  const { file, buffer } = await shareService.resolvePresignedDownload(req.params.token, password);

  res.setHeader('Content-Type', file.mimeType || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${file.originalName}"`);
  res.setHeader('X-Content-Sha256', file.contentHash);
  res.status(200).send(buffer);
});

const getFileAudit = asyncHandler(async (req, res) => {
  const data = await shareService.getFileAuditLogs(req.user, req.params.fileId);
  ApiResponse.ok(res, data, 'File access audit logs retrieved');
});

const getStorageAnalytics = asyncHandler(async (req, res) => {
  const analytics = await shareService.getVaultStorageAnalytics(req.user);
  ApiResponse.ok(res, analytics, 'Vault storage & deduplication analytics retrieved');
});

module.exports = {
  createShare,
  listShares,
  revokeShare,
  downloadByPresignedToken,
  getFileAudit,
  getStorageAnalytics
};
