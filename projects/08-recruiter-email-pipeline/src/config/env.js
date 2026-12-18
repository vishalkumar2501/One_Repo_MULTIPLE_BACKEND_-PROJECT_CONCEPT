const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/**
 * Immutable environment configuration for Project 08 (Recruiter Email & Pipeline API).
 */
const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '5007', 10),
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/recruiter_pipeline_db',
  jwt: {
    secret: process.env.JWT_SECRET || 'default_dev_recruiter_pipeline_jwt_secret_key_68024',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d'
  },
  webhook: {
    secret: process.env.WEBHOOK_SECRET || 'default_dev_email_webhook_hmac_secret_24680'
  },
  email: {
    from: process.env.EMAIL_FROM || 'recruiting@talentflow.local',
    companyName: process.env.COMPANY_NAME || 'TalentFlow Engineering'
  },
  queue: {
    maxRetries: parseInt(process.env.QUEUE_MAX_RETRIES || '3', 10),
    retryDelayMs: parseInt(process.env.QUEUE_RETRY_DELAY_MS || '50', 10)
  },
  isProduction: process.env.NODE_ENV === 'production',
  isDevelopment: process.env.NODE_ENV === 'development' || !process.env.NODE_ENV
};

module.exports = Object.freeze(config);
