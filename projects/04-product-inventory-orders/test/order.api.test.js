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

describe('Project 04 - ACID Orders & Order State Machine Tests', () => {
  let server;
  let baseUrl;

  const customerUser = new User({
    _id: '6650a2b8e3f41234567890e1',
    name: 'Alice Customer',
    email: 'alice@example.com',
    role: 'customer',
    isActive: true
  });

  const otherCustomer = new User({
    _id: '6650a2b8e3f41234567890e2',
    name: 'Bob Customer',
    email: 'bob@example.com',
    role: 'customer',
    isActive: true
  });

  const staffUser = new User({
    _id: '6650a2b8e3f41234567890e3',
    name: 'Warehouse Staff',
    email: 'staff@example.com',
    role: 'warehouse_staff',
    isActive: true
  });

  const managerUser = new User({
    _id: '6650a2b8e3f41234567890e4',
    name: 'Store Manager',
    email: 'manager@example.com',
    role: 'manager',
    isActive: true
  });

  const customerToken = generateToken({ id: customerUser._id.toString(), role: 'customer' });
  const otherCustomerToken = generateToken({ id: otherCustomer._id.toString(), role: 'customer' });
  const staffToken = generateToken({ id: staffUser._id.toString(), role: 'warehouse_staff' });
  const managerToken = generateToken({ id: managerUser._id.toString(), role: 'manager' });

  const shippingAddress = {
    street: '123 Tech Park',
    city: 'Bengaluru',
    state: 'KA',
    postalCode: '560001',
    country: 'India'
  };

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
      OrderCreate: Order.create,
      OrderFind: Order.find,
      OrderCount: Order.countDocuments,
      OrderFindById: Order.findById,
      StockMovementRecord: StockMovement.recordMovement
    };

    // Execute transaction callback with a mock session object
    db.withTransaction = async (work) => work({ id: 'mock-session' });
    StockMovement.recordMovement = async () => null;

    User.findById = async (id) => {
      if (id === customerUser._id.toString()) return customerUser;
      if (id === otherCustomer._id.toString()) return otherCustomer;
      if (id === staffUser._id.toString()) return staffUser;
      if (id === managerUser._id.toString()) return managerUser;
      return null;
    };
  });

  afterEach(() => {
    db.withTransaction = originals.withTransaction;
    User.findById = originals.UserFindById;
    Product.findByIdOrSku = originals.ProductFindByIdOrSku;
    Order.create = originals.OrderCreate;
    Order.find = originals.OrderFind;
    Order.countDocuments = originals.OrderCount;
    Order.findById = originals.OrderFindById;
    StockMovement.recordMovement = originals.StockMovementRecord;
  });

  describe('Order Model & State Machine', () => {
    test('should compute item subtotals, totalAmount, and initial statusHistory on validate', async () => {
      const order = new Order({
        customer: customerUser._id,
        items: [
          {
            product: '6650a2b8e3f4123456789101',
            sku: 'LAP-001',
            name: 'Pro Laptop',
            unitPrice: 1200,
            quantity: 2,
            subtotal: 0
          }
        ],
        totalAmount: 0,
        shippingAddress
      });

      await order.validate();
      assert.ok(order.orderNumber.startsWith('ORD-'));
      assert.strictEqual(order.items[0].subtotal, 2400);
      assert.strictEqual(order.totalAmount, 2400);
      assert.strictEqual(order.statusHistory.length, 1);
      assert.strictEqual(order.statusHistory[0].status, 'pending');
    });

    test('transitionTo() should enforce strict finite state machine rules', () => {
      const order = new Order({
        orderNumber: 'ORD-20261203-AAAAAA',
        customer: customerUser._id,
        items: [
          {
            product: '6650a2b8e3f4123456789101',
            sku: 'LAP-001',
            name: 'Pro Laptop',
            unitPrice: 500,
            quantity: 1,
            subtotal: 500
          }
        ],
        totalAmount: 500,
        status: 'pending'
      });

      assert.throws(() => order.transitionTo('shipped'), /Invalid order transition/);

      order.transitionTo('confirmed', staffUser._id, 'Payment captured');
      assert.strictEqual(order.status, 'confirmed');
      assert.strictEqual(order.paymentStatus, 'paid');

      order.transitionTo('processing', staffUser._id);
      order.transitionTo('shipped', staffUser._id);
      assert.ok(order.shippedAt);

      order.transitionTo('delivered', staffUser._id);
      assert.ok(order.deliveredAt);

      // Cannot cancel after delivered; only refund is allowed
      assert.throws(() => order.transitionTo('cancelled'), /Invalid order transition/);
      order.transitionTo('refunded', managerUser._id, 'Customer return');
      assert.strictEqual(order.paymentStatus, 'refunded');
    });
  });

  describe('Order ACID Creation, State Transitions & Rollbacks', () => {
    test('POST /api/v1/orders should reserve stock atomically and return 201', async () => {
      const product = new Product({
        _id: '6650a2b8e3f4123456789101',
        sku: 'MOUSE-PRO-01',
        name: 'Wireless Mouse',
        category: 'Peripherals',
        price: 49.5,
        stockQuantity: 10,
        reservedQuantity: 1,
        isActive: true
      });
      product.save = async () => product;

      const recordedMovements = [];
      StockMovement.recordMovement = async (payload) => {
        recordedMovements.push(payload);
        return payload;
      };

      Product.findByIdOrSku = async () => product;
      Order.create = async ([payload]) => [
        new Order({ _id: '6650a2b8e3f4123456789801', ...payload })
      ];

      const res = await fetch(`${baseUrl}/api/v1/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${customerToken}`
        },
        body: JSON.stringify({
          items: [{ sku: 'MOUSE-PRO-01', quantity: 3 }],
          shippingAddress
        })
      });
      const body = await res.json();

      assert.strictEqual(res.status, 201);
      assert.strictEqual(product.reservedQuantity, 4);
      assert.strictEqual(body.data.order.totalAmount, 148.5);
      assert.strictEqual(recordedMovements.length, 1);
      assert.strictEqual(recordedMovements[0].type, 'reservation');
    });

    test('POST /api/v1/orders should fail with 400 when available stock is insufficient', async () => {
      const product = new Product({
        _id: '6650a2b8e3f4123456789101',
        sku: 'MOUSE-PRO-01',
        name: 'Wireless Mouse',
        category: 'Peripherals',
        price: 49.5,
        stockQuantity: 5,
        reservedQuantity: 4,
        isActive: true
      });
      Product.findByIdOrSku = async () => product;

      const res = await fetch(`${baseUrl}/api/v1/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${customerToken}`
        },
        body: JSON.stringify({
          items: [{ sku: 'MOUSE-PRO-01', quantity: 2 }],
          shippingAddress
        })
      });

      assert.strictEqual(res.status, 400);
      assert.strictEqual(product.reservedQuantity, 4);
    });

    test('PATCH /api/v1/orders/:id/status should deduct physical and reserved stock when shipped', async () => {
      const product = new Product({
        _id: '6650a2b8e3f4123456789101',
        sku: 'MOUSE-PRO-01',
        name: 'Wireless Mouse',
        category: 'Peripherals',
        price: 50,
        stockQuantity: 10,
        reservedQuantity: 3
      });
      product.save = async () => product;

      const order = new Order({
        _id: '6650a2b8e3f4123456789801',
        orderNumber: 'ORD-20261203-SHIP01',
        customer: customerUser._id,
        items: [
          {
            product: product._id,
            sku: product.sku,
            name: product.name,
            unitPrice: 50,
            quantity: 3,
            subtotal: 150
          }
        ],
        totalAmount: 150,
        status: 'processing'
      });
      order.save = async () => order;

      Order.findById = async () => order;
      Product.findByIdOrSku = async () => product;

      const res = await fetch(`${baseUrl}/api/v1/orders/6650a2b8e3f4123456789801/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffToken}`
        },
        body: JSON.stringify({ status: 'shipped', note: 'Dispatched via BlueDart' })
      });
      const body = await res.json();

      assert.strictEqual(res.status, 200);
      assert.strictEqual(body.data.order.status, 'shipped');
      assert.strictEqual(product.stockQuantity, 7);
      assert.strictEqual(product.reservedQuantity, 0);
    });

    test('POST /api/v1/orders/:id/cancel should release reserved stock and block other customers (403)', async () => {
      const product = new Product({
        _id: '6650a2b8e3f4123456789101',
        sku: 'MOUSE-PRO-01',
        name: 'Wireless Mouse',
        category: 'Peripherals',
        price: 50,
        stockQuantity: 10,
        reservedQuantity: 2
      });
      product.save = async () => product;

      const order = new Order({
        _id: '6650a2b8e3f4123456789801',
        orderNumber: 'ORD-20261203-CANC01',
        customer: customerUser._id,
        items: [
          {
            product: product._id,
            sku: product.sku,
            name: product.name,
            unitPrice: 50,
            quantity: 2,
            subtotal: 100
          }
        ],
        totalAmount: 100,
        status: 'pending'
      });
      order.save = async () => order;

      Order.findById = async () => order;
      Product.findByIdOrSku = async () => product;

      const forbiddenRes = await fetch(
        `${baseUrl}/api/v1/orders/6650a2b8e3f4123456789801/cancel`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${otherCustomerToken}`
          },
          body: JSON.stringify({ reason: 'Not my order' })
        }
      );
      assert.strictEqual(forbiddenRes.status, 403);

      const cancelRes = await fetch(
        `${baseUrl}/api/v1/orders/6650a2b8e3f4123456789801/cancel`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${customerToken}`
          },
          body: JSON.stringify({ reason: 'Changed mind' })
        }
      );
      const body = await cancelRes.json();

      assert.strictEqual(cancelRes.status, 200);
      assert.strictEqual(body.data.order.status, 'cancelled');
      assert.strictEqual(product.reservedQuantity, 0);
    });
  });
});
