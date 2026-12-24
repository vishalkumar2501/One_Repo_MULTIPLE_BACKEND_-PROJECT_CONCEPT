const express = require('express');
const config = require('./config/env');
const healthRoutes = require('./routes/health.routes');
const authRoutes = require('./routes/auth.routes');
const apiKeyRoutes = require('./routes/apiKey.routes');
const endpointRoutes = require('./routes/endpoint.routes');
const relayRoutes = require('./routes/relay.routes');
const notificationRoutes = require('./routes/notification.routes');
const notFoundHandler = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');
const ApiResponse = require('./utils/apiResponse');

const app = express();

app.use(express.json({ limit: '50kb' }));
app.use(express.urlencoded({ extended: true, limit: '50kb' }));

if (config.isDevelopment && config.env !== 'test') {
  app.use((req, _res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
    next();
  });
}

app.get('/', (_req, res) => {
  ApiResponse.success(
    res,
    {
      project: '10-api-gateway-webhook-relay',
      version: '1.0.0',
      status: 'Online',
      concepts: [
        'Token Bucket Rate Limiting (X-Api-Key & JWT)',
        '3-State Circuit Breaker Registry',
        'Wildcard Topic Webhook Relay & Exponential Retries',
        'Dead-Letter Queue (DLQ) Recovery',
        'Multi-Channel Notification Hub with Fallback Routing'
      ],
      endpoints: {
        health: '/api/v1/health',
        authRegister: '/api/v1/auth/register',
        authLogin: '/api/v1/auth/login',
        authMe: '/api/v1/auth/me',
        apiKeys: '/api/v1/api-keys',
        endpoints: '/api/v1/endpoints',
        relayEvents: '/api/v1/relay/events',
        relayDeliveries: '/api/v1/relay/deliveries',
        relayDlqRetry: '/api/v1/relay/dlq/retry',
        circuits: '/api/v1/relay/circuits',
        notifications: '/api/v1/notifications',
        analyticsOverview: '/api/v1/notifications/analytics/overview'
      }
    },
    'Welcome to API Gateway, Webhook Relay & Notification Hub'
  );
});

app.use('/health', healthRoutes);
app.use('/api/v1/health', healthRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/api-keys', apiKeyRoutes);
app.use('/api/v1/endpoints', endpointRoutes);
app.use('/api/v1/relay', relayRoutes);
app.use('/api/v1/notifications', notificationRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
