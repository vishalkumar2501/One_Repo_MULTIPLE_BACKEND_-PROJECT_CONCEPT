const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const db = require('../src/config/db');
const User = require('../src/models/user.model');
const Product = require('../src/models/product.model');
const Order = require('../src/models/order.model');
const StockMovement = require('../src/models/stockMovement.model');
const { generateToken } = require('../src/utils/token');

describe('Project 04 - Batch Restock, Audit Log & Analytics Tests', () => {
  let server;
  let baseUrl;

  const staffUser = new User({
    _id: '6650a2b8e3f41234567890f1',
    name: 'Staff',
    email: 'staff@example.com',
    role: 'warehouse_staff',
    isActive: true
  });

  const managerUser = new User({
    _id: '6650a2b8e3f41234567890f2',
    name: 'Manager',
    email: 'manager@example.com',
    role: 'manager',
    isActive: true
  });

  const staffToken = generateToken({ id: staffUser._id.toString(), role: 'warehouse_staff' });
  const managerToken = generateToken({ id: managerUser._id.toString(), role: 'manager' });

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
      ProductFindByIdOrSku: Product.findByIdOrSku,
      ProductAggregate: Product.aggregate,
      OrderGetSalesAnalytics: Order.getSalesAnalytics,
      OrderAggregate: Order.aggregate,
      StockMovementRecord: StockMovement.recordMovement,
      StockMovementFind: StockMovement.find,
      StockMovementCount: StockMovement.countDocuments
    };

    db.withTransaction = async (work) => work({ id: 'mock-session' });
    User.findById = async (id) => {
      if (id === staffUser._id.toString()) return staffUser;
      if (id === managerUser._id.toString()) return managerUser;
      return null;
    };
  });

  afterEach(() => {
    db.withTransaction = originals.withTransaction;
    User.findById = originals.UserFindById;
    Product.findByIdOrSku = originals.ProductFindByIdOrSku;
    Product.aggregate = originals.ProductAggregate;
    Order.getSalesAnalytics = originals.OrderGetSalesAnalytics;
    Order.aggregate = originals.OrderAggregate;
    StockMovement.recordMovement = originals.StockMovementRecord;
    StockMovement.find = originals.StockMovementFind;
    StockMovement.countDocuments = originals.StockMovementCount;
  });

  test('POST /api/v1/products/restock/batch should forbid warehouse_staff (403) and succeed for manager (200)', async () => {
    const skuA = new Product({
      _id: '6650a2b8e3f4123456789111',
      sku: 'SKU-A',
      name: 'Item A',
      category: 'Hardware',
      price: 20,
      stockQuantity: 5
    });
    const skuB = new Product({
      _id: '6650a2b8e3f4123456789112',
      sku: 'SKU-B',
      name: 'Item B',
      category: 'Hardware',
      price: 30,
      stockQuantity: 2
    });
    skuA.save = async () => skuA;
    skuB.save = async () => skuB;

    Product.findByIdOrSku = async (id) => (id === 'SKU-A' ? skuA : skuB);
    const auditLogs = [];
    StockMovement.recordMovement = async (entry) => {
      auditLogs.push(entry);
      return entry;
    };

    const payload = {
      items: [
        { sku: 'SKU-A', quantity: 10 },
        { sku: 'SKU-B', quantity: 15 }
      ],
      reason: 'PO-9001 Arrival'
    };

    const staffRes = await fetch(`${baseUrl}/api/v1/products/restock/batch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`
      },
      body: JSON.stringify(payload)
    });
    assert.strictEqual(staffRes.status, 403);

    const mgrRes = await fetch(`${baseUrl}/api/v1/products/restock/batch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`
      },
      body: JSON.stringify(payload)
    });
    const body = await mgrRes.json();

    assert.strictEqual(mgrRes.status, 200);
    assert.strictEqual(body.data.restockedCount, 2);
    assert.strictEqual(skuA.stockQuantity, 15);
    assert.strictEqual(skuB.stockQuantity, 17);
    assert.strictEqual(auditLogs.length, 2);
    assert.strictEqual(auditLogs[0].type, 'restock');
  });

  test('GET /api/v1/products/movements/audit should return paginated stock movements', async () => {
    const mockMovements = [
      new StockMovement({
        product: '6650a2b8e3f4123456789111',
        sku: 'SKU-A',
        type: 'restock',
        quantityDelta: 10,
        previousStock: 5,
        newStock: 15
      })
    ];

    StockMovement.find = () => ({
      sort: () => ({
        skip: () => ({
          limit: () => ({
            populate: () => ({
              populate: async () => mockMovements
            })
          })
        })
      })
    });
    StockMovement.countDocuments = async () => 1;

    const res = await fetch(`${baseUrl}/api/v1/products/movements/audit?sku=SKU-A`, {
      headers: { Authorization: `Bearer ${staffToken}` }
    });
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.data.movements.length, 1);
    assert.strictEqual(body.data.movements[0].sku, 'SKU-A');
  });

  test('GET /api/v1/analytics/inventory should return inventory valuation summary', async () => {
    Product.aggregate = async () => [
      {
        summary: [
          {
            totalSkus: 4,
            totalPhysicalUnits: 100,
            totalReservedUnits: 12,
            totalRetailValue: 4500.5,
            totalCostValue: 2800.25,
            lowStockCount: 1,
            outOfStockCount: 0
          }
        ],
        byCategory: [{ _id: 'Electronics', skuCount: 4, totalUnits: 100, retailValue: 4500.5 }]
      }
    ];

    const res = await fetch(`${baseUrl}/api/v1/analytics/inventory`, {
      headers: { Authorization: `Bearer ${staffToken}` }
    });
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.data.summary.totalAvailableUnits, 88);
    assert.strictEqual(body.data.summary.totalRetailValue, 4500.5);
    assert.strictEqual(body.data.byCategory.length, 1);
  });

  test('GET /api/v1/analytics/orders should require manager role and return sales KPIs', async () => {
    const staffRes = await fetch(`${baseUrl}/api/v1/analytics/orders`, {
      headers: { Authorization: `Bearer ${staffToken}` }
    });
    assert.strictEqual(staffRes.status, 403);

    Order.getSalesAnalytics = async () => ({
      totalOrders: 5,
      grossRevenue: 1250,
      averageOrderValue: 250,
      byStatus: [{ _id: 'delivered', count: 3, revenue: 900 }]
    });
    Order.aggregate = async () => [
      { _id: 'SKU-A', name: 'Item A', unitsSold: 12, revenue: 240 }
    ];

    const mgrRes = await fetch(`${baseUrl}/api/v1/analytics/orders`, {
      headers: { Authorization: `Bearer ${managerToken}` }
    });
    const body = await mgrRes.json();

    assert.strictEqual(mgrRes.status, 200);
    assert.strictEqual(body.data.totalOrders, 5);
    assert.strictEqual(body.data.grossRevenue, 1250);
    assert.strictEqual(body.data.topSellingSkus[0]._id, 'SKU-A');
  });
});
