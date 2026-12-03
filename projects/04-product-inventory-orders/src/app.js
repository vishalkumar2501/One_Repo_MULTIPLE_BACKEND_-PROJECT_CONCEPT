const express = require('express');
const config = require('./config/env');
const healthRoutes = require('./routes/health.routes');
const authRoutes = require('./routes/auth.routes');
const productRoutes = require('./routes/product.routes');
const orderRoutes = require('./routes/order.routes');
const analyticsRoutes = require('./routes/analytics.routes');
const notFoundHandler = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');
const ApiResponse = require('./utils/apiResponse');

const app = express();

app.use(express.json({ limit: '20kb' }));
app.use(express.urlencoded({ extended: true, limit: '20kb' }));

if (config.isDevelopment && config.env !== 'test') {
  app.use((req, _res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
    next();
  });
}

app.get('/', (_req, res) => {
  ApiResponse.success(
    res,
    {
      project: '04-product-inventory-orders',
      version: '1.0.0',
      status: 'Online',
      concepts: [
        'Inventory Management & SKU Tracking',
        'Mongoose ACID Transactions',
        'Order State Machine',
        'Low-Stock Alerts',
        'Inventory Audit Trail & Valuation Analytics'
      ],
      endpoints: {
        health: '/api/v1/health',
        authRegister: '/api/v1/auth/register',
        authLogin: '/api/v1/auth/login',
        authMe: '/api/v1/auth/me',
        products: '/api/v1/products',
        lowStockAlerts: '/api/v1/products/alerts/low-stock',
        stockMovements: '/api/v1/products/movements/audit',
        batchRestock: '/api/v1/products/restock/batch',
        orders: '/api/v1/orders',
        inventoryAnalytics: '/api/v1/analytics/inventory',
        orderAnalytics: '/api/v1/analytics/orders'
      }
    },
    'Welcome to Product Inventory & Order API'
  );
});

app.use('/health', healthRoutes);
app.use('/api/v1/health', healthRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/products', productRoutes);
app.use('/api/v1/orders', orderRoutes);
app.use('/api/v1/analytics', analyticsRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
