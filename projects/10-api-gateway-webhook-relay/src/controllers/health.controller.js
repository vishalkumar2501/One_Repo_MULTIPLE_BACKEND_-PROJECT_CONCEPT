const config = require('../config/env');
const { getConnectionState } = require('../config/db');
const { gatewayRateLimiter } = require('../utils/rateLimiter');
const { gatewayCircuitBreaker } = require('../utils/circuitBreaker');
const ApiResponse = require('../utils/apiResponse');

const getHealth = (_req, res) => {
  const dbState = getConnectionState();

  ApiResponse.ok(
    res,
    {
      service: '10-api-gateway-webhook-relay',
      status: 'UP',
      environment: config.env,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      database: dbState,
      rateLimiter: gatewayRateLimiter.stats(),
      circuitBreakers: gatewayCircuitBreaker.snapshotAll()
    },
    'API Gateway, Webhook Relay & Notification Hub is healthy'
  );
};

module.exports = { getHealth };
