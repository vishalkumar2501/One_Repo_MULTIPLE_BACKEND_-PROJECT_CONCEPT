const config = require('../config/env');
const { getConnectionState } = require('../config/db');
const ApiResponse = require('../utils/apiResponse');

const getHealth = (_req, res) => {
  const dbState = getConnectionState();

  ApiResponse.ok(
    res,
    {
      service: '06-event-management-booking',
      status: 'UP',
      environment: config.env,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      database: dbState
    },
    'Event Management & Booking API is healthy'
  );
};

module.exports = { getHealth };
