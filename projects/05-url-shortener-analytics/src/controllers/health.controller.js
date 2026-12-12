const config = require('../config/env');
const { getConnectionState } = require('../config/db');
const { urlCache } = require('../utils/cache');
const ApiResponse = require('../utils/apiResponse');

const getHealth = (_req, res) => {
  const dbState = getConnectionState();

  ApiResponse.ok(
    res,
    {
      service: '05-url-shortener-analytics',
      status: 'UP',
      environment: config.env,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      database: dbState,
      cache: urlCache.stats()
    },
    'URL Shortener & Analytics API is healthy'
  );
};

module.exports = { getHealth };
