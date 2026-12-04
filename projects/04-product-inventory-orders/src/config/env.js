const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/**
 * Immutable environment configuration for Project 04 (Product Inventory & Order API).
 */
const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '5003', 10),
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/inventory_orders_db',
  jwt: {
    secret: process.env.JWT_SECRET || 'default_dev_inventory_orders_jwt_secret_key_24680',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d'
  },
  inventory: {
    defaultLowStockThreshold: parseInt(process.env.LOW_STOCK_DEFAULT_THRESHOLD || '10', 10)
  },
  isProduction: process.env.NODE_ENV === 'production',
  isDevelopment: process.env.NODE_ENV === 'development' || !process.env.NODE_ENV
};

module.exports = Object.freeze(config);
