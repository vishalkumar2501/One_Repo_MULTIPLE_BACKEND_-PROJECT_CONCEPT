const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const UploadSession = require('../src/models/uploadSession.model');
const FileObject = require('../src/models/fileObject.model');
const AccessAudit = require('../src/models/accessAudit.model');
const { vaultStorage } = require('../src/utils/storageEngine');
const { generateToken } = require('../src/utils/token');

describe('Project 12 - Chunked Multipart Upload, CAS Assembly & Download API Tests', () => {
  let server;
  let baseUrl;
  let originals = {};

  const contributor = new User({
    _id: '6690a2b8e3f4123456789201',
    name: 'Uploader Dev',
    email: 'uploader@vault.io',
    role: 'contributor',
    storageQuotaBytes: 1024 * 1024,
    isActive: true
  });

  const token = generateToken({ id: contributor._id.toString(), role: 'contributor' });

  before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  beforeEach(() => {
    vaultStorage.clear();
    originals = {
      UserFindById: User.findById,
      SessionCreate: UploadSession.create,
      SessionFindOne: UploadSession.findOne,
      FileAggregate: FileObject.aggregate,
      FileCreate: FileObject.create,
      FileFindOne: FileObject.findOne,
      FileUpdate: FileObject.findByIdAndUpdate,
      AuditCreate: AccessAudit.create
    };

    User.findById = async (id) => (id.toString() === contributor._id.toString() ? contributor : null);
    FileObject.aggregate = async () => [{ totalBytes: 0 }];
    FileObject.findByIdAndUpdate = async () => null;
    AccessAudit.create = async (docs) => (Array.isArray(docs) ? docs : [docs]);
  });

  afterEach(() => {
    User.findById = originals.UserFindById;
    UploadSession.create = originals.SessionCreate;
    UploadSession.findOne = originals.SessionFindOne;
    FileObject.aggregate = originals.FileAggregate;
    FileObject.create = originals.FileCreate;
    FileObject.findOne = originals.FileFindOne;
    FileObject.findByIdAndUpdate = originals.FileUpdate;
    AccessAudit.create = originals.AuditCreate;
  });

  test('Full chunked upload lifecycle (init -> 2 parts -> complete -> download) should verify SHA-256', async () => {
    const part1Buf = Buffer.from('Chunk-One-', 'utf8');
    const part2Buf = Buffer.from('Chunk-Two!', 'utf8');
    const fullBuf = Buffer.concat([part1Buf, part2Buf]);
    const fullHash = vaultStorage.computeSha256(fullBuf);

    let sessionDoc = null;
    let fileDoc = null;

    UploadSession.create = async (doc) => {
      sessionDoc = new UploadSession({ _id: '6690a2b8e3f4123456789210', ...doc });
      sessionDoc.save = async () => sessionDoc;
      return sessionDoc;
    };
    UploadSession.findOne = async () => sessionDoc;

    FileObject.create = async (docs) => {
      const d = Array.isArray(docs) ? docs[0] : docs;
      fileDoc = new FileObject({ _id: '6690a2b8e3f4123456789211', ...d });
      fileDoc.save = async () => fileDoc;
      return [fileDoc];
    };
    FileObject.findOne = async () => fileDoc;

    // 1. Initiate session
    const initRes = await fetch(`${baseUrl}/api/v1/vault/uploads/init`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        fileName: 'release-bundle.txt',
        mimeType: 'text/plain',
        totalSizeBytes: fullBuf.length,
        totalChunks: 2,
        expectedSha256: fullHash
      })
    });
    const initBody = await initRes.json();
    assert.strictEqual(initRes.status, 201);
    const sessionId = initBody.data.session._id;

    // 2. Upload part 1 & part 2
    const p1Res = await fetch(`${baseUrl}/api/v1/vault/uploads/${sessionId}/parts/1`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ chunkBase64: part1Buf.toString('base64') })
    });
    assert.strictEqual(p1Res.status, 200);

    const p2Res = await fetch(`${baseUrl}/api/v1/vault/uploads/${sessionId}/parts/2`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ chunkBase64: part2Buf.toString('base64') })
    });
    assert.strictEqual(p2Res.status, 200);

    // 3. Complete upload
    const completeRes = await fetch(`${baseUrl}/api/v1/vault/uploads/${sessionId}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({})
    });
    const completeBody = await completeRes.json();

    assert.strictEqual(completeRes.status, 201);
    assert.strictEqual(completeBody.data.file.contentHash, fullHash);
    assert.strictEqual(completeBody.data.file.sizeBytes, fullBuf.length);

    // 4. Download and verify bytes & SHA-256 header
    const dlRes = await fetch(`${baseUrl}/api/v1/vault/files/${fileDoc._id}/download`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const downloadedText = await dlRes.text();

    assert.strictEqual(dlRes.status, 200);
    assert.strictEqual(dlRes.headers.get('x-content-sha256'), fullHash);
    assert.strictEqual(downloadedText, 'Chunk-One-Chunk-Two!');
  });
});
