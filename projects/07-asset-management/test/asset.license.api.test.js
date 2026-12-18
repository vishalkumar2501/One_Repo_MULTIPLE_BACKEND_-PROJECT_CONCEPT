const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const Asset = require('../src/models/asset.model');
const License = require('../src/models/license.model');
const AuditLog = require('../src/models/auditLog.model');
const { generateToken } = require('../src/utils/token');

describe('Project 07 - Equipment Assets, Software Licenses & Depreciation API Tests', () => {
  let server;
  let baseUrl;

  const employeeUser = new User({
    _id: '6650a2b8e3f41234567890d1',
    name: 'Dev Employee',
    email: 'dev@company.com',
    role: 'employee',
    isActive: true
  });

  const supportUser = new User({
    _id: '6650a2b8e3f41234567890d2',
    name: 'IT Support',
    email: 'support@company.com',
    role: 'it_support',
    isActive: true
  });

  const managerUser = new User({
    _id: '6650a2b8e3f41234567890d3',
    name: 'Asset Manager',
    email: 'manager@company.com',
    role: 'asset_manager',
    isActive: true
  });

  const employeeToken = generateToken({ id: employeeUser._id.toString(), role: 'employee' });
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
      UserFindById: User.findById,
      AssetFindOne: Asset.findOne,
      AssetCreate: Asset.create,
      AssetFindByIdOrTag: Asset.findByIdOrTag,
      LicenseFindOne: License.findOne,
      LicenseCreate: License.create,
      LicenseFind: License.find,
      AuditRecord: AuditLog.record
    };

    AuditLog.record = async () => null;
    User.findById = async (id) => {
      if (id === employeeUser._id.toString()) return employeeUser;
      if (id === supportUser._id.toString()) return supportUser;
      if (id === managerUser._id.toString()) return managerUser;
      return null;
    };
  });

  afterEach(() => {
    User.findById = originals.UserFindById;
    Asset.findOne = originals.AssetFindOne;
    Asset.create = originals.AssetCreate;
    Asset.findByIdOrTag = originals.AssetFindByIdOrTag;
    License.findOne = originals.LicenseFindOne;
    License.create = originals.LicenseCreate;
    License.find = originals.LicenseFind;
    AuditLog.record = originals.AuditRecord;
  });

  test('POST /api/v1/assets should forbid employee (403) and register asset with audit log for manager (201)', async () => {
    const payload = {
      assetTag: 'AST-MBP-001',
      name: 'MacBook Pro 16',
      serialNumber: 'SN-MBP-123',
      category: 'laptop',
      brand: 'Apple',
      purchaseDate: '2025-01-01T00:00:00.000Z',
      purchasePrice: 2400,
      salvageValue: 400,
      usefulLifeYears: 4
    };

    const forbiddenRes = await fetch(`${baseUrl}/api/v1/assets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${employeeToken}`
      },
      body: JSON.stringify(payload)
    });
    assert.strictEqual(forbiddenRes.status, 403);

    const audits = [];
    AuditLog.record = async (entry) => {
      audits.push(entry);
      return entry;
    };
    Asset.findOne = () => ({ select: () => ({ lean: async () => null }) });
    Asset.create = async (data) => new Asset({ _id: '6650a2b8e3f4123456789501', ...data });

    const okRes = await fetch(`${baseUrl}/api/v1/assets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`
      },
      body: JSON.stringify(payload)
    });
    const body = await okRes.json();

    assert.strictEqual(okRes.status, 201);
    assert.strictEqual(body.data.asset.assetTag, 'AST-MBP-001');
    assert.strictEqual(audits.length, 1);
    assert.strictEqual(audits[0].action, 'created');
  });

  test('GET /api/v1/assets/:idOrTag/depreciation should return full depreciation schedule', async () => {
    const asset = new Asset({
      _id: '6650a2b8e3f4123456789501',
      assetTag: 'AST-MBP-001',
      name: 'MacBook Pro 16',
      category: 'laptop',
      purchaseDate: '2025-01-01T00:00:00.000Z',
      purchasePrice: 2400,
      salvageValue: 400,
      usefulLifeYears: 4,
      depreciationMethod: 'straight_line'
    });
    Asset.findByIdOrTag = async () => asset;

    const res = await fetch(
      `${baseUrl}/api/v1/assets/AST-MBP-001/depreciation?asOfDate=2026-01-01T00:00:00.000Z`,
      {
        headers: { Authorization: `Bearer ${supportToken}` }
      }
    );
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.data.depreciation.yearlySchedule.length, 4);
    assert.strictEqual(body.data.depreciation.yearlySchedule[0].depreciationExpense, 500);
    assert.ok(body.data.depreciation.currentBookValue <= 1905);
  });

  test('POST /api/v1/licenses should create software license with availableSeats virtual', async () => {
    License.findOne = () => ({ select: () => ({ lean: async () => null }) });
    License.create = async (data) => new License({ _id: '6650a2b8e3f4123456789601', ...data });

    const res = await fetch(`${baseUrl}/api/v1/licenses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`
      },
      body: JSON.stringify({
        licenseCode: 'LIC-JB-2026',
        softwareName: 'JetBrains All Products',
        vendor: 'JetBrains',
        totalSeats: 25,
        annualCost: 6250,
        purchasedAt: '2026-01-01T00:00:00.000Z',
        expiresAt: '2027-01-01T00:00:00.000Z'
      })
    });
    const body = await res.json();

    assert.strictEqual(res.status, 201);
    assert.strictEqual(body.data.license.availableSeats, 25);
  });
});
