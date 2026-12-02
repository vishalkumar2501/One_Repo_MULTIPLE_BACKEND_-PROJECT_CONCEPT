const express = require('express');
const config = require('./config/env');
const healthRoutes = require('./routes/health.routes');
const authRoutes = require('./routes/auth.routes');
const categoryRoutes = require('./routes/category.routes');
const tagRoutes = require('./routes/tag.routes');
const articleRoutes = require('./routes/article.routes');
const commentRoutes = require('./routes/comment.routes');
const moderationRoutes = require('./routes/moderation.routes');
const { apiRateLimiter } = require('./middleware/rateLimiter');
const notFoundHandler = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');
const ApiResponse = require('./utils/apiResponse');

const app = express();

// Body parsers
app.use(express.json({ limit: '20kb' }));
app.use(express.urlencoded({ extended: true, limit: '20kb' }));

// Development request logger
if (config.isDevelopment && config.env !== 'test') {
  app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
    next();
  });
}

// Root welcome endpoint
app.get('/', (req, res) => {
  ApiResponse.success(
    res,
    {
      project: '03-blog-community-platform',
      version: '1.0.0',
      status: 'Online',
      concepts: [
        'Role-Based Access Control (RBAC)',
        'Nested Comments & Threading',
        'SEO-Friendly Unique Slugs',
        'Full-Text Search & Relevance Scoring',
        'Sliding-Window Rate Limiting'
      ],
      endpoints: {
        health: '/api/v1/health',
        apiRoot: '/api/v1',
        authRegister: '/api/v1/auth/register',
        authLogin: '/api/v1/auth/login',
        authMe: '/api/v1/auth/me',
        articles: '/api/v1/articles',
        articlesSearch: '/api/v1/articles/search',
        categories: '/api/v1/categories',
        tags: '/api/v1/tags',
        comments: '/api/v1/comments',
        moderation: '/api/v1/moderation/queue'
      }
    },
    'Welcome to Blog & Community Platform API'
  );
});

// Health check endpoints
app.use('/health', healthRoutes);
app.use('/api/v1/health', healthRoutes);

// Apply global sliding-window rate limiter to v1 API routes
app.use('/api/v1', apiRateLimiter);

// Domain API routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/categories', categoryRoutes);
app.use('/api/v1/tags', tagRoutes);
app.use('/api/v1/articles', articleRoutes);
app.use('/api/v1/comments', commentRoutes);
app.use('/api/v1/moderation', moderationRoutes);

// Catch unhandled routes (404)
app.use(notFoundHandler);

// Centralized error handler
app.use(errorHandler);

module.exports = app;
