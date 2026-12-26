const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/**
 * Immutable environment configuration for Project 11 (Real-Time Task & Team Collaboration API).
 */
const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '5010', 10),
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/realtime_task_collab_db',
  jwt: {
    secret: process.env.JWT_SECRET || 'default_dev_task_collab_jwt_secret_key_11100',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d'
  },
  sse: {
    heartbeatMs: parseInt(process.env.SSE_HEARTBEAT_MS || '25000', 10),
    replayBufferSize: parseInt(process.env.SSE_REPLAY_BUFFER_SIZE || '100', 10)
  },
  isProduction: process.env.NODE_ENV === 'production',
  isDevelopment: process.env.NODE_ENV === 'development' || !process.env.NODE_ENV
};

module.exports = Object.freeze(config);
