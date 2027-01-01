const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const vaultService = require('../services/vault.service');

const initUpload = asyncHandler(async (req, res) => {
  const session = await vaultService.initUploadSession(req.user, req.body);
  ApiResponse.created(res, { session }, 'Multipart upload session initiated');
});

const uploadPart = asyncHandler(async (req, res) => {
  const result = await vaultService.uploadChunkPart(
    req.user.id,
    req.params.sessionId,
    Number(req.params.partNumber),
    req.body
  );
  ApiResponse.ok(res, result, 'Upload chunk staged and SHA-256 verified');
});

const completeUpload = asyncHandler(async (req, res) => {
  const result = await vaultService.completeUploadSession(
    req.user.id,
    req.params.sessionId,
    req.body
  );
  ApiResponse.created(res, result, 'Chunks assembled, verified, and committed to CAS vault');
});

const abortUpload = asyncHandler(async (req, res) => {
  const session = await vaultService.abortUploadSession(req.user.id, req.params.sessionId);
  ApiResponse.ok(res, { session }, 'Upload session aborted');
});

const listFiles = asyncHandler(async (req, res) => {
  const data = await vaultService.listAccessibleFiles(req.user, req.query);
  ApiResponse.ok(res, data, 'Accessible vault files retrieved');
});

const getFileMetadata = asyncHandler(async (req, res) => {
  const file = await vaultService.getFileWithAccessCheck(req.user, req.params.id, 'read');
  ApiResponse.ok(res, { file }, 'Vault file metadata retrieved');
});

const downloadFile = asyncHandler(async (req, res) => {
  const { file, buffer } = await vaultService.downloadVaultFile(req.user, req.params.id);
  res.setHeader('Content-Type', file.mimeType || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${file.originalName}"`);
  res.setHeader('X-Content-Sha256', file.contentHash);
  res.status(200).send(buffer);
});

const updateAcl = asyncHandler(async (req, res) => {
  const file = await vaultService.updateFileAcl(req.user, req.params.id, req.body);
  ApiResponse.ok(res, { file }, 'File ACL and visibility updated');
});

const deleteFile = asyncHandler(async (req, res) => {
  const file = await vaultService.softDeleteFile(req.user, req.params.id);
  ApiResponse.ok(res, { file }, 'File deleted from vault');
});

module.exports = {
  initUpload,
  uploadPart,
  completeUpload,
  abortUpload,
  listFiles,
  getFileMetadata,
  downloadFile,
  updateAcl,
  deleteFile
};
