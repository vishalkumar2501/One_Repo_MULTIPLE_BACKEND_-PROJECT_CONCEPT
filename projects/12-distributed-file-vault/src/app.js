const express = require('express');
const config = require('./config/env');
const healthRoutes = require('./routes/health.routes');
const authRoutes = require('./routes/auth.routes');
const vaultRoutes = require('./routes/vault.routes');
const shareRoutes = require('./routes/share.routes');
const notFoundHandler = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');
const ApiResponse = require('./utils/apiResponse');

const app = express();

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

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
      project: '12-distributed-file-vault',
      version: '1.0.0',
      status: 'Online',
      concepts: [
        'Chunked Multipart Upload Sessions',
        'Content-Addressable Storage (CAS) & SHA-256 Deduplication',
        'HMAC-SHA256 Expiring Presigned Download URLs',
        'Fine-Grained File ACLs & Visibility Controls',
        'Immutable Access Audit Trail & Storage Analytics'
      ],
      endpoints: {
        health: '/api/v1/health',
        authRegister: '/api/v1/auth/register',
        authLogin: '/api/v1/auth/login',
        authMe: '/api/v1/auth/me',
        uploadInit: '/api/v1/vault/uploads/init',
        vaultFiles: '/api/v1/vault/files',
        createShare: '/api/v1/shares/files/:fileId',
        presignedDownload: '/api/v1/shares/download/:token',
        storageAnalytics: '/api/v1/shares/analytics/storage'
      }
    },
    'Welcome to Distributed File Vault & Presigned Sharing API'
  );
});

app.use('/health', healthRoutes);
app.use('/api/v1/health', healthRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/vault', vaultRoutes);
app.use('/api/v1/shares', shareRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
