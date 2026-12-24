const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/**
 * Immutable environment configuration for Project 09 (Multi-Tenant SaaS Billing & Subscription API).
 */
const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '5008', 10),
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/saas_billing_db',
  jwt: {
    secret: process.env.JWT_SECRET || 'default_dev_saas_billing_jwt_secret_key_91000',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d'
  },
  webhook: {
    secret: process.env.PAYMENT_WEBHOOK_SECRET || 'default_dev_payment_webhook_hmac_secret_91000',
    toleranceSeconds: parseInt(process.env.WEBHOOK_TOLERANCE_SECONDS || '300', 10)
  },
  billing: {
    defaultCurrency: (process.env.DEFAULT_CURRENCY || 'USD').toUpperCase(),
    defaultTaxRateBps: parseInt(process.env.DEFAULT_TAX_RATE_BPS || '1000', 10),
    invoicePrefix: process.env.INVOICE_PREFIX || 'INV'
  },
  isProduction: process.env.NODE_ENV === 'production',
  isDevelopment: process.env.NODE_ENV === 'development' || !process.env.NODE_ENV
};

module.exports = Object.freeze(config);
