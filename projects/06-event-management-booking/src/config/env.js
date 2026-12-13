const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/**
 * Immutable environment configuration for Project 06 (Event Management & Booking API).
 */
const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '5005', 10),
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/event_booking_db',
  jwt: {
    secret: process.env.JWT_SECRET || 'default_dev_event_booking_jwt_secret_key_46802',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d'
  },
  qr: {
    signingSecret: process.env.QR_SIGNING_SECRET || 'default_dev_qr_ticket_hmac_secret_97531'
  },
  booking: {
    holdTtlSeconds: parseInt(process.env.BOOKING_HOLD_TTL_SECONDS || '600', 10)
  },
  email: {
    from: process.env.EMAIL_FROM || 'tickets@eventplatform.local'
  },
  isProduction: process.env.NODE_ENV === 'production',
  isDevelopment: process.env.NODE_ENV === 'development' || !process.env.NODE_ENV
};

module.exports = Object.freeze(config);
