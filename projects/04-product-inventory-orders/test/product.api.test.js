const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const Product = require('../src/models/product.model');
const StockMovement = require('../src/models/stockMovement.model');
const { generateToken } = require('../src/utils/token');

describe('Project 04 - Product, SKU Inventory & Low-Stock Alert Tests', () => {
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

  const adminUser = new User({
    _id: '6650a2b8e3f41234567890d3',
    name: 'Admin',
    email: 'admin@example.com',
    role: 'admin',
    isActive: true
  });

  const customerToken = generateToken({ id: customerUser._id.toString(), role: 'customer' });
  const staffToken = generateToken({ id: staffUser._id.toString(), role: 'warehouse_staff' });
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
      UserFindById: User.findById,
      ProductFind: Product.find,
      ProductCount: Product.countDocuments,
      ProductFindOne: Product.findOne,
      ProductFindById: Product.findById,
      ProductFindByIdOrSku: Product.findByIdOrSku,
      ProductFindLowStock: Product.findLowStockProducts,
      ProductCreate: Product.create,
      ProductDeleteOne: Product.deleteOne,
      StockMovementRecord: StockMovement.recordMovement
    };

    StockMovement.recordMovement = async () => null;
    User.findById = async (id) => {
      if (id === customerUser._id.toString()) return customerUser;
      if (id === staffUser._id.toString()) return staffUser;
      if (id === adminUser._id.toString()) return adminUser;
      return null;
    };
  });

  afterEach(() => {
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
  });

  describe('Product Model Validation & Stock Logic', () => {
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

    test('reserveStock(), releaseStock(), and adjustStock() should enforce invariants', () => {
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

      product.releaseStock(2);
      assert.strictEqual(product.reservedQuantity, 2);

      product.adjustStock(5);
      assert.strictEqual(product.stockQuantity, 15);
    });
  });

  describe('Inventory API Endpoints', () => {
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

    test('POST /api/v1/products should allow warehouse_staff to create SKU (201)', async () => {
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
      assert.strictEqual(body.data.product.stockStatus, 'in_stock');
    });

    test('PATCH /api/v1/products/:id/stock should adjust physical stock and return status', async () => {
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
    });

    test('GET /api/v1/products/alerts/low-stock should return low stock products for staff', async () => {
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

      const res = await fetch(`${baseUrl}/api/v1/products/alerts/low-stock`, {
        headers: { Authorization: `Bearer ${staffToken}` }
      });
      const body = await res.json();

      assert.strictEqual(res.status, 200);
      assert.strictEqual(body.data.count, 1);
      assert.strictEqual(body.data.products[0].stockStatus, 'low_stock');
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
