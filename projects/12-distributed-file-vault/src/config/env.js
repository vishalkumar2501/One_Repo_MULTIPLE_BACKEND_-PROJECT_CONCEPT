const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/**
 * Immutable environment configuration for Project 12 (Distributed File Vault & Presigned Sharing API).
 */
const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '5011', 10),
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/distributed_file_vault_db',
  jwt: {
    secret: process.env.JWT_SECRET || 'default_dev_file_vault_jwt_secret_key_12100',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d'
  },
  presign: {
    secret: process.env.PRESIGN_SECRET || 'default_dev_presign_hmac_secret_12100',
    defaultTtlSec: parseInt(process.env.DEFAULT_PRESIGN_TTL_SEC || '900', 10)
  },
  storage: {
    maxChunkBytes: parseInt(process.env.MAX_CHUNK_BYTES || '5242880', 10),
    uploadSessionTtlSec: parseInt(process.env.UPLOAD_SESSION_TTL_SEC || '3600', 10)
  },
  isProduction: process.env.NODE_ENV === 'production',
  isDevelopment: process.env.NODE_ENV === 'development' || !process.env.NODE_ENV
};

module.exports = Object.freeze(config);
