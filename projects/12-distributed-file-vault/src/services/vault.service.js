const config = require('../config/env');
const { withTransaction } = require('../config/db');
const UploadSession = require('../models/uploadSession.model');
const FileObject = require('../models/fileObject.model');
const AccessAudit = require('../models/accessAudit.model');
const User = require('../models/user.model');
const ApiError = require('../utils/apiError');
const { vaultStorage } = require('../utils/storageEngine');
const { escapeRegex, buildPagination } = require('../utils/queryHelpers');

async function initUploadSession(user, payload) {
  const usageAgg = await FileObject.aggregate([
    { $match: { ownerId: user._id, isDeleted: false } },
    { $group: { _id: null, totalBytes: { $sum: '$sizeBytes' } } }
  ]);
  const usedBytes = (usageAgg[0] && usageAgg[0].totalBytes) || 0;
  const quota = user.storageQuotaBytes || 100 * 1024 * 1024;

  if (usedBytes + payload.totalSizeBytes > quota) {
    throw ApiError.conflict(
      `Storage quota exceeded (${usedBytes} + ${payload.totalSizeBytes} > ${quota} bytes)`
    );
  }

  const expiresAt = new Date(Date.now() + config.storage.uploadSessionTtlSec * 1000);
  const session = await UploadSession.create({
    ownerId: user._id,
    fileName: payload.fileName,
    mimeType: payload.mimeType,
    totalSizeBytes: payload.totalSizeBytes,
    totalChunks: payload.totalChunks,
    expectedSha256: payload.expectedSha256 || null,
    visibility: payload.visibility || 'private',
    tags: payload.tags || [],
    status: 'initiated',
    expiresAt
  });

  return session;
}

async function uploadChunkPart(userId, sessionId, partNumber, payload) {
  const session = await UploadSession.findOne({ _id: sessionId, ownerId: userId });
  if (!session) {
    throw ApiError.notFound('Upload session not found');
  }
  if (['completed', 'aborted'].includes(session.status)) {
    throw ApiError.badRequest(`Cannot upload parts to a '${session.status}' session`);
  }
  if (session.expiresAt.getTime() <= Date.now()) {
    session.status = 'expired';
    await session.save();
    throw ApiError.gone('Upload session has expired');
  }
  if (partNumber > session.totalChunks) {
    throw ApiError.badRequest(`Part number ${partNumber} exceeds totalChunks (${session.totalChunks})`);
  }

  const rawBuffer = Buffer.from(payload.chunkBase64, 'base64');
  if (rawBuffer.length > config.storage.maxChunkBytes) {
    throw ApiError.badRequest(
      `Chunk exceeds MAX_CHUNK_BYTES (${rawBuffer.length} > ${config.storage.maxChunkBytes})`
    );
  }

  const staged = vaultStorage.stageChunk(session._id.toString(), partNumber, rawBuffer);
  if (payload.partSha256 && payload.partSha256 !== staged.sha256) {
    throw ApiError.badRequest(
      `Part #${partNumber} SHA-256 mismatch: expected ${payload.partSha256}, computed ${staged.sha256}`
    );
  }

  const existingIdx = session.uploadedParts.findIndex((p) => p.partNumber === staged.partNumber);
  const partEntry = {
    partNumber: staged.partNumber,
    sizeBytes: staged.sizeBytes,
    sha256: staged.sha256,
    uploadedAt: new Date()
  };
  if (existingIdx >= 0) {
    session.uploadedParts[existingIdx] = partEntry;
  } else {
    session.uploadedParts.push(partEntry);
  }
  session.status = 'uploading';
  await session.save();

  return {
    sessionId: session._id,
    part: partEntry,
    uploadedCount: session.uploadedParts.length,
    totalChunks: session.totalChunks
  };
}

async function completeUploadSession(userId, sessionId, payload = {}) {
  const session = await UploadSession.findOne({ _id: sessionId, ownerId: userId });
  if (!session) {
    throw ApiError.notFound('Upload session not found');
  }
  if (session.status === 'completed') {
    const existingFile = await FileObject.findById(session.completedFileId);
    return { file: existingFile, deduplicated: existingFile?.deduplicated || false, alreadyCompleted: true };
  }
  if (session.status === 'aborted') {
    throw ApiError.badRequest('Upload session was aborted');
  }

  const expectedSha256 = payload.expectedSha256 || session.expectedSha256 || null;
  let assembled;
  try {
    assembled = vaultStorage.assembleSession(
      session._id.toString(),
      session.totalChunks,
      expectedSha256
    );
  } catch (err) {
    throw ApiError.badRequest(err.message);
  }

  const file = await withTransaction(async (dbSession) => {
    const opts = dbSession ? { session: dbSession } : {};
    const [createdFile] = await FileObject.create(
      [
        {
          ownerId: session.ownerId,
          originalName: session.fileName,
          mimeType: session.mimeType,
          sizeBytes: assembled.sizeBytes,
          contentHash: assembled.contentHash,
          deduplicated: assembled.deduplicated,
          visibility: session.visibility,
          tags: session.tags
        }
      ],
      opts
    );

    session.status = 'completed';
    session.completedFileId = createdFile._id;
    await session.save(opts);

    await AccessAudit.create(
      [
        {
          fileId: createdFile._id,
          actorId: userId,
          action: 'upload_completed',
          bytesServed: assembled.sizeBytes,
          note: assembled.deduplicated ? 'CAS deduplicated blob hit' : 'Stored new CAS blob'
        }
      ],
      opts
    );

    return createdFile;
  });

  return { file, deduplicated: assembled.deduplicated, alreadyCompleted: false };
}

async function abortUploadSession(userId, sessionId) {
  const session = await UploadSession.findOne({ _id: sessionId, ownerId: userId });
  if (!session) {
    throw ApiError.notFound('Upload session not found');
  }
  if (session.status === 'completed') {
    throw ApiError.badRequest('Cannot abort an already completed upload session');
  }
  vaultStorage.abortSession(session._id.toString());
  session.status = 'aborted';
  await session.save();
  return session;
}

async function listAccessibleFiles(user, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));

  const filter = { isDeleted: false };
  if (user.role !== 'admin') {
    filter.$or = [
      { ownerId: user._id },
      { 'acl.userId': user._id },
      { visibility: 'public' }
    ];
  }
  if (query.visibility) filter.visibility = query.visibility;
  if (query.tag) filter.tags = query.tag;
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    filter.$and = [{ $or: [{ originalName: rx }, { fileKey: rx }] }];
  }

  const [files, total] = await Promise.all([
    FileObject.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    FileObject.countDocuments(filter)
  ]);

  return { files, pagination: buildPagination(total, page, limit) };
}

async function getFileWithAccessCheck(user, fileId, minPermission = 'read') {
  const file = await FileObject.findOne({ _id: fileId, isDeleted: false });
  if (!file) {
    throw ApiError.notFound('Vault file not found');
  }
  if (!file.hasPermission(user.id, minPermission, user.role)) {
    throw ApiError.forbidden(`Access denied. Required file permission: ${minPermission}`);
  }
  return file;
}

async function updateFileAcl(user, fileId, payload) {
  const file = await getFileWithAccessCheck(user, fileId, 'admin');

  if (payload.visibility) {
    file.visibility = payload.visibility;
  }

  if (payload.grant) {
    const targetUser = await User.findById(payload.grant.userId);
    if (!targetUser) {
      throw ApiError.notFound('Target ACL user does not exist');
    }
    const idx = file.acl.findIndex(
      (a) => a.userId && a.userId.toString() === payload.grant.userId
    );
    if (idx >= 0) {
      file.acl[idx].permission = payload.grant.permission;
    } else {
      file.acl.push({
        userId: payload.grant.userId,
        permission: payload.grant.permission
      });
    }
  }

  if (payload.revokeUserId) {
    file.acl = file.acl.filter(
      (a) => !(a.userId && a.userId.toString() === payload.revokeUserId)
    );
  }

  await file.save();

  await AccessAudit.create({
    fileId: file._id,
    actorId: user._id,
    action: 'acl_updated',
    note: `ACL/visibility updated by ${user.email}`
  });

  return file;
}

async function downloadVaultFile(user, fileId) {
  const file = await getFileWithAccessCheck(user, fileId, 'read');
  const blob = vaultStorage.getBlob(file.contentHash);
  if (!blob || !blob.integrityVerified) {
    throw ApiError.internal('Stored blob missing or failed SHA-256 integrity verification');
  }

  file.downloadCount += 1;
  await FileObject.findByIdAndUpdate(file._id, { $inc: { downloadCount: 1 } });
  await AccessAudit.create({
    fileId: file._id,
    actorId: user._id,
    action: 'downloaded',
    bytesServed: blob.sizeBytes
  });

  return { file, buffer: blob.buffer };
}

async function softDeleteFile(user, fileId) {
  const file = await getFileWithAccessCheck(user, fileId, 'admin');
  file.isDeleted = true;
  file.deletedAt = new Date();
  await file.save();

  vaultStorage.releaseBlob(file.contentHash);
  await AccessAudit.create({
    fileId: file._id,
    actorId: user._id,
    action: 'deleted',
    note: 'Soft-deleted file and released CAS blob reference'
  });

  return file;
}

module.exports = {
  initUploadSession,
  uploadChunkPart,
  completeUploadSession,
  abortUploadSession,
  listAccessibleFiles,
  getFileWithAccessCheck,
  updateFileAcl,
  downloadVaultFile,
  softDeleteFile
};
