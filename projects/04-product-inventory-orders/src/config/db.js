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

/**
 * Registers idempotent Mongoose connection lifecycle event listeners.
 */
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

/**
 * Connects to MongoDB with configurable exponential backoff retry logic.
 *
 * @param {string} [uri]
 * @param {Object} [options]
 * @returns {Promise<mongoose.Connection>}
 */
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

/**
 * Gracefully disconnects from MongoDB.
 */
async function disconnectDB() {
  isIntentionallyClosed = true;
  await mongoose.disconnect();
}

/**
 * Returns structured connection diagnostics.
 */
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
 * Executes `work(session)` inside a Mongoose ACID transaction.
 * Automatically commits on success and aborts on any thrown error.
 *
 * @param {Function} work - Async callback receiving `mongoose.ClientSession`
 * @returns {Promise<any>}
 */
async function withTransaction(work) {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const result = await work(session);
    await session.commitTransaction();
    return result;
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    await session.endSession();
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
