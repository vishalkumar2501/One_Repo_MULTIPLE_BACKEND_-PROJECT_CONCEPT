const Event = require('../models/event.model');
const ApiError = require('../utils/apiError');
const { escapeRegex, buildPagination } = require('../utils/queryHelpers');

const ensureOrganizerOrAdmin = (event, user) => {
  if (user.role === 'admin') return;
  if (!event.isOwnedBy(user.id)) {
    throw ApiError.forbidden('You do not have permission to manage this event');
  }
};

const listEvents = async ({ query, user }) => {
  const { city, category, search, status, sortBy = 'startsAt', order = 'asc', page = 1, limit = 10 } =
    query;

  const filter = {};
  const isPrivileged = user && ['organizer', 'admin'].includes(user.role);

  if (status && status !== 'published') {
    if (!isPrivileged) {
      throw ApiError.forbidden('Only organizers or admins can view non-published events');
    }
    filter.status = status;
  } else {
    filter.status = status || 'published';
  }

  if (city) filter['venue.city'] = { $regex: escapeRegex(city), $options: 'i' };
  if (category) filter.category = { $regex: escapeRegex(category), $options: 'i' };
  if (search) {
    const safe = escapeRegex(search);
    filter.$or = [
      { title: { $regex: safe, $options: 'i' } },
      { description: { $regex: safe, $options: 'i' } }
    ];
  }

  const sortDir = order === 'desc' ? -1 : 1;
  const skip = (page - 1) * limit;

  const [events, total] = await Promise.all([
    Event.find(filter)
      .sort({ [sortBy]: sortDir })
      .skip(skip)
      .limit(limit)
      .populate('organizer', 'name email'),
    Event.countDocuments(filter)
  ]);

  return {
    events,
    pagination: buildPagination(total, page, limit)
  };
};

const getEventByIdOrSlug = async ({ idOrSlug, user }) => {
  const event = await Event.findByIdOrSlug(idOrSlug);
  if (!event) {
    throw ApiError.notFound('Event not found');
  }

  if (event.status !== 'published') {
    const isAdmin = user && user.role === 'admin';
    const isOwner = user && event.isOwnedBy(user.id);
    if (!isAdmin && !isOwner) {
      throw ApiError.notFound('Event not found');
    }
  }

  return event;
};

const createEvent = async ({ payload, organizerId }) => {
  // Ensure tier codes are unique within the same event
  const codes = payload.ticketTiers.map((t) => t.code.toUpperCase().trim());
  if (new Set(codes).size !== codes.length) {
    throw ApiError.badRequest('Ticket tier codes within an event must be unique');
  }

  const totalCapacity = payload.ticketTiers.reduce((sum, t) => sum + (t.totalSeats || 0), 0);

  return Event.create({
    ...payload,
    totalCapacity,
    organizer: organizerId
  });
};

const updateEvent = async ({ eventId, payload, user }) => {
  const event = await Event.findById(eventId);
  if (!event) {
    throw ApiError.notFound('Event not found');
  }

  ensureOrganizerOrAdmin(event, user);

  for (const field of ['title', 'description', 'category', 'venue', 'startsAt', 'endsAt']) {
    if (payload[field] !== undefined) {
      event[field] = payload[field];
    }
  }

  await event.save();
  return event;
};

const publishEvent = async ({ eventId, user }) => {
  const event = await Event.findById(eventId);
  if (!event) {
    throw ApiError.notFound('Event not found');
  }

  ensureOrganizerOrAdmin(event, user);
  event.publish();
  await event.save();
  return event;
};

const deleteEvent = async ({ eventId, user }) => {
  const event = await Event.findById(eventId);
  if (!event) {
    throw ApiError.notFound('Event not found');
  }

  ensureOrganizerOrAdmin(event, user);
  await Event.deleteOne({ _id: event._id });
  return { id: event._id };
};

module.exports = {
  listEvents,
  getEventByIdOrSlug,
  createEvent,
  updateEvent,
  publishEvent,
  deleteEvent,
  ensureOrganizerOrAdmin
};
