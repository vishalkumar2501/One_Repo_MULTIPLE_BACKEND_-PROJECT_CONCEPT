const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const db = require('../src/config/db');
const User = require('../src/models/user.model');
const Product = require('../src/models/product.model');
const StockMovement = require('../src/models/stockMovement.model');
const { generateToken } = require('../src/utils/token');

describe('Project 04 - Product, SKU Inventory, Audit & Batch Restock Tests', () => {
  let server;
  let baseUrl;

  const customerUser = new User({
    _id: '6650a2b8e3f41234567890d1',
    name: 'Customer',
    email: 'cust@example.com',
    role: 'customer',
    isActive: true
  });

  const staffUser = new User({
    _id: '6650a2b8e3f41234567890d2',
    name: 'Warehouse Staff',
    email: 'staff@example.com',
    role: 'warehouse_staff',
    isActive: true
  });

  const managerUser = new User({
    _id: '6650a2b8e3f41234567890d3',
    name: 'Manager',
    email: 'manager@example.com',
    role: 'manager',
    isActive: true
  });

  const adminUser = new User({
    _id: '6650a2b8e3f41234567890d4',
    name: 'Admin',
    email: 'admin@example.com',
    role: 'admin',
    isActive: true
  });

  const customerToken = generateToken({ id: customerUser._id.toString(), role: 'customer' });
  const staffToken = generateToken({ id: staffUser._id.toString(), role: 'warehouse_staff' });
  const managerToken = generateToken({ id: managerUser._id.toString(), role: 'manager' });
  const adminToken = generateToken({ id: adminUser._id.toString(), role: 'admin' });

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
      ProductFind: Product.find,
      ProductCount: Product.countDocuments,
      ProductFindOne: Product.findOne,
      ProductFindById: Product.findById,
      ProductFindByIdOrSku: Product.findByIdOrSku,
      ProductFindLowStock: Product.findLowStockProducts,
      ProductCreate: Product.create,
      ProductDeleteOne: Product.deleteOne,
      StockMovementRecord: StockMovement.recordMovement,
      StockMovementFind: StockMovement.find,
      StockMovementCount: StockMovement.countDocuments
    };

    db.withTransaction = async (work) => work({ id: 'mock-session' });
    StockMovement.recordMovement = async () => null;
    User.findById = async (id) => {
      if (id === customerUser._id.toString()) return customerUser;
      if (id === staffUser._id.toString()) return staffUser;
      if (id === managerUser._id.toString()) return managerUser;
      if (id === adminUser._id.toString()) return adminUser;
      return null;
    };
  });

  afterEach(() => {
    db.withTransaction = originals.withTransaction;
    User.findById = originals.UserFindById;
    Product.find = originals.ProductFind;
    Product.countDocuments = originals.ProductCount;
    Product.findOne = originals.ProductFindOne;
    Product.findById = originals.ProductFindById;
    Product.findByIdOrSku = originals.ProductFindByIdOrSku;
    Product.findLowStockProducts = originals.ProductFindLowStock;
    Product.create = originals.ProductCreate;
    Product.deleteOne = originals.ProductDeleteOne;
    StockMovement.recordMovement = originals.StockMovementRecord;
    StockMovement.find = originals.StockMovementFind;
    StockMovement.countDocuments = originals.StockMovementCount;
  });

  describe('Product Model Validation & Stock Invariants', () => {
    test('should compute availableQuantity and stockStatus virtuals accurately', async () => {
      const product = new Product({
        sku: 'elec-mon-001',
        name: '27-inch 4K Monitor',
        category: 'Electronics',
        price: 399.99,
        stockQuantity: 15,
        reservedQuantity: 6,
        lowStockThreshold: 10
      });

      await product.validate();
      assert.strictEqual(product.sku, 'ELEC-MON-001');
      assert.strictEqual(product.availableQuantity, 9);
      assert.strictEqual(product.stockStatus, 'low_stock');
    });

    test('reserveStock(), releaseStock(), fulfillReservedStock(), and adjustStock() enforce invariants', () => {
      const product = new Product({
        sku: 'KEYB-MECH-01',
        name: 'Mechanical Keyboard',
        category: 'Peripherals',
        price: 129,
        stockQuantity: 10,
        reservedQuantity: 0
      });

      product.reserveStock(4);
      assert.strictEqual(product.reservedQuantity, 4);
      assert.strictEqual(product.availableQuantity, 6);

      assert.throws(() => product.reserveStock(7), /Insufficient available stock/);
      assert.throws(() => product.adjustStock(-7), /below currently reserved/);

      product.releaseStock(1);
      assert.strictEqual(product.reservedQuantity, 3);

      product.fulfillReservedStock(3);
      assert.strictEqual(product.reservedQuantity, 0);
      assert.strictEqual(product.stockQuantity, 7);

      product.adjustStock(5);
      assert.strictEqual(product.stockQuantity, 12);
    });
  });

  describe('Inventory, Batch Restock & Audit API Endpoints', () => {
    test('POST /api/v1/products should forbid customer role (403)', async () => {
      const res = await fetch(`${baseUrl}/api/v1/products`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${customerToken}`
        },
        body: JSON.stringify({
          sku: 'TEST-SKU-01',
          name: 'Test Item',
          category: 'General',
          price: 10,
          stockQuantity: 5
        })
      });

      assert.strictEqual(res.status, 403);
    });

    test('POST /api/v1/products should allow warehouse_staff to create SKU and log initial movement', async () => {
      const movements = [];
      StockMovement.recordMovement = async (entry) => {
        movements.push(entry);
        return entry;
      };
      Product.findOne = () => ({ select: () => ({ lean: async () => null }) });
      Product.create = async (payload) => new Product({ _id: '6650a2b8e3f4123456789601', ...payload });

      const res = await fetch(`${baseUrl}/api/v1/products`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffToken}`
        },
        body: JSON.stringify({
          sku: 'desk-lamp-01',
          name: 'LED Desk Lamp',
          category: 'Office',
          price: 45,
          stockQuantity: 25
        })
      });
      const body = await res.json();

      assert.strictEqual(res.status, 201);
      assert.strictEqual(body.data.product.sku, 'DESK-LAMP-01');
      assert.strictEqual(movements.length, 1);
      assert.strictEqual(movements[0].type, 'initial');
    });

    test('PATCH /api/v1/products/:id/stock should adjust physical stock and log movement', async () => {
      const movements = [];
      StockMovement.recordMovement = async (entry) => {
        movements.push(entry);
        return entry;
      };
      const product = new Product({
        _id: '6650a2b8e3f4123456789601',
        sku: 'DESK-LAMP-01',
        name: 'LED Desk Lamp',
        category: 'Office',
        price: 45,
        stockQuantity: 12,
        lowStockThreshold: 10
      });
      product.save = async () => product;
      Product.findById = async () => product;

      const res = await fetch(`${baseUrl}/api/v1/products/6650a2b8e3f4123456789601/stock`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffToken}`
        },
        body: JSON.stringify({ delta: -4, reason: 'Manual audit adjustment' })
      });
      const body = await res.json();

      assert.strictEqual(res.status, 200);
      assert.strictEqual(body.data.adjustment.newStockQuantity, 8);
      assert.strictEqual(body.data.adjustment.stockStatus, 'low_stock');
      assert.strictEqual(movements[0].type, 'adjustment');
    });

    test('POST /api/v1/products/restock/batch should require manager role and restock atomically', async () => {
      const skuA = new Product({
        _id: '6650a2b8e3f4123456789111',
        sku: 'SKU-A',
        name: 'Item A',
        category: 'Hardware',
        price: 20,
        stockQuantity: 5
      });
      skuA.save = async () => skuA;
      Product.findByIdOrSku = async () => skuA;

      const staffRes = await fetch(`${baseUrl}/api/v1/products/restock/batch`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffToken}`
        },
        body: JSON.stringify({ items: [{ sku: 'SKU-A', quantity: 10 }] })
      });
      assert.strictEqual(staffRes.status, 403);

      const mgrRes = await fetch(`${baseUrl}/api/v1/products/restock/batch`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${managerToken}`
        },
        body: JSON.stringify({ items: [{ sku: 'SKU-A', quantity: 10 }], reason: 'PO-101' })
      });
      const body = await mgrRes.json();

      assert.strictEqual(mgrRes.status, 200);
      assert.strictEqual(body.data.restockedCount, 1);
      assert.strictEqual(skuA.stockQuantity, 15);
    });

    test('GET /api/v1/products/movements/audit and /alerts/low-stock should work for staff', async () => {
      Product.findLowStockProducts = async () => [
        new Product({
          _id: '6650a2b8e3f4123456789602',
          sku: 'CABLE-USBC-01',
          name: 'USB-C Cable',
          category: 'Accessories',
          price: 15,
          stockQuantity: 3,
          lowStockThreshold: 10
        })
      ];

      const alertRes = await fetch(`${baseUrl}/api/v1/products/alerts/low-stock`, {
        headers: { Authorization: `Bearer ${staffToken}` }
      });
      const alertBody = await alertRes.json();
      assert.strictEqual(alertRes.status, 200);
      assert.strictEqual(alertBody.data.count, 1);

      StockMovement.find = () => ({
        sort: () => ({
          skip: () => ({
            limit: () => ({
              populate: () => ({
                populate: async () => [
                  new StockMovement({
                    product: '6650a2b8e3f4123456789602',
                    sku: 'CABLE-USBC-01',
                    type: 'restock',
                    quantityDelta: 10,
                    previousStock: 3,
                    newStock: 13
                  })
                ]
              })
            })
          })
        })
      });
      StockMovement.countDocuments = async () => 1;

      const auditRes = await fetch(`${baseUrl}/api/v1/products/movements/audit`, {
        headers: { Authorization: `Bearer ${staffToken}` }
      });
      const auditBody = await auditRes.json();
      assert.strictEqual(auditRes.status, 200);
      assert.strictEqual(auditBody.data.movements.length, 1);
    });

    test('DELETE /api/v1/products/:id should require admin role', async () => {
      Product.findById = async () =>
        new Product({
          _id: '6650a2b8e3f4123456789601',
          sku: 'DESK-LAMP-01',
          name: 'LED Desk Lamp',
          category: 'Office',
          price: 45,
          stockQuantity: 10
        });
      Product.deleteOne = async () => ({ deletedCount: 1 });

      const forbiddenRes = await fetch(`${baseUrl}/api/v1/products/6650a2b8e3f4123456789601`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${staffToken}` }
      });
      assert.strictEqual(forbiddenRes.status, 403);

      const adminRes = await fetch(`${baseUrl}/api/v1/products/6650a2b8e3f4123456789601`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(adminRes.status, 200);
    });
  });
});
