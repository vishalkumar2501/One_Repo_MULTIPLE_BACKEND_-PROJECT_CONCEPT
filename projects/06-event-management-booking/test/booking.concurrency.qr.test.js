const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const db = require('../src/config/db');
const User = require('../src/models/user.model');
const Event = require('../src/models/event.model');
const Booking = require('../src/models/booking.model');
const { createSignedTicketPayload } = require('../src/utils/qrTicket');
const { mailer } = require('../src/utils/mailer');
const { generateToken } = require('../src/utils/token');

describe('Project 06 - Atomic Seat Booking, Concurrency, QR Check-in & Email Tests', () => {
  let server;
  let baseUrl;

  const attendeeUser = new User({
    _id: '6650a2b8e3f41234567890c1',
    name: 'Alice Attendee',
    email: 'alice@example.com',
    role: 'attendee',
    isActive: true
  });

  const staffUser = new User({
    _id: '6650a2b8e3f41234567890c2',
    name: 'Gate Staff',
    email: 'staff@example.com',
    role: 'staff',
    isActive: true
  });

  const organizerUser = new User({
    _id: '6650a2b8e3f41234567890c3',
    name: 'Event Organizer',
    email: 'org@example.com',
    role: 'organizer',
    isActive: true
  });

  const attendeeToken = generateToken({ id: attendeeUser._id.toString(), role: 'attendee' });
  const staffToken = generateToken({ id: staffUser._id.toString(), role: 'staff' });
  const organizerToken = generateToken({ id: organizerUser._id.toString(), role: 'organizer' });

  const eventId = '6650a2b8e3f4123456789501';
  let originals = {};

  before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  beforeEach(() => {
    mailer.clearOutbox();
    originals = {
      withTransaction: db.withTransaction,
      UserFindById: User.findById,
      EventFindById: Event.findById,
      EventReserveAtomic: Event.reserveSeatsAtomic,
      EventConfirmAtomic: Event.confirmSeatsAtomic,
      EventReleaseAtomic: Event.releaseSeatsAtomic,
      BookingCreate: Booking.create,
      BookingFindById: Booking.findById,
      BookingAggregate: Booking.aggregate
    };

    db.withTransaction = async (work) => work({ id: 'mock-session' });
    User.findById = async (id) => {
      if (id === attendeeUser._id.toString()) return attendeeUser;
      if (id === staffUser._id.toString()) return staffUser;
      if (id === organizerUser._id.toString()) return organizerUser;
      return null;
    };
  });

  afterEach(() => {
    db.withTransaction = originals.withTransaction;
    User.findById = originals.UserFindById;
    Event.findById = originals.EventFindById;
    Event.reserveSeatsAtomic = originals.EventReserveAtomic;
    Event.confirmSeatsAtomic = originals.EventConfirmAtomic;
    Event.releaseSeatsAtomic = originals.EventReleaseAtomic;
    Booking.create = originals.BookingCreate;
    Booking.findById = originals.BookingFindById;
    Booking.aggregate = originals.BookingAggregate;
  });

  test('POST /api/v1/bookings/hold should reserve seats atomically and reject concurrent oversell (409)', async () => {
    const publishedEvent = new Event({
      _id: eventId,
      title: 'Concurrency Conf',
      slug: 'concurrency-conf-1',
      description: 'Testing atomic seat reservations.',
      category: 'Tech',
      venue: { name: 'Main Hall', city: 'Delhi', country: 'India' },
      startsAt: '2026-12-25T10:00:00.000Z',
      endsAt: '2026-12-25T18:00:00.000Z',
      organizer: organizerUser._id,
      status: 'published',
      ticketTiers: [{ code: 'VIP', name: 'VIP', price: 150, totalSeats: 2, maxPerBooking: 2 }]
    });

    let remaining = 2;
    Event.findById = async () => publishedEvent;
    Event.reserveSeatsAtomic = async (_eid, _code, count) => {
      if (remaining < count) return null;
      remaining -= count;
      return publishedEvent;
    };
    Booking.create = async ([payload]) => [
      new Booking({ _id: '6650a2b8e3f4123456789901', ...payload })
    ];

    const [res1, res2] = await Promise.all([
      fetch(`${baseUrl}/api/v1/bookings/hold`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${attendeeToken}`
        },
        body: JSON.stringify({ eventId, tierCode: 'VIP', seatCount: 2 })
      }),
      fetch(`${baseUrl}/api/v1/bookings/hold`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${attendeeToken}`
        },
        body: JSON.stringify({ eventId, tierCode: 'VIP', seatCount: 1 })
      })
    ]);

    const statuses = [res1.status, res2.status].sort();
    assert.deepStrictEqual(statuses, [201, 409]);
  });

  test('POST /api/v1/bookings/:id/confirm should generate signed QR tickets and send confirmation email', async () => {
    const booking = new Booking({
      _id: '6650a2b8e3f4123456789901',
      bookingReference: 'BKG-20261218-CONF01',
      event: eventId,
      attendee: attendeeUser._id,
      tierCode: 'VIP',
      tierName: 'VIP',
      seatCount: 2,
      unitPrice: 150,
      totalAmount: 300,
      status: 'held',
      holdExpiresAt: new Date(Date.now() + 300000)
    });
    booking.save = async () => booking;

    Booking.findById = async () => booking;
    Event.confirmSeatsAtomic = async () => ({ _id: eventId, title: 'Concurrency Conf' });

    const res = await fetch(`${baseUrl}/api/v1/bookings/6650a2b8e3f4123456789901/confirm`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${attendeeToken}` }
    });
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.data.booking.status, 'confirmed');
    assert.strictEqual(body.data.booking.tickets.length, 2);
    assert.strictEqual(mailer.getOutbox().length, 1);
    assert.strictEqual(mailer.getOutbox()[0].template, 'booking-confirmation');
  });

  test('POST /api/v1/bookings/:id/cancel should release seats and dispatch cancellation email', async () => {
    const booking = new Booking({
      _id: '6650a2b8e3f4123456789902',
      bookingReference: 'BKG-20261218-CANC01',
      event: eventId,
      attendee: attendeeUser._id,
      tierCode: 'GA',
      tierName: 'General',
      seatCount: 3,
      unitPrice: 50,
      totalAmount: 150,
      status: 'confirmed'
    });
    booking.save = async () => booking;
    Booking.findById = async () => booking;

    let releasedFrom = null;
    Event.releaseSeatsAtomic = async (_eid, _code, _qty, fromField) => {
      releasedFrom = fromField;
      return { _id: eventId, title: 'Concurrency Conf' };
    };

    const res = await fetch(`${baseUrl}/api/v1/bookings/6650a2b8e3f4123456789902/cancel`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${attendeeToken}`
      },
      body: JSON.stringify({ reason: 'Cannot attend' })
    });
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.data.booking.status, 'cancelled');
    assert.strictEqual(releasedFrom, 'soldSeats');
    assert.strictEqual(mailer.getOutbox()[0].template, 'booking-cancellation');
  });

  test('POST /api/v1/bookings/verify-qr should check in valid ticket once and block duplicate scan (409)', async () => {
    const bookingId = '6650a2b8e3f4123456789903';
    const signedTicket = createSignedTicketPayload({
      bookingId,
      bookingReference: 'BKG-20261218-QR0001',
      eventId,
      tierCode: 'VIP',
      attendeeId: attendeeUser._id.toString()
    });

    const booking = new Booking({
      _id: bookingId,
      bookingReference: 'BKG-20261218-QR0001',
      event: eventId,
      attendee: attendeeUser._id,
      tierCode: 'VIP',
      tierName: 'VIP',
      seatCount: 1,
      unitPrice: 150,
      totalAmount: 150,
      status: 'confirmed',
      tickets: [
        {
          ticketCode: signedTicket.ticketCode,
          qrToken: signedTicket.qrToken,
          qrPayload: signedTicket.qrPayload,
          checkedIn: false
        }
      ]
    });
    booking.save = async () => booking;
    Booking.findById = async () => booking;

    const firstScan = await fetch(`${baseUrl}/api/v1/bookings/verify-qr`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`
      },
      body: JSON.stringify({ qrToken: signedTicket.qrToken })
    });
    const body1 = await firstScan.json();
    assert.strictEqual(firstScan.status, 200);
    assert.strictEqual(body1.data.verified, true);
    assert.strictEqual(body1.data.bookingStatus, 'checked_in');

    // Second scan of same QR ticket must fail with 409 Conflict
    const secondScan = await fetch(`${baseUrl}/api/v1/bookings/verify-qr`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`
      },
      body: JSON.stringify({ qrToken: signedTicket.qrToken })
    });
    assert.strictEqual(secondScan.status, 409);
  });

  test('GET /api/v1/bookings/events/:eventId/summary should return tier occupancy for organizer', async () => {
    const ev = new Event({
      _id: eventId,
      title: 'Concurrency Conf',
      slug: 'concurrency-conf-1',
      description: 'Testing summary.',
      category: 'Tech',
      venue: { name: 'Main Hall', city: 'Delhi', country: 'India' },
      startsAt: '2026-12-25T10:00:00.000Z',
      endsAt: '2026-12-25T18:00:00.000Z',
      organizer: organizerUser._id,
      totalCapacity: 50,
      ticketTiers: [
        { code: 'VIP', name: 'VIP', price: 150, totalSeats: 50, reservedSeats: 2, soldSeats: 10 }
      ]
    });
    Event.findById = async () => ev;
    Booking.aggregate = async () => [{ _id: 'confirmed', bookingsCount: 5, seatsCount: 10, revenue: 1500 }];

    const res = await fetch(`${baseUrl}/api/v1/bookings/events/${eventId}/summary`, {
      headers: { Authorization: `Bearer ${organizerToken}` }
    });
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.data.tiers[0].availableSeats, 38);
  });
});
