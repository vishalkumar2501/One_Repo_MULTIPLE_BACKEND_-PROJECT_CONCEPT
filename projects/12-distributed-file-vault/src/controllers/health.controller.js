const config = require('../config/env');
const { getConnectionState } = require('../config/db');
const { vaultStorage } = require('../utils/storageEngine');
const ApiResponse = require('../utils/apiResponse');

const getHealth = (_req, res) => {
  const dbState = getConnectionState();

  ApiResponse.ok(
    res,
    {
      service: '12-distributed-file-vault',
      status: 'UP',
      environment: config.env,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      database: dbState,
      casStorage: vaultStorage.stats()
    },
    'Distributed File Vault & Presigned Sharing API is healthy'
  );
};

module.exports = { getHealth };
