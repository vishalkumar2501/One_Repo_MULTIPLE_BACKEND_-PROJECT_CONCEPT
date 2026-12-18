const Booking = require('../models/booking.model');
const bookingService = require('../services/booking.service');
const { generateQrSvg } = require('../utils/qrTicket');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const { buildPagination } = require('../utils/queryHelpers');

const holdBooking = asyncHandler(async (req, res) => {
  const booking = await bookingService.holdSeats({
    eventId: req.body.eventId,
    tierCode: req.body.tierCode,
    seatCount: req.body.seatCount,
    attendee: req.user
  });

  ApiResponse.created(
    res,
    { booking },
    'Seats reserved atomically. Please confirm before hold expires.'
  );
});

const confirmBooking = asyncHandler(async (req, res) => {
  const booking = await bookingService.confirmBooking({
    bookingId: req.params.id,
    user: req.user
  });

  ApiResponse.ok(
    res,
    { booking },
    'Booking confirmed, QR tickets generated, and confirmation email dispatched'
  );
});

const cancelBooking = asyncHandler(async (req, res) => {
  const booking = await bookingService.cancelBooking({
    bookingId: req.params.id,
    reason: (req.body && req.body.reason) || '',
    user: req.user
  });

  ApiResponse.ok(res, { booking }, 'Booking cancelled and seats released');
});

const getMyBookings = asyncHandler(async (req, res) => {
  const { status, eventId, page = 1, limit = 20 } = req.query;

  const isPrivileged = ['organizer', 'admin'].includes(req.user.role);
  const filter = {};
  if (!isPrivileged) {
    filter.attendee = req.user._id;
  }
  if (status) filter.status = status;
  if (eventId) filter.event = eventId;

  const skip = (page - 1) * limit;
  const [bookings, total] = await Promise.all([
    Booking.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('event', 'title slug startsAt venue'),
    Booking.countDocuments(filter)
  ]);

  ApiResponse.ok(
    res,
    { bookings, pagination: buildPagination(total, page, limit) },
    'Bookings retrieved successfully'
  );
});

const getBookingById = asyncHandler(async (req, res) => {
  const booking = await Booking.findById(req.params.id).populate('event', 'title slug startsAt venue');
  if (!booking) {
    throw ApiError.notFound('Booking not found');
  }

  const isPrivileged = ['staff', 'organizer', 'admin'].includes(req.user.role);
  if (!isPrivileged && !booking.isOwnedBy(req.user.id)) {
    throw ApiError.forbidden('You do not have permission to view this booking');
  }

  const qrPreviews = (booking.tickets || []).map((t) => ({
    ticketCode: t.ticketCode,
    checkedIn: t.checkedIn,
    svg: generateQrSvg(t.qrToken)
  }));

  ApiResponse.ok(res, { booking, qrPreviews }, 'Booking details retrieved successfully');
});

const verifyQrTicket = asyncHandler(async (req, res) => {
  const result = await bookingService.verifyAndCheckInQrTicket({
    qrToken: req.body.qrToken,
    staffUser: req.user
  });

  ApiResponse.ok(res, result, 'QR ticket verified and attendee checked in');
});

const getEventSummary = asyncHandler(async (req, res) => {
  const summary = await bookingService.getEventBookingSummary({
    eventId: req.params.eventId,
    user: req.user
  });

  ApiResponse.ok(res, summary, 'Event booking summary retrieved successfully');
});

module.exports = {
  holdBooking,
  confirmBooking,
  cancelBooking,
  getMyBookings,
  getBookingById,
  verifyQrTicket,
  getEventSummary
};
