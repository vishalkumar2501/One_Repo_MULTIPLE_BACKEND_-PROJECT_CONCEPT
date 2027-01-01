const crypto = require('crypto');

/**
 * In-process Content-Addressable Storage (CAS) & chunked staging engine.
 * Deduplicates identical blobs by SHA-256 hash using reference counting
 * and validates byte integrity on assembly and retrieval.
 */
class ContentAddressableVault {
  constructor() {
    this.stagedChunks = new Map(); // sessionId -> Map<partNumber, { buffer, sha256, sizeBytes }>
    this.blobs = new Map(); // contentHash -> { buffer, sizeBytes, refCount }
  }

  computeSha256(data) {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data || '', 'utf8');
    return crypto.createHash('sha256').update(buf).digest('hex');
  }

  stageChunk(sessionId, partNumber, data) {
    const key = String(sessionId);
    const partNo = Number(partNumber);
    const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data || '', 'base64');
    const sha256 = this.computeSha256(buffer);

    if (!this.stagedChunks.has(key)) {
      this.stagedChunks.set(key, new Map());
    }
    this.stagedChunks.get(key).set(partNo, {
      partNumber: partNo,
      buffer,
      sha256,
      sizeBytes: buffer.length
    });

    return { partNumber: partNo, sha256, sizeBytes: buffer.length };
  }

  getStagedPartCount(sessionId) {
    const parts = this.stagedChunks.get(String(sessionId));
    return parts ? parts.size : 0;
  }

  assembleSession(sessionId, totalChunks, expectedSha256 = null) {
    const key = String(sessionId);
    const partsMap = this.stagedChunks.get(key);
    if (!partsMap || partsMap.size < totalChunks) {
      throw new Error(
        `Incomplete chunk upload: received ${partsMap ? partsMap.size : 0} of ${totalChunks} chunks`
      );
    }

    const orderedBuffers = [];
    for (let i = 1; i <= totalChunks; i += 1) {
      const part = partsMap.get(i);
      if (!part) {
        throw new Error(`Missing chunk part #${i}`);
      }
      orderedBuffers.push(part.buffer);
    }

    const combined = Buffer.concat(orderedBuffers);
    const sha256 = this.computeSha256(combined);

    if (expectedSha256 && expectedSha256.toLowerCase() !== sha256) {
      throw new Error(
        `SHA-256 checksum mismatch: expected ${expectedSha256.toLowerCase()}, computed ${sha256}`
      );
    }

    const deduplicated = this.blobs.has(sha256);
    if (deduplicated) {
      this.blobs.get(sha256).refCount += 1;
    } else {
      this.blobs.set(sha256, {
        buffer: combined,
        sizeBytes: combined.length,
        refCount: 1
      });
    }

    this.stagedChunks.delete(key);
    return {
      contentHash: sha256,
      sizeBytes: combined.length,
      deduplicated
    };
  }

  abortSession(sessionId) {
    this.stagedChunks.delete(String(sessionId));
  }

  getBlob(contentHash) {
    const entry = this.blobs.get(contentHash);
    if (!entry) return null;
    const verifiedSha256 = this.computeSha256(entry.buffer);
    return {
      buffer: entry.buffer,
      sizeBytes: entry.sizeBytes,
      refCount: entry.refCount,
      integrityVerified: verifiedSha256 === contentHash
    };
  }

  releaseBlob(contentHash) {
    const entry = this.blobs.get(contentHash);
    if (!entry) return false;
    entry.refCount -= 1;
    if (entry.refCount <= 0) {
      this.blobs.delete(contentHash);
    }
    return true;
  }

  stats() {
    let uniqueStoredBytes = 0;
    let logicalTotalBytes = 0;
    for (const blob of this.blobs.values()) {
      uniqueStoredBytes += blob.sizeBytes;
      logicalTotalBytes += blob.sizeBytes * blob.refCount;
    }
    return {
      uniqueBlobs: this.blobs.size,
      activeUploadSessions: this.stagedChunks.size,
      uniqueStoredBytes,
      logicalTotalBytes,
      dedupSavingsBytes: Math.max(0, logicalTotalBytes - uniqueStoredBytes)
    };
  }

  clear() {
    this.stagedChunks.clear();
    this.blobs.clear();
  }
}

const vaultStorage = new ContentAddressableVault();

module.exports = {
  ContentAddressableVault,
  vaultStorage
};
