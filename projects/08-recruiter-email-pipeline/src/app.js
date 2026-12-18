const express = require('express');
const config = require('./config/env');
const healthRoutes = require('./routes/health.routes');
const authRoutes = require('./routes/auth.routes');
const templateRoutes = require('./routes/template.routes');
const candidateRoutes = require('./routes/candidate.routes');
const webhookRoutes = require('./routes/webhook.routes');
const notFoundHandler = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');
const ApiResponse = require('./utils/apiResponse');

const app = express();

app.use(express.json({ limit: '20kb' }));
app.use(express.urlencoded({ extended: true, limit: '20kb' }));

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
      project: '08-recruiter-email-pipeline',
      version: '1.0.0',
      status: 'Online',
      concepts: [
        'Candidate Stage State Machine',
        'Templated Email Triggers',
        'Async Job Queue with Exponential Backoff & DLQ',
        'HMAC-Signed Delivery Webhook Listener'
      ],
      endpoints: {
        health: '/api/v1/health',
        authRegister: '/api/v1/auth/register',
        authLogin: '/api/v1/auth/login',
        authMe: '/api/v1/auth/me',
        templates: '/api/v1/templates',
        candidates: '/api/v1/candidates',
        pipelineFunnel: '/api/v1/candidates/analytics/funnel',
        emailWebhook: '/api/v1/webhooks/email-events',
        queueStats: '/api/v1/webhooks/queue/stats',
        retryDlq: '/api/v1/webhooks/queue/retry-dlq'
      }
    },
    'Welcome to Recruiter Email & Pipeline API'
  );
});

app.use('/health', healthRoutes);
app.use('/api/v1/health', healthRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/templates', templateRoutes);
app.use('/api/v1/candidates', candidateRoutes);
app.use('/api/v1/webhooks', webhookRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
