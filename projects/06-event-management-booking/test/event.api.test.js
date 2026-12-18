const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const User = require('../src/models/user.model');
const Event = require('../src/models/event.model');
const { generateToken } = require('../src/utils/token');

describe('Project 06 - Event & Ticket Tier Management API Tests', () => {
  let server;
  let baseUrl;

  const attendeeUser = new User({
    _id: '6650a2b8e3f41234567890a1',
    name: 'Attendee',
    email: 'att@example.com',
    role: 'attendee',
    isActive: true
  });

  const organizerUser = new User({
    _id: '6650a2b8e3f41234567890a2',
    name: 'Organizer',
    email: 'org@example.com',
    role: 'organizer',
    isActive: true
  });

  const otherOrganizer = new User({
    _id: '6650a2b8e3f41234567890a3',
    name: 'Other Org',
    email: 'org2@example.com',
    role: 'organizer',
    isActive: true
  });

  const attendeeToken = generateToken({ id: attendeeUser._id.toString(), role: 'attendee' });
  const organizerToken = generateToken({ id: organizerUser._id.toString(), role: 'organizer' });
  const otherOrgToken = generateToken({ id: otherOrganizer._id.toString(), role: 'organizer' });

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
    originals = {
      UserFindById: User.findById,
      EventFind: Event.find,
      EventCount: Event.countDocuments,
      EventCreate: Event.create,
      EventFindById: Event.findById,
      EventFindByIdOrSlug: Event.findByIdOrSlug,
      EventDeleteOne: Event.deleteOne
    };

    User.findById = async (id) => {
      if (id === attendeeUser._id.toString()) return attendeeUser;
      if (id === organizerUser._id.toString()) return organizerUser;
      if (id === otherOrganizer._id.toString()) return otherOrganizer;
      return null;
    };
  });

  afterEach(() => {
    User.findById = originals.UserFindById;
    Event.find = originals.EventFind;
    Event.countDocuments = originals.EventCount;
    Event.create = originals.EventCreate;
    Event.findById = originals.EventFindById;
    Event.findByIdOrSlug = originals.EventFindByIdOrSlug;
    Event.deleteOne = originals.EventDeleteOne;
  });

  const sampleEventPayload = {
    title: 'Backend Summit 2026',
    description: 'Deep dive into distributed Node.js systems.',
    category: 'Technology',
    venue: { name: 'KTPO Hall', city: 'Bengaluru', country: 'India' },
    startsAt: '2026-12-20T09:00:00.000Z',
    endsAt: '2026-12-20T18:00:00.000Z',
    ticketTiers: [
      { name: 'VIP Pass', code: 'VIP', price: 250, totalSeats: 50, maxPerBooking: 4 },
      { name: 'General Admission', code: 'GA', price: 75, totalSeats: 200, maxPerBooking: 10 }
    ]
  };

  test('Event model should auto-generate slug, totalCapacity, and per-tier availableSeats', async () => {
    const ev = new Event({ ...sampleEventPayload, organizer: organizerUser._id });
    await ev.validate();

    assert.ok(ev.slug.startsWith('backend-summit-2026-'));
    assert.strictEqual(ev.totalCapacity, 250);
    assert.strictEqual(ev.getTierAvailableSeats('VIP'), 50);
    assert.strictEqual(ev.totalAvailableSeats, 250);
  });

  test('POST /api/v1/events should forbid attendee role (403) and allow organizer (201)', async () => {
    const forbiddenRes = await fetch(`${baseUrl}/api/v1/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${attendeeToken}`
      },
      body: JSON.stringify(sampleEventPayload)
    });
    assert.strictEqual(forbiddenRes.status, 403);

    Event.create = async (payload) => new Event({ _id: '6650a2b8e3f4123456789501', ...payload });

    const okRes = await fetch(`${baseUrl}/api/v1/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${organizerToken}`
      },
      body: JSON.stringify(sampleEventPayload)
    });
    const body = await okRes.json();

    assert.strictEqual(okRes.status, 201);
    assert.strictEqual(body.data.event.totalCapacity, 250);
    assert.strictEqual(body.data.event.ticketTiers.length, 2);
  });

  test('PATCH /api/v1/events/:id/publish should enforce organizer ownership', async () => {
    const ev = new Event({
      _id: '6650a2b8e3f4123456789501',
      ...sampleEventPayload,
      organizer: organizerUser._id,
      status: 'draft'
    });
    ev.save = async () => ev;
    Event.findById = async () => ev;

    const forbiddenRes = await fetch(`${baseUrl}/api/v1/events/6650a2b8e3f4123456789501/publish`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${otherOrgToken}` }
    });
    assert.strictEqual(forbiddenRes.status, 403);

    const okRes = await fetch(`${baseUrl}/api/v1/events/6650a2b8e3f4123456789501/publish`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${organizerToken}` }
    });
    const body = await okRes.json();

    assert.strictEqual(okRes.status, 200);
    assert.strictEqual(body.data.event.status, 'published');
  });
});
