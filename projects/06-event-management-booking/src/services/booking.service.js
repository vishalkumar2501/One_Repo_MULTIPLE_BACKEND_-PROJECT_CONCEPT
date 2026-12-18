const db = require('../config/db');
const config = require('../config/env');
const Event = require('../models/event.model');
const Booking = require('../models/booking.model');
const User = require('../models/user.model');
const ApiError = require('../utils/apiError');
const { createSignedTicketPayload, verifySignedTicketPayload } = require('../utils/qrTicket');
const { mailer } = require('../utils/mailer');

/**
 * Creates an atomic seat reservation hold (`status: 'held'`) with a bounded TTL.
 * Uses `Event.reserveSeatsAtomic` inside a Mongoose ACID transaction so concurrent
 * buyers cannot oversell a ticket tier.
 */
const holdSeats = async ({ eventId, tierCode, seatCount, attendee }) => {
  return db.withTransaction(async (session) => {
    const eventDoc = await Event.findById(eventId);
    if (!eventDoc) {
      throw ApiError.notFound('Event not found');
    }
    if (eventDoc.status !== 'published') {
      throw ApiError.badRequest('Bookings are only allowed for published events');
    }

    const tier = eventDoc.findTier(tierCode);
    if (!tier) {
      throw ApiError.notFound(`Ticket tier "${tierCode}" does not exist for this event`);
    }
    if (seatCount > tier.maxPerBooking) {
      throw ApiError.badRequest(
        `Maximum ${tier.maxPerBooking} seats allowed per booking for tier "${tier.code}"`
      );
    }

    // Atomic concurrency-safe seat reservation
    const reservedEvent = await Event.reserveSeatsAtomic(eventId, tier.code, seatCount, session);
    if (!reservedEvent) {
      throw ApiError.conflict(
        `Insufficient seats available in tier "${tier.code}" or concurrent reservation conflict`
      );
    }

    const holdExpiresAt = new Date(Date.now() + config.booking.holdTtlSeconds * 1000);
    const totalAmount = Math.round(tier.price * seatCount * 100) / 100;

    const created = await Booking.create(
      [
        {
          bookingReference: Booking.generateReference(),
          event: eventDoc._id,
          attendee: attendee._id,
          tierCode: tier.code,
          tierName: tier.name,
          seatCount,
          unitPrice: tier.price,
          totalAmount,
          status: 'held',
          holdExpiresAt
        }
      ],
      session ? { session } : {}
    );

    return Array.isArray(created) ? created[0] : created;
  });
};

/**
 * Confirms a held booking inside an ACID transaction:
 * verifies hold expiration, atomically moves reservedSeats -> soldSeats,
 * generates signed HMAC-SHA256 QR tickets, and dispatches confirmation email.
 */
const confirmBooking = async ({ bookingId, user }) => {
  const result = await db.withTransaction(async (session) => {
    const bookingQuery = Booking.findById(bookingId);
    const booking =
      bookingQuery && typeof bookingQuery.session === 'function' && session
        ? await bookingQuery.session(session)
        : await bookingQuery;

    if (!booking) {
      throw ApiError.notFound('Booking not found');
    }

    if (user.role !== 'admin' && !booking.isOwnedBy(user.id)) {
      throw ApiError.forbidden('You can only confirm your own bookings');
    }

    if (booking.status !== 'held') {
      throw ApiError.badRequest(`Booking in status "${booking.status}" cannot be confirmed`);
    }

    if (booking.isHoldExpired()) {
      await Event.releaseSeatsAtomic(
        booking.event,
        booking.tierCode,
        booking.seatCount,
        'reservedSeats',
        session
      );
      booking.status = 'expired';
      await booking.save(session ? { session } : undefined);
      throw ApiError.gone('Seat hold has expired; reserved seats have been released');
    }

    const updatedEvent = await Event.confirmSeatsAtomic(
      booking.event,
      booking.tierCode,
      booking.seatCount,
      session
    );
    if (!updatedEvent) {
      throw ApiError.conflict('Failed to confirm seats due to concurrent inventory update');
    }

    const tickets = [];
    for (let i = 0; i < booking.seatCount; i += 1) {
      tickets.push(
        createSignedTicketPayload({
          bookingId: booking._id,
          bookingReference: booking.bookingReference,
          eventId: booking.event,
          tierCode: booking.tierCode,
          attendeeId: booking.attendee
        })
      );
    }

    booking.status = 'confirmed';
    booking.confirmedAt = new Date();
    booking.holdExpiresAt = null;
    booking.tickets = tickets;
    await booking.save(session ? { session } : undefined);

    return { booking, eventTitle: updatedEvent.title || 'Event' };
  });

  // Dispatch confirmation email asynchronously after transaction commits
  await mailer.sendBookingConfirmation({
    to: user.email,
    attendeeName: user.name,
    eventTitle: result.eventTitle,
    bookingReference: result.booking.bookingReference,
    tickets: result.booking.tickets,
    totalAmount: result.booking.totalAmount
  });

  return result.booking;
};

/**
 * Cancels a held or confirmed booking inside an ACID transaction,
 * atomically releasing reservedSeats or soldSeats back into the event tier.
 */
const cancelBooking = async ({ bookingId, reason, user }) => {
  const result = await db.withTransaction(async (session) => {
    const bookingQuery = Booking.findById(bookingId);
    const booking =
      bookingQuery && typeof bookingQuery.session === 'function' && session
        ? await bookingQuery.session(session)
        : await bookingQuery;

    if (!booking) {
      throw ApiError.notFound('Booking not found');
    }

    const isPrivileged = ['organizer', 'admin'].includes(user.role);
    if (!isPrivileged && !booking.isOwnedBy(user.id)) {
      throw ApiError.forbidden('You can only cancel your own bookings');
    }

    if (!['held', 'confirmed'].includes(booking.status)) {
      throw ApiError.badRequest(`Booking with status "${booking.status}" cannot be cancelled`);
    }

    const sourceField = booking.status === 'confirmed' ? 'soldSeats' : 'reservedSeats';
    const releasedEvent = await Event.releaseSeatsAtomic(
      booking.event,
      booking.tierCode,
      booking.seatCount,
      sourceField,
      session
    );

    booking.status = 'cancelled';
    booking.cancelledAt = new Date();
    booking.cancellationReason = reason || 'Cancelled by request';
    await booking.save(session ? { session } : undefined);

    const attendeeUser = await User.findById(booking.attendee);
    return {
      booking,
      eventTitle: (releasedEvent && releasedEvent.title) || 'Event',
      recipientEmail: (attendeeUser && attendeeUser.email) || user.email,
      recipientName: (attendeeUser && attendeeUser.name) || user.name
    };
  });

  await mailer.sendCancellationNotice({
    to: result.recipientEmail,
    attendeeName: result.recipientName,
    eventTitle: result.eventTitle,
    bookingReference: result.booking.bookingReference,
    seatCount: result.booking.seatCount
  });

  return result.booking;
};

/**
 * Verifies a signed HMAC-SHA256 QR ticket token and checks the attendee in at the venue.
 * Prevents duplicate check-in (`409 Conflict`).
 */
const verifyAndCheckInQrTicket = async ({ qrToken, staffUser }) => {
  const verification = verifySignedTicketPayload(qrToken);
  if (!verification.valid) {
    throw ApiError.badRequest(verification.reason || 'Invalid QR ticket');
  }

  const { t: ticketCode, b: bookingId } = verification.data;
  const booking = await Booking.findById(bookingId);
  if (!booking) {
    throw ApiError.notFound('Booking associated with this QR ticket was not found');
  }

  if (!['confirmed', 'checked_in'].includes(booking.status)) {
    throw ApiError.badRequest(`Ticket cannot be checked in when booking status is "${booking.status}"`);
  }

  const ticket = booking.tickets.find((item) => item.ticketCode === ticketCode);
  if (!ticket) {
    throw ApiError.notFound('Ticket code not found inside booking');
  }

  if (ticket.checkedIn) {
    throw ApiError.conflict(`Ticket "${ticketCode}" has already been checked in`);
  }

  ticket.checkedIn = true;
  ticket.checkedInAt = new Date();
  ticket.checkedInBy = staffUser._id;

  const allCheckedIn = booking.tickets.every((item) => item.checkedIn);
  if (allCheckedIn) {
    booking.status = 'checked_in';
  }

  await booking.save();

  return {
    verified: true,
    ticketCode: ticket.ticketCode,
    bookingReference: booking.bookingReference,
    tierCode: booking.tierCode,
    checkedInAt: ticket.checkedInAt,
    bookingStatus: booking.status
  };
};

/**
 * Computes tier occupancy and confirmed revenue summary for an event.
 */
const getEventBookingSummary = async ({ eventId, user }) => {
  const event = await Event.findById(eventId);
  if (!event) {
    throw ApiError.notFound('Event not found');
  }

  if (user.role !== 'admin' && !event.isOwnedBy(user.id)) {
    throw ApiError.forbidden('Only the event organizer or admin can view booking summary');
  }

  const [aggResult] = await Booking.aggregate([
    { $match: { event: event._id } },
    {
      $group: {
        _id: '$status',
        bookingsCount: { $sum: 1 },
        seatsCount: { $sum: '$seatCount' },
        revenue: { $sum: '$totalAmount' }
      }
    }
  ]);

  const tiersSummary = event.ticketTiers.map((tier) => ({
    code: tier.code,
    name: tier.name,
    price: tier.price,
    totalSeats: tier.totalSeats,
    reservedSeats: tier.reservedSeats,
    soldSeats: tier.soldSeats,
    availableSeats: Math.max(0, tier.totalSeats - (tier.reservedSeats || 0) - (tier.soldSeats || 0))
  }));

  return {
    eventId: event._id,
    title: event.title,
    totalCapacity: event.totalCapacity,
    tiers: tiersSummary,
    bookingBreakdown: aggResult || []
  };
};

module.exports = {
  holdSeats,
  confirmBooking,
  cancelBooking,
  verifyAndCheckInQrTicket,
  getEventBookingSummary
};
