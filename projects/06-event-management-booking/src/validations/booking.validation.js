const Joi = require('joi');
const { BOOKING_STATUSES } = require('../models/booking.model');

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const bookingIdParamSchema = Joi.object({
  id: Joi.string().pattern(OBJECT_ID_REGEX).required().messages({
    'string.pattern.base': 'Invalid booking ID format'
  })
});

const eventIdBookingParamSchema = Joi.object({
  eventId: Joi.string().pattern(OBJECT_ID_REGEX).required().messages({
    'string.pattern.base': 'Invalid event ID format'
  })
});

const holdBookingSchema = Joi.object({
  eventId: Joi.string().pattern(OBJECT_ID_REGEX).required(),
  tierCode: Joi.string().trim().uppercase().pattern(/^[A-Z0-9_-]{2,20}$/).required(),
  seatCount: Joi.number().integer().min(1).max(50).required()
});

const cancelBookingSchema = Joi.object({
  reason: Joi.string().trim().min(3).max(300).optional()
});

const verifyQrSchema = Joi.object({
  qrToken: Joi.string().trim().min(10).required().messages({
    'any.required': 'qrToken is required for verification'
  })
});

const queryBookingsSchema = Joi.object({
  status: Joi.string()
    .valid(...BOOKING_STATUSES)
    .optional(),
  eventId: Joi.string().pattern(OBJECT_ID_REGEX).optional(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(50).default(20)
});

module.exports = {
  bookingIdParamSchema,
  eventIdBookingParamSchema,
  holdBookingSchema,
  cancelBookingSchema,
  verifyQrSchema,
  queryBookingsSchema
};
