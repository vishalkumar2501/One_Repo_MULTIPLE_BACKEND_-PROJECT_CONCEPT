const config = require('../config/env');
const { getConnectionState } = require('../config/db');
const ApiResponse = require('../utils/apiResponse');

const getHealth = (_req, res) => {
  const dbState = getConnectionState();

  ApiResponse.ok(
    res,
    {
      service: '04-product-inventory-orders',
      status: 'UP',
      environment: config.env,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      database: dbState
    },
    'Product Inventory & Order API is healthy'
  );
};

module.exports = { getHealth };
