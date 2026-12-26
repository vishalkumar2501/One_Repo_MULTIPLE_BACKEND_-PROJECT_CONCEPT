const mongoose = require('mongoose');
const config = require('./env');

const readyStateMap = Object.freeze({
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
  99: 'uninitialized'
});

let isEventListenersRegistered = false;
let isIntentionallyClosed = false;

function registerConnectionEventListeners() {
  if (isEventListenersRegistered) return;

  mongoose.connection.on('connected', () => {
    console.log(`[MongoDB] Connected -> Host: ${mongoose.connection.host}, DB: ${mongoose.connection.name}`);
  });

  mongoose.connection.on('error', (err) => {
    console.error(`[MongoDB] Connection error: ${err.message}`);
  });

  mongoose.connection.on('disconnected', () => {
    if (!isIntentionallyClosed) {
      console.warn('[MongoDB] Connection lost unexpectedly.');
    } else {
      console.log('[MongoDB] Connection closed gracefully.');
    }
  });

  isEventListenersRegistered = true;
}

async function connectDB(uri = config.mongoUri, options = {}) {
  const maxRetries = options.maxRetries !== undefined ? options.maxRetries : 5;
  const initialDelayMs = options.initialDelayMs || 2000;
  const backoffMultiplier = options.backoffMultiplier || 1.5;

  registerConnectionEventListeners();
  isIntentionallyClosed = false;

  const mongooseOptions = {
    serverSelectionTimeoutMS: options.serverSelectionTimeoutMS || 5000,
    autoIndex: config.isDevelopment,
    ...options.mongooseOptions
  };

  let attempt = 0;
  let currentDelay = initialDelayMs;

  while (attempt < maxRetries) {
    attempt += 1;
    try {
      const conn = await mongoose.connect(uri, mongooseOptions);
      return conn.connection;
    } catch (error) {
      if (attempt >= maxRetries) {
        throw new Error(`Failed to connect to MongoDB after ${maxRetries} attempts: ${error.message}`);
      }
      await new Promise((resolve) => setTimeout(resolve, currentDelay));
      currentDelay = Math.round(currentDelay * backoffMultiplier);
    }
  }
}

async function disconnectDB() {
  isIntentionallyClosed = true;
  await mongoose.disconnect();
}

function getConnectionState() {
  const readyState = mongoose.connection.readyState;
  return {
    readyState,
    status: readyStateMap[readyState] || 'unknown',
    host: mongoose.connection.host || null,
    name: mongoose.connection.name || null
  };
}

/**
 * Executes an async callback inside a MongoDB ACID transaction when supported,
 * gracefully falling back to direct execution on standalone instances or unit mocks.
 */
async function withTransaction(fn) {
  if (mongoose.connection.readyState !== 1) {
    return fn(null);
  }

  let session = null;
  try {
    session = await mongoose.startSession();
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } catch (error) {
    if (error && /Transaction numbers are only allowed on a replica set/i.test(error.message)) {
      return fn(null);
    }
    throw error;
  } finally {
    if (session) {
      await session.endSession();
    }
  }
}

module.exports = {
  connectDB,
  disconnectDB,
  getConnectionState,
  registerConnectionEventListeners,
  withTransaction,
  readyStateMap
};
