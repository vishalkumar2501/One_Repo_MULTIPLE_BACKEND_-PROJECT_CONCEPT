const Joi = require('joi');

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const TIER_CODE_REGEX = /^[A-Z0-9_-]{2,20}$/;

const eventIdParamSchema = Joi.object({
  id: Joi.string().pattern(OBJECT_ID_REGEX).required().messages({
    'string.pattern.base': 'Invalid event ID format'
  })
});

const tierSchema = Joi.object({
  name: Joi.string().trim().min(2).max(60).required(),
  code: Joi.string().trim().uppercase().pattern(TIER_CODE_REGEX).required(),
  price: Joi.number().min(0).required(),
  totalSeats: Joi.number().integer().min(1).max(1000000).required(),
  maxPerBooking: Joi.number().integer().min(1).max(50).default(10)
});

const createEventSchema = Joi.object({
  title: Joi.string().trim().min(3).max(140).required(),
  description: Joi.string().trim().max(3000).allow('').optional(),
  category: Joi.string().trim().min(2).max(60).required(),
  venue: Joi.object({
    name: Joi.string().trim().min(2).max(120).required(),
    address: Joi.string().trim().max(200).allow('').optional(),
    city: Joi.string().trim().min(2).max(60).required(),
    country: Joi.string().trim().min(2).max(60).required()
  }).required(),
  startsAt: Joi.date().required(),
  endsAt: Joi.date().greater(Joi.ref('startsAt')).required().messages({
    'date.greater': 'endsAt must be after startsAt'
  }),
  ticketTiers: Joi.array().items(tierSchema).min(1).max(15).required(),
  status: Joi.string().valid('draft', 'published').default('draft')
});

const updateEventSchema = Joi.object({
  title: Joi.string().trim().min(3).max(140).optional(),
  description: Joi.string().trim().max(3000).allow('').optional(),
  category: Joi.string().trim().min(2).max(60).optional(),
  venue: Joi.object({
    name: Joi.string().trim().min(2).max(120).required(),
    address: Joi.string().trim().max(200).allow('').optional(),
    city: Joi.string().trim().min(2).max(60).required(),
    country: Joi.string().trim().min(2).max(60).required()
  }).optional(),
  startsAt: Joi.date().optional(),
  endsAt: Joi.date().optional()
})
  .min(1)
  .messages({
    'object.min': 'At least one field must be provided to update the event'
  });

const queryEventsSchema = Joi.object({
  city: Joi.string().trim().optional(),
  category: Joi.string().trim().optional(),
  search: Joi.string().trim().max(100).optional(),
  status: Joi.string().valid('draft', 'published', 'cancelled', 'completed').optional(),
  sortBy: Joi.string().valid('startsAt', 'createdAt', 'totalCapacity').default('startsAt'),
  order: Joi.string().valid('asc', 'desc').default('asc'),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(50).default(10)
});

module.exports = {
  eventIdParamSchema,
  createEventSchema,
  updateEventSchema,
  queryEventsSchema
};
