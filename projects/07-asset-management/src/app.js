const express = require('express');
const config = require('./config/env');
const healthRoutes = require('./routes/health.routes');
const authRoutes = require('./routes/auth.routes');
const assetRoutes = require('./routes/asset.routes');
const licenseRoutes = require('./routes/license.routes');
const auditRoutes = require('./routes/audit.routes');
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
      project: '07-asset-management',
      version: '1.0.0',
      status: 'Online',
      concepts: [
        'IT Equipment & Software License Tracking',
        'Employee Asset Assignment Lifecycle',
        'Depreciation Computation (Straight-Line, Double Declining, SYD)',
        'Immutable Audit Logging'
      ],
      endpoints: {
        health: '/api/v1/health',
        authRegister: '/api/v1/auth/register',
        authLogin: '/api/v1/auth/login',
        authMe: '/api/v1/auth/me',
        assets: '/api/v1/assets',
        warrantyAlerts: '/api/v1/assets/alerts/warranties',
        licenses: '/api/v1/licenses',
        licenseAlerts: '/api/v1/licenses/alerts/expiring',
        auditLogs: '/api/v1/audit/logs',
        portfolioSummary: '/api/v1/audit/portfolio'
      }
    },
    'Welcome to IT Asset Management API'
  );
});

app.use('/health', healthRoutes);
app.use('/api/v1/health', healthRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/assets', assetRoutes);
app.use('/api/v1/licenses', licenseRoutes);
app.use('/api/v1/audit', auditRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
