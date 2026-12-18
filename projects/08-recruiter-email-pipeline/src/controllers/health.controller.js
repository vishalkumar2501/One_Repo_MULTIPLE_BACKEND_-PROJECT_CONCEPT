const config = require('../config/env');
const { getConnectionState } = require('../config/db');
const { emailJobQueue } = require('../utils/jobQueue');
const ApiResponse = require('../utils/apiResponse');

const getHealth = (_req, res) => {
  const dbState = getConnectionState();

  ApiResponse.ok(
    res,
    {
      service: '08-recruiter-email-pipeline',
      status: 'UP',
      environment: config.env,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      database: dbState,
      queue: emailJobQueue.stats()
    },
    'Recruiter Email & Pipeline API is healthy'
  );
};

module.exports = { getHealth };
