const express = require('express');
const router = express.Router();
const {
  holdBooking,
  confirmBooking,
  cancelBooking,
  getMyBookings,
  getBookingById,
  verifyQrTicket,
  getEventSummary
} = require('../controllers/booking.controller');
const { authenticate, requireMinRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  bookingIdParamSchema,
  eventIdBookingParamSchema,
  holdBookingSchema,
  cancelBookingSchema,
  verifyQrSchema,
  queryBookingsSchema
} = require('../validations/booking.validation');

router.use(authenticate);

// Dedicated static & staff/organizer routes precede /:id
router.post('/hold', validate({ body: holdBookingSchema }), holdBooking);
router.post(
  '/verify-qr',
  requireMinRole('staff'),
  validate({ body: verifyQrSchema }),
  verifyQrTicket
);
router.get(
  '/events/:eventId/summary',
  requireMinRole('organizer'),
  validate({ params: eventIdBookingParamSchema }),
  getEventSummary
);

router.get('/', validate({ query: queryBookingsSchema }), getMyBookings);
router.get('/:id', validate({ params: bookingIdParamSchema }), getBookingById);
router.post('/:id/confirm', validate({ params: bookingIdParamSchema }), confirmBooking);
router.post(
  '/:id/cancel',
  validate({ params: bookingIdParamSchema, body: cancelBookingSchema }),
  cancelBooking
);

module.exports = router;
