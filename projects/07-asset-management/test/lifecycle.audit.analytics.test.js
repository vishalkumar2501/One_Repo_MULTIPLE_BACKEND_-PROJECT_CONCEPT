const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const db = require('../src/config/db');
const User = require('../src/models/user.model');
const Asset = require('../src/models/asset.model');
const License = require('../src/models/license.model');
const AuditLog = require('../src/models/auditLog.model');
const { generateToken } = require('../src/utils/token');

describe('Project 07 - Employee Assignment, License Seats, Audit Logs & Portfolio Tests', () => {
  let server;
  let baseUrl;

  const employeeUser = new User({
    _id: '6650a2b8e3f41234567890e1',
    name: 'Priya Nair',
    email: 'priya@company.com',
    department: 'Engineering',
    role: 'employee',
    isActive: true
  });

  const supportUser = new User({
    _id: '6650a2b8e3f41234567890e2',
    name: 'IT Support',
    email: 'support@company.com',
    role: 'it_support',
    isActive: true
  });

  const managerUser = new User({
    _id: '6650a2b8e3f41234567890e3',
    name: 'Asset Manager',
    email: 'manager@company.com',
    role: 'asset_manager',
    isActive: true
  });

  const supportToken = generateToken({ id: supportUser._id.toString(), role: 'it_support' });
  const managerToken = generateToken({ id: managerUser._id.toString(), role: 'asset_manager' });

  let originals = {};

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
    originals = {
      withTransaction: db.withTransaction,
      UserFindById: User.findById,
      AssetFindById: Asset.findById,
      AssetFind: Asset.find,
      LicenseFindById: License.findById,
      LicenseAssignAtomic: License.assignSeatAtomic,
      LicenseRevokeAtomic: License.revokeSeatAtomic,
      LicenseAggregate: License.aggregate,
      AuditRecord: AuditLog.record,
      AuditFind: AuditLog.find,
      AuditCount: AuditLog.countDocuments
    };

    db.withTransaction = async (work) => work({ id: 'mock-session' });
    User.findById = async (id) => {
      if (id === employeeUser._id.toString()) return employeeUser;
      if (id === supportUser._id.toString()) return supportUser;
      if (id === managerUser._id.toString()) return managerUser;
      return null;
    };
  });

  afterEach(() => {
    db.withTransaction = originals.withTransaction;
    User.findById = originals.UserFindById;
    Asset.findById = originals.AssetFindById;
    Asset.find = originals.AssetFind;
    License.findById = originals.LicenseFindById;
    License.assignSeatAtomic = originals.LicenseAssignAtomic;
    License.revokeSeatAtomic = originals.LicenseRevokeAtomic;
    License.aggregate = originals.LicenseAggregate;
    AuditLog.record = originals.AuditRecord;
    AuditLog.find = originals.AuditFind;
    AuditLog.countDocuments = originals.AuditCount;
  });

  test('POST /api/v1/assets/:id/assign and /return should manage custody and write audit logs', async () => {
    const asset = new Asset({
      _id: '6650a2b8e3f4123456789501',
      assetTag: 'AST-DELL-101',
      name: 'Dell XPS 15',
      category: 'laptop',
      purchaseDate: '2025-06-01T00:00:00.000Z',
      purchasePrice: 1800,
      status: 'available'
    });
    asset.save = async () => asset;
    Asset.findById = async () => asset;

    const auditEntries = [];
    AuditLog.record = async (entry) => {
      auditEntries.push(entry);
      return entry;
    };

    const assignRes = await fetch(`${baseUrl}/api/v1/assets/6650a2b8e3f4123456789501/assign`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${supportToken}`
      },
      body: JSON.stringify({ userId: employeeUser._id.toString(), reason: 'New hire onboarding' })
    });
    const assignBody = await assignRes.json();

    assert.strictEqual(assignRes.status, 200);
    assert.strictEqual(assignBody.data.asset.status, 'assigned');
    assert.strictEqual(auditEntries[0].action, 'assigned');

    // Second assign while already assigned must fail with 409 Conflict
    const conflictRes = await fetch(`${baseUrl}/api/v1/assets/6650a2b8e3f4123456789501/assign`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${supportToken}`
      },
      body: JSON.stringify({ userId: employeeUser._id.toString() })
    });
    assert.strictEqual(conflictRes.status, 409);

    const returnRes = await fetch(`${baseUrl}/api/v1/assets/6650a2b8e3f4123456789501/return`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${supportToken}`
      },
      body: JSON.stringify({ status: 'maintenance', reason: 'Battery check' })
    });
    const returnBody = await returnRes.json();

    assert.strictEqual(returnRes.status, 200);
    assert.strictEqual(returnBody.data.asset.status, 'maintenance');
    assert.strictEqual(auditEntries[1].action, 'returned');
  });

  test('POST /api/v1/licenses/:id/assign and /revoke should allocate and release seats atomically', async () => {
    const license = new License({
      _id: '6650a2b8e3f4123456789601',
      licenseCode: 'LIC-FIGMA-01',
      softwareName: 'Figma Organization',
      vendor: 'Figma',
      totalSeats: 5,
      purchasedAt: '2026-01-01T00:00:00.000Z',
      assignedSeats: []
    });
    License.findById = async () => license;
    License.assignSeatAtomic = async () => {
      license.assignedSeats.push({ user: employeeUser._id });
      return license;
    };
    License.revokeSeatAtomic = async () => {
      license.assignedSeats = [];
      return license;
    };
    AuditLog.record = async () => null;

    const assignRes = await fetch(`${baseUrl}/api/v1/licenses/6650a2b8e3f4123456789601/assign`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${supportToken}`
      },
      body: JSON.stringify({ userId: employeeUser._id.toString() })
    });
    const assignBody = await assignRes.json();
    assert.strictEqual(assignRes.status, 200);
    assert.strictEqual(assignBody.data.license.usedSeats, 1);

    const revokeRes = await fetch(`${baseUrl}/api/v1/licenses/6650a2b8e3f4123456789601/revoke`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${supportToken}`
      },
      body: JSON.stringify({ userId: employeeUser._id.toString() })
    });
    const revokeBody = await revokeRes.json();
    assert.strictEqual(revokeRes.status, 200);
    assert.strictEqual(revokeBody.data.license.usedSeats, 0);
  });

  test('GET /api/v1/audit/portfolio should compute depreciated book value and license utilization', async () => {
    Asset.find = async () => [
      new Asset({
        assetTag: 'AST-01',
        name: 'MacBook Pro',
        category: 'laptop',
        purchaseDate: new Date('2025-01-01T00:00:00.000Z'),
        purchasePrice: 2000,
        salvageValue: 200,
        usefulLifeYears: 3,
        status: 'assigned'
      })
    ];
    License.aggregate = async () => [
      { totalLicenses: 2, totalSeats: 50, usedSeats: 35, totalAnnualCost: 4800 }
    ];

    const forbiddenRes = await fetch(`${baseUrl}/api/v1/audit/portfolio`, {
      headers: { Authorization: `Bearer ${supportToken}` }
    });
    assert.strictEqual(forbiddenRes.status, 403);

    const res = await fetch(`${baseUrl}/api/v1/audit/portfolio`, {
      headers: { Authorization: `Bearer ${managerToken}` }
    });
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.data.hardware.totalAssets, 1);
    assert.strictEqual(body.data.hardware.totalPurchaseValue, 2000);
    assert.ok(body.data.hardware.totalCurrentBookValue < 2000);
    assert.strictEqual(body.data.software.availableSeats, 15);
  });
});
