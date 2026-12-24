const express = require('express');
const config = require('./config/env');
const healthRoutes = require('./routes/health.routes');
const authRoutes = require('./routes/auth.routes');
const organizationRoutes = require('./routes/organization.routes');
const planRoutes = require('./routes/plan.routes');
const subscriptionRoutes = require('./routes/subscription.routes');
const usageRoutes = require('./routes/usage.routes');
const invoiceRoutes = require('./routes/invoice.routes');
const webhookRoutes = require('./routes/webhook.routes');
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
      project: '09-saas-billing-subscriptions',
      version: '1.0.0',
      status: 'Online',
      concepts: [
        'Multi-Tenant Organization Isolation',
        'SaaS Plans & Subscription Lifecycle FSM',
        'Mid-Cycle Integer-Cents Proration',
        'Idempotent Metered Usage Ingestion',
        'Invoicing Engine & HMAC Payment Webhooks'
      ],
      endpoints: {
        health: '/api/v1/health',
        authRegister: '/api/v1/auth/register',
        authLogin: '/api/v1/auth/login',
        authMe: '/api/v1/auth/me',
        organizations: '/api/v1/organizations',
        plans: '/api/v1/plans',
        subscriptions: '/api/v1/subscriptions',
        usage: '/api/v1/usage',
        invoices: '/api/v1/invoices',
        revenueAnalytics: '/api/v1/invoices/analytics/revenue',
        paymentWebhooks: '/api/v1/webhooks/payment-events'
      }
    },
    'Welcome to Multi-Tenant SaaS Billing & Subscription API'
  );
});

app.use('/health', healthRoutes);
app.use('/api/v1/health', healthRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/organizations', organizationRoutes);
app.use('/api/v1/plans', planRoutes);
app.use('/api/v1/subscriptions', subscriptionRoutes);
app.use('/api/v1/usage', usageRoutes);
app.use('/api/v1/invoices', invoiceRoutes);
app.use('/api/v1/webhooks', webhookRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
