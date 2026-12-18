const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/**
 * Immutable environment configuration for Project 07 (Asset Management API).
 */
const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '5006', 10),
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/asset_management_db',
  jwt: {
    secret: process.env.JWT_SECRET || 'default_dev_asset_management_jwt_secret_key_57913',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d'
  },
  assets: {
    defaultUsefulLifeYears: parseInt(process.env.DEFAULT_USEFUL_LIFE_YEARS || '3', 10),
    warrantyAlertDays: parseInt(process.env.WARRANTY_ALERT_DAYS || '30', 10)
  },
  isProduction: process.env.NODE_ENV === 'production',
  isDevelopment: process.env.NODE_ENV === 'development' || !process.env.NODE_ENV
};

module.exports = Object.freeze(config);
