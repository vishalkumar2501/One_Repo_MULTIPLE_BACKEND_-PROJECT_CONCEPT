const http = require('http');
const app = require('./app');
const config = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');

let server;

function setupGracefulShutdown(httpServer) {
  let isShuttingDown = false;

  const shutdown = async (signal) => {
    if (isShuttingDown) return;
    isShuttingDown = true;

    console.log(`\n[Server] Received ${signal}. Initiating graceful shutdown...`);
    const forceExitTimeout = setTimeout(() => {
      process.exit(1);
    }, 10000);
    forceExitTimeout.unref();

    try {
      if (httpServer && httpServer.listening) {
        await new Promise((resolve, reject) => {
          httpServer.close((err) => (err ? reject(err) : resolve()));
        });
      }
      await disconnectDB();
      process.exit(0);
    } catch (err) {
      console.error('[Server] Error during graceful shutdown:', err);
      process.exit(1);
    }
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

async function startServer() {
  try {
    await connectDB();
  } catch (dbError) {
    console.error('[Bootstrap] Database connection failed:', dbError.message);
    if (config.isProduction) {
      process.exit(1);
    }
  }

  server = http.createServer(app);
  server.listen(config.port, () => {
    console.log('====================================================');
    console.log('🚀 Project 12: Distributed File Vault & Presigned Sharing API');
    console.log(`📡 Listening on Port : ${config.port}`);
    console.log(`🌱 Environment       : ${config.env}`);
    console.log(`❤️  Health Endpoint   : http://localhost:${config.port}/api/v1/health`);
    console.log('====================================================');
  });

  setupGracefulShutdown(server);
  return server;
}

if (require.main === module) {
  startServer();
}

module.exports = { app, startServer, setupGracefulShutdown };
