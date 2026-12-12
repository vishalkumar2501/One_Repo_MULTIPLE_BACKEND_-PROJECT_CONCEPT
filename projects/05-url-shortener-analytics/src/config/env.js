const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/**
 * Immutable environment configuration for Project 05 (URL Shortener & Analytics API).
 */
const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '5004', 10),
  baseUrl: process.env.BASE_URL || `http://localhost:${process.env.PORT || '5004'}`,
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/url_shortener_db',
  jwt: {
    secret: process.env.JWT_SECRET || 'default_dev_url_shortener_jwt_secret_key_35791',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d'
  },
  cache: {
    ttlMs: parseInt(process.env.CACHE_TTL_MS || '300000', 10), // 5 minutes
    maxItems: parseInt(process.env.CACHE_MAX_ITEMS || '1000', 10)
  },
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000', 10),
    maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '60', 10)
  },
  isProduction: process.env.NODE_ENV === 'production',
  isDevelopment: process.env.NODE_ENV === 'development' || !process.env.NODE_ENV
};

module.exports = Object.freeze(config);
