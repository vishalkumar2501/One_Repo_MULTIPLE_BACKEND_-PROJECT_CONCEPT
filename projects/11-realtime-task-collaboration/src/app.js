const express = require('express');
const config = require('./config/env');
const healthRoutes = require('./routes/health.routes');
const authRoutes = require('./routes/auth.routes');
const workspaceRoutes = require('./routes/workspace.routes');
const boardRoutes = require('./routes/board.routes');
const taskRoutes = require('./routes/task.routes');
const commentRoutes = require('./routes/comment.routes');
const feedRoutes = require('./routes/feed.routes');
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
      project: '11-realtime-task-collaboration',
      version: '1.0.0',
      status: 'Online',
      concepts: [
        'Workspace Isolation & Member RBAC',
        'Kanban Boards with WIP Limits & Lexorank Ordering',
        'Optimistic Concurrency Control on Task Moves',
        'Server-Sent Events (SSE) Live Broadcast & Last-Event-ID Replay',
        'Threaded @Mention Comments & Activity Feeds'
      ],
      endpoints: {
        health: '/api/v1/health',
        authRegister: '/api/v1/auth/register',
        authLogin: '/api/v1/auth/login',
        authMe: '/api/v1/auth/me',
        workspaces: '/api/v1/workspaces',
        boards: '/api/v1/boards',
        tasks: '/api/v1/tasks',
        comments: '/api/v1/comments',
        activityFeed: '/api/v1/feed',
        workspaceAnalytics: '/api/v1/feed/analytics',
        sseStream: '/api/v1/workspaces/:workspaceId/events'
      }
    },
    'Welcome to Real-Time Task & Team Collaboration API'
  );
});

app.use('/health', healthRoutes);
app.use('/api/v1/health', healthRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/workspaces', workspaceRoutes);
app.use('/api/v1/boards', boardRoutes);
app.use('/api/v1/tasks', taskRoutes);
app.use('/api/v1/comments', commentRoutes);
app.use('/api/v1/feed', feedRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
