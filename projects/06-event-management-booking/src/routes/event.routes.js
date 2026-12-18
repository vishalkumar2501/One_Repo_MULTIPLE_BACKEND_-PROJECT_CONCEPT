const express = require('express');
const router = express.Router();
const {
  listEvents,
  getEvent,
  createEvent,
  updateEvent,
  publishEvent,
  deleteEvent
} = require('../controllers/event.controller');
const { authenticate, optionalAuth, requireMinRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  eventIdParamSchema,
  createEventSchema,
  updateEventSchema,
  queryEventsSchema
} = require('../validations/event.validation');

// Public / optionalAuth read routes
router.get('/', optionalAuth, validate({ query: queryEventsSchema }), listEvents);
router.get('/:idOrSlug', optionalAuth, getEvent);

// Organizer & Admin event management routes
router.post(
  '/',
  authenticate,
  requireMinRole('organizer'),
  validate({ body: createEventSchema }),
  createEvent
);

router.patch(
  '/:id',
  authenticate,
  requireMinRole('organizer'),
  validate({ params: eventIdParamSchema, body: updateEventSchema }),
  updateEvent
);

router.patch(
  '/:id/publish',
  authenticate,
  requireMinRole('organizer'),
  validate({ params: eventIdParamSchema }),
  publishEvent
);

router.delete(
  '/:id',
  authenticate,
  requireMinRole('organizer'),
  validate({ params: eventIdParamSchema }),
  deleteEvent
);

module.exports = router;
