const { test, describe } = require('node:test');
const assert = require('node:assert');
const { ContentAddressableVault } = require('../src/utils/storageEngine');
const { createPresignedToken, verifyPresignedToken } = require('../src/utils/presignUrl');

describe('Project 12 - Content-Addressable Storage & HMAC Presigned URL Unit Tests', () => {
  test('ContentAddressableVault should assemble ordered chunks, verify SHA-256, and deduplicate blobs', () => {
    const cas = new ContentAddressableVault();
    const fullBuf = Buffer.from('Hello Distributed Vault World!', 'utf8');
    const expectedHash = cas.computeSha256(fullBuf);

    const part1 = fullBuf.subarray(0, 10);
    const part2 = fullBuf.subarray(10);

    cas.stageChunk('sess_1', 2, part2);
    cas.stageChunk('sess_1', 1, part1);
    const res1 = cas.assembleSession('sess_1', 2, expectedHash);

    assert.strictEqual(res1.contentHash, expectedHash);
    assert.strictEqual(res1.sizeBytes, fullBuf.length);
    assert.strictEqual(res1.deduplicated, false);

    // Second identical upload should deduplicate
    cas.stageChunk('sess_2', 1, fullBuf);
    const res2 = cas.assembleSession('sess_2', 1, expectedHash);

    assert.strictEqual(res2.deduplicated, true);
    assert.strictEqual(cas.stats().uniqueBlobs, 1);
    assert.strictEqual(cas.stats().dedupSavingsBytes, fullBuf.length);

    const retrieved = cas.getBlob(expectedHash);
    assert.strictEqual(retrieved.integrityVerified, true);
    assert.strictEqual(retrieved.buffer.toString('utf8'), 'Hello Distributed Vault World!');
  });

  test('ContentAddressableVault should reject tampered checksums on assembly', () => {
    const cas = new ContentAddressableVault();
    cas.stageChunk('sess_bad', 1, Buffer.from('corrupt-data', 'utf8'));

    assert.throws(
      () => cas.assembleSession('sess_bad', 1, '0'.repeat(64)),
      /SHA-256 checksum mismatch/
    );
  });

  test('createPresignedToken & verifyPresignedToken should validate signatures and enforce expiry', () => {
    const { token } = createPresignedToken(
      { fileId: '6690a2b8e3f4123456789001', action: 'download', iat: 1798100000, exp: 1798100900 },
      'vault_secret_abc'
    );

    const ok = verifyPresignedToken(token, {
      secret: 'vault_secret_abc',
      nowSec: 1798100100,
      expectedAction: 'download'
    });
    assert.strictEqual(ok.valid, true);

    const expired = verifyPresignedToken(token, {
      secret: 'vault_secret_abc',
      nowSec: 1798101000
    });
    assert.strictEqual(expired.valid, false);
    assert.strictEqual(expired.expired, true);

    const tampered = verifyPresignedToken(`${token}tampered`, {
      secret: 'vault_secret_abc',
      nowSec: 1798100100
    });
    assert.strictEqual(tampered.valid, false);
  });
});
