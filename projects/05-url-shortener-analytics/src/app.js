const express = require('express');
const config = require('./config/env');
const healthRoutes = require('./routes/health.routes');
const authRoutes = require('./routes/auth.routes');
const urlRoutes = require('./routes/url.routes');
const analyticsRoutes = require('./routes/analytics.routes');
const { redirectShortUrl } = require('./controllers/url.controller');
const { apiRateLimiter } = require('./middleware/rateLimiter');
const validate = require('./middleware/validate');
const { codeParamSchema } = require('./validations/url.validation');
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
      project: '05-url-shortener-analytics',
      version: '1.0.0',
      status: 'Online',
      concepts: [
        'Base62 Short Code Generation',
        'In-Memory LRU + TTL Caching',
        'TTL Expiring & Click-Capped Links',
        'Click Stream Tracking & Referrer/Device Metrics',
        'Sliding-Window Rate Limiting'
      ],
      endpoints: {
        health: '/api/v1/health',
        authRegister: '/api/v1/auth/register',
        authLogin: '/api/v1/auth/login',
        authMe: '/api/v1/auth/me',
        urls: '/api/v1/urls',
        analyticsOverview: '/api/v1/analytics/overview',
        analyticsUrl: '/api/v1/analytics/urls/:code',
        redirect: '/:code'
      }
    },
    'Welcome to URL Shortener & Analytics API'
  );
});

app.use('/health', healthRoutes);
app.use('/api/v1/health', healthRoutes);

app.use('/api/v1', apiRateLimiter);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/urls', urlRoutes);
app.use('/api/v1/analytics', analyticsRoutes);

// Public short-link redirect route (placed after API & health routes)
app.get('/:code', validate({ params: codeParamSchema }), redirectShortUrl);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
