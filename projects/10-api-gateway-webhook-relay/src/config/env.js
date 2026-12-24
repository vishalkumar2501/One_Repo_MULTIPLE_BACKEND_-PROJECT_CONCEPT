const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/**
 * Immutable environment configuration for Project 10 (API Gateway, Webhook Relay & Notification Hub).
 */
const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '5009', 10),
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/gateway_webhook_relay_db',
  jwt: {
    secret: process.env.JWT_SECRET || 'default_dev_gateway_relay_jwt_secret_key_10100',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d'
  },
  gateway: {
    apiKeyPepper: process.env.API_KEY_PEPPER || 'default_dev_gateway_api_key_pepper_10100',
    rateLimitCapacity: parseInt(process.env.RATE_LIMIT_CAPACITY || '60', 10),
    rateLimitRefillPerSec: parseFloat(process.env.RATE_LIMIT_REFILL_PER_SEC || '1')
  },
  circuitBreaker: {
    failureThreshold: parseInt(process.env.CB_FAILURE_THRESHOLD || '3', 10),
    resetTimeoutMs: parseInt(process.env.CB_RESET_TIMEOUT_MS || '15000', 10)
  },
  relay: {
    maxRetries: parseInt(process.env.RELAY_MAX_RETRIES || '3', 10),
    baseDelayMs: parseInt(process.env.RELAY_BASE_DELAY_MS || '40', 10),
    timeoutMs: parseInt(process.env.RELAY_TIMEOUT_MS || '5000', 10)
  },
  isProduction: process.env.NODE_ENV === 'production',
  isDevelopment: process.env.NODE_ENV === 'development' || !process.env.NODE_ENV
};

module.exports = Object.freeze(config);
