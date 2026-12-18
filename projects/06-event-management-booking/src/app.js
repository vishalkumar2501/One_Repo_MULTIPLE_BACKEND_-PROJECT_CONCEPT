const express = require('express');
const config = require('./config/env');
const healthRoutes = require('./routes/health.routes');
const authRoutes = require('./routes/auth.routes');
const eventRoutes = require('./routes/event.routes');
const bookingRoutes = require('./routes/booking.routes');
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
      project: '06-event-management-booking',
      version: '1.0.0',
      status: 'Online',
      concepts: [
        'Ticket Tiers & Seat Inventory',
        'Atomic Seat Reservation & Concurrency Control',
        'Signed QR Ticket Generation & Verification',
        'Asynchronous Email Dispatch'
      ],
      endpoints: {
        health: '/api/v1/health',
        authRegister: '/api/v1/auth/register',
        authLogin: '/api/v1/auth/login',
        authMe: '/api/v1/auth/me',
        events: '/api/v1/events',
        bookings: '/api/v1/bookings',
        bookingHold: '/api/v1/bookings/hold',
        verifyQr: '/api/v1/bookings/verify-qr'
      }
    },
    'Welcome to Event Management & Booking API'
  );
});

app.use('/health', healthRoutes);
app.use('/api/v1/health', healthRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/events', eventRoutes);
app.use('/api/v1/bookings', bookingRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
