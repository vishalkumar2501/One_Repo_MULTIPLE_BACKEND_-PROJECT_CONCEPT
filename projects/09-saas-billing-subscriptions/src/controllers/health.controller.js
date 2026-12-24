const config = require('../config/env');
const { getConnectionState } = require('../config/db');
const ApiResponse = require('../utils/apiResponse');

const getHealth = (_req, res) => {
  const dbState = getConnectionState();

  ApiResponse.ok(
    res,
    {
      service: '09-saas-billing-subscriptions',
      status: 'UP',
      environment: config.env,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      database: dbState,
      billingConfig: {
        defaultCurrency: config.billing.defaultCurrency,
        defaultTaxRateBps: config.billing.defaultTaxRateBps,
        invoicePrefix: config.billing.invoicePrefix
      }
    },
    'Multi-Tenant SaaS Billing & Subscription API is healthy'
  );
};

module.exports = { getHealth };
