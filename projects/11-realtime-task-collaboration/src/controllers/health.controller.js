const config = require('../config/env');
const { getConnectionState } = require('../config/db');
const { workspaceEventBus } = require('../utils/eventBus');
const ApiResponse = require('../utils/apiResponse');

const getHealth = (_req, res) => {
  const dbState = getConnectionState();

  ApiResponse.ok(
    res,
    {
      service: '11-realtime-task-collaboration',
      status: 'UP',
      environment: config.env,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      database: dbState,
      realtimeSse: workspaceEventBus.stats()
    },
    'Real-Time Task & Team Collaboration API is healthy'
  );
};

module.exports = { getHealth };
