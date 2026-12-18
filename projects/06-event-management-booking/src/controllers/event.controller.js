const eventService = require('../services/event.service');
const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');

const listEvents = asyncHandler(async (req, res) => {
  const result = await eventService.listEvents({ query: req.query, user: req.user });
  ApiResponse.ok(res, result, 'Events retrieved successfully');
});

const getEvent = asyncHandler(async (req, res) => {
  const event = await eventService.getEventByIdOrSlug({
    idOrSlug: req.params.idOrSlug,
    user: req.user
  });
  ApiResponse.ok(res, { event }, 'Event retrieved successfully');
});

const createEvent = asyncHandler(async (req, res) => {
  const event = await eventService.createEvent({
    payload: req.body,
    organizerId: req.user._id
  });
  ApiResponse.created(res, { event }, 'Event created successfully');
});

const updateEvent = asyncHandler(async (req, res) => {
  const event = await eventService.updateEvent({
    eventId: req.params.id,
    payload: req.body,
    user: req.user
  });
  ApiResponse.ok(res, { event }, 'Event updated successfully');
});

const publishEvent = asyncHandler(async (req, res) => {
  const event = await eventService.publishEvent({
    eventId: req.params.id,
    user: req.user
  });
  ApiResponse.ok(res, { event }, 'Event published successfully');
});

const deleteEvent = asyncHandler(async (req, res) => {
  const result = await eventService.deleteEvent({
    eventId: req.params.id,
    user: req.user
  });
  ApiResponse.ok(res, result, 'Event deleted successfully');
});

module.exports = {
  listEvents,
  getEvent,
  createEvent,
  updateEvent,
  publishEvent,
  deleteEvent
};
