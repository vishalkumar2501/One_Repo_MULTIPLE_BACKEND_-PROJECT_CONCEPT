const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const FileObject = require('../src/models/fileObject.model');
const ShareLink = require('../src/models/shareLink.model');
const AccessAudit = require('../src/models/accessAudit.model');
const { vaultStorage } = require('../src/utils/storageEngine');
const { generateToken } = require('../src/utils/token');

describe('Project 12 - Presigned Share Links, Download Limits, Revocation & Storage Analytics Tests', () => {
  let server;
  let baseUrl;
  let originals = {};

  const owner = new User({
    _id: '6690a2b8e3f4123456789301',
    name: 'Share Owner',
    email: 'share-owner@vault.io',
    role: 'contributor',
    isActive: true
  });

  const ownerToken = generateToken({ id: owner._id.toString(), role: 'contributor' });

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
      FileFindOne: FileObject.findOne,
      FileUpdate: FileObject.findByIdAndUpdate,
      FileAggregate: FileObject.aggregate,
      ShareFindOne: ShareLink.findOne,
      ShareFindById: ShareLink.findById,
      ShareUpdate: ShareLink.findByIdAndUpdate,
      ShareCount: ShareLink.countDocuments,
      ShareSave: ShareLink.prototype.save,
      AuditCreate: AccessAudit.create
    };

    User.findById = async (id) => (id.toString() === owner._id.toString() ? owner : null);
    FileObject.findByIdAndUpdate = async () => null;
    AccessAudit.create = async (doc) => new AccessAudit(doc);
  });

  afterEach(() => {
    User.findById = originals.UserFindById;
    FileObject.findOne = originals.FileFindOne;
    FileObject.findByIdAndUpdate = originals.FileUpdate;
    FileObject.aggregate = originals.FileAggregate;
    ShareLink.findOne = originals.ShareFindOne;
    ShareLink.findById = originals.ShareFindById;
    ShareLink.findByIdAndUpdate = originals.ShareUpdate;
    ShareLink.countDocuments = originals.ShareCount;
    ShareLink.prototype.save = originals.ShareSave;
    AccessAudit.create = originals.AuditCreate;
  });

  test('Presigned share link should allow signed download once (maxDownloads=1) and return 410 after cap', async () => {
    const payloadBuf = Buffer.from('Secret Presigned Payload', 'utf8');
    vaultStorage.stageChunk('s_share', 1, payloadBuf);
    const { contentHash } = vaultStorage.assembleSession('s_share', 1);

    const file = new FileObject({
      _id: '6690a2b8e3f4123456789305',
      ownerId: owner._id,
      originalName: 'secret.txt',
      mimeType: 'text/plain',
      sizeBytes: payloadBuf.length,
      contentHash
    });

    let storedShare = null;
    ShareLink.prototype.save = async function () {
      storedShare = this;
      return this;
    };
    ShareLink.findOne = () => ({
      select: async () => storedShare
    });
    ShareLink.findByIdAndUpdate = async () => {
      if (storedShare) storedShare.downloadCount += 1;
      return storedShare;
    };
    FileObject.findOne = async () => file;

    const createRes = await fetch(`${baseUrl}/api/v1/shares/files/${file._id}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`
      },
      body: JSON.stringify({ expiresInSeconds: 600, maxDownloads: 1 })
    });
    const createBody = await createRes.json();

    assert.strictEqual(createRes.status, 201);
    const downloadPath = createBody.data.presignedPath;

    // 1st public download succeeds
    const dl1 = await fetch(`${baseUrl}${downloadPath}`);
    assert.strictEqual(dl1.status, 200);
    assert.strictEqual(await dl1.text(), 'Secret Presigned Payload');

    // 2nd download exceeds maxDownloads=1 -> 410 Gone
    const dl2 = await fetch(`${baseUrl}${downloadPath}`);
    assert.strictEqual(dl2.status, 410);
  });

  test('GET /api/v1/shares/analytics/storage should return logical + CAS deduplication metrics', async () => {
    const sampleBuf = Buffer.from('Deduplicated Blob Content', 'utf8');
    vaultStorage.stageChunk('s1', 1, sampleBuf);
    vaultStorage.assembleSession('s1', 1);
    vaultStorage.stageChunk('s2', 1, sampleBuf);
    vaultStorage.assembleSession('s2', 1);

    FileObject.aggregate = async () => [
      {
        summary: [
          {
            _id: null,
            totalFiles: 2,
            logicalBytes: sampleBuf.length * 2,
            totalDownloads: 3,
            deduplicatedFiles: 1
          }
        ],
        byVisibility: [{ _id: 'private', count: 2 }],
        byMimeType: [{ _id: 'text/plain', count: 2, bytes: sampleBuf.length * 2 }]
      }
    ];
    ShareLink.countDocuments = async () => 1;

    const res = await fetch(`${baseUrl}/api/v1/shares/analytics/storage`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.data.summary.totalFiles, 2);
    assert.strictEqual(body.data.summary.activeShareLinks, 1);
    assert.strictEqual(body.data.casEngine.uniqueBlobs, 1);
    assert.strictEqual(body.data.casEngine.dedupSavingsBytes, sampleBuf.length);
  });
});
