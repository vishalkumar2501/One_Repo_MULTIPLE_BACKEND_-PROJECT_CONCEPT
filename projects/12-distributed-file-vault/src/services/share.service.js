const crypto = require('crypto');
const config = require('../config/env');
const ShareLink = require('../models/shareLink.model');
const FileObject = require('../models/fileObject.model');
const AccessAudit = require('../models/accessAudit.model');
const ApiError = require('../utils/apiError');
const { createPresignedToken, verifyPresignedToken } = require('../utils/presignUrl');
const { vaultStorage } = require('../utils/storageEngine');
const { getFileWithAccessCheck } = require('./vault.service');

async function createPresignedShare(user, fileId, payload = {}) {
  const file = await getFileWithAccessCheck(user, fileId, 'read');
  const ttlSec = payload.expiresInSeconds || config.presign.defaultTtlSec;
  const tokenId = crypto.randomBytes(8).toString('hex');

  const { token, payload: claims } = createPresignedToken({
    jti: tokenId,
    action: 'download',
    fileId: file._id.toString(),
    ttlSec
  });

  const shareLink = new ShareLink({
    tokenId,
    fileId: file._id,
    createdBy: user._id,
    signedToken: token,
    expiresAt: new Date(claims.exp * 1000),
    maxDownloads: payload.maxDownloads || null
  });

  if (payload.password) {
    await shareLink.setPassword(payload.password);
  }

  await shareLink.save();
  await AccessAudit.create({
    fileId: file._id,
    actorId: user._id,
    shareLinkId: shareLink._id,
    action: 'share_created',
    note: `Presigned link created (TTL ${ttlSec}s)`
  });

  return {
    shareLink,
    presignedPath: `/api/v1/shares/download/${token}`
  };
}

async function listFileShares(user, fileId) {
  await getFileWithAccessCheck(user, fileId, 'read');
  const shares = await ShareLink.find({ fileId }).sort({ createdAt: -1 });
  return { fileId, shares, count: shares.length };
}

async function revokeShareLink(user, shareId) {
  const share = await ShareLink.findById(shareId);
  if (!share) {
    throw ApiError.notFound('Share link not found');
  }
  await getFileWithAccessCheck(user, share.fileId, 'admin');

  share.isRevoked = true;
  share.revokedAt = new Date();
  await share.save();

  await AccessAudit.create({
    fileId: share.fileId,
    actorId: user._id,
    shareLinkId: share._id,
    action: 'share_revoked',
    note: 'Presigned share link revoked'
  });

  return share;
}

async function resolvePresignedDownload(signedToken, sharePassword = null) {
  const verification = verifyPresignedToken(signedToken, { expectedAction: 'download' });
  if (!verification.valid) {
    if (verification.expired) {
      throw ApiError.gone(verification.reason);
    }
    throw ApiError.unauthorized(verification.reason);
  }

  const { jti, fileId } = verification.payload;
  const share = await ShareLink.findOne({ tokenId: jti, fileId }).select('+passwordHash');
  if (!share) {
    throw ApiError.notFound('Share link record not found');
  }
  if (share.isRevoked) {
    throw ApiError.gone('Presigned share link has been revoked');
  }
  if (share.expiresAt.getTime() <= Date.now()) {
    throw ApiError.gone('Presigned share link has expired');
  }
  if (share.maxDownloads && share.downloadCount >= share.maxDownloads) {
    throw ApiError.gone('Presigned share link download limit reached');
  }

  const passwordValid = await share.verifyPassword(sharePassword);
  if (!passwordValid) {
    throw ApiError.unauthorized('Invalid or missing share link password');
  }

  const file = await FileObject.findOne({ _id: fileId, isDeleted: false });
  if (!file) {
    throw ApiError.notFound('Target vault file no longer exists');
  }

  const blob = vaultStorage.getBlob(file.contentHash);
  if (!blob || !blob.integrityVerified) {
    throw ApiError.internal('Stored blob missing or failed SHA-256 integrity verification');
  }

  await Promise.all([
    ShareLink.findByIdAndUpdate(share._id, { $inc: { downloadCount: 1 } }),
    FileObject.findByIdAndUpdate(file._id, { $inc: { downloadCount: 1 } }),
    AccessAudit.create({
      fileId: file._id,
      shareLinkId: share._id,
      action: 'presigned_downloaded',
      bytesServed: blob.sizeBytes,
      note: `Downloaded via share token ${jti}`
    })
  ]);

  return { file, buffer: blob.buffer, share };
}

async function getFileAuditLogs(user, fileId) {
  await getFileWithAccessCheck(user, fileId, 'read');
  const logs = await AccessAudit.find({ fileId }).sort({ createdAt: -1 }).limit(100);
  return { fileId, logs, count: logs.length };
}

async function getVaultStorageAnalytics(user) {
  const matchFilter = user.role === 'admin' ? { isDeleted: false } : { ownerId: user._id, isDeleted: false };

  const [fileStats, shareCount] = await Promise.all([
    FileObject.aggregate([
      { $match: matchFilter },
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: null,
                totalFiles: { $sum: 1 },
                logicalBytes: { $sum: '$sizeBytes' },
                totalDownloads: { $sum: '$downloadCount' },
                deduplicatedFiles: {
                  $sum: { $cond: ['$deduplicated', 1, 0] }
                }
              }
            }
          ],
          byVisibility: [{ $group: { _id: '$visibility', count: { $sum: 1 } } }],
          byMimeType: [
            {
              $group: {
                _id: '$mimeType',
                count: { $sum: 1 },
                bytes: { $sum: '$sizeBytes' }
              }
            },
            { $sort: { bytes: -1 } },
            { $limit: 5 }
          ]
        }
      }
    ]),
    ShareLink.countDocuments(
      user.role === 'admin' ? { isRevoked: false } : { createdBy: user._id, isRevoked: false }
    )
  ]);

  const facet = fileStats[0] || { summary: [], byVisibility: [], byMimeType: [] };
  const summary = facet.summary[0] || {
    totalFiles: 0,
    logicalBytes: 0,
    totalDownloads: 0,
    deduplicatedFiles: 0
  };

  return {
    summary: {
      ...summary,
      activeShareLinks: shareCount
    },
    byVisibility: facet.byVisibility,
    topMimeTypes: facet.byMimeType,
    casEngine: vaultStorage.stats()
  };
}

module.exports = {
  createPresignedShare,
  listFileShares,
  revokeShareLink,
  resolvePresignedDownload,
  getFileAuditLogs,
  getVaultStorageAnalytics
};
