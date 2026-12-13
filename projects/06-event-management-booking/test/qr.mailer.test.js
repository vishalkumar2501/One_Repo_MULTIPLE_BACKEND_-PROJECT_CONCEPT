const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert');
const {
  createSignedTicketPayload,
  verifySignedTicketPayload,
  generateQrSvg
} = require('../src/utils/qrTicket');
const { mailer } = require('../src/utils/mailer');

describe('Project 06 - QR Ticket Signer & Email Dispatcher Tests', () => {
  beforeEach(() => {
    mailer.clearOutbox();
  });

  describe('QR Ticket Signing & Verification', () => {
    test('createSignedTicketPayload and verifySignedTicketPayload should round-trip securely', () => {
      const ticket = createSignedTicketPayload({
        bookingId: '6650a2b8e3f4123456789101',
        bookingReference: 'BKG-20261213-AAAAAA',
        eventId: '6650a2b8e3f4123456789201',
        tierCode: 'VIP',
        attendeeId: '6650a2b8e3f4123456789301'
      });

      assert.ok(ticket.ticketCode.startsWith('TKT-'));
      assert.ok(ticket.qrToken.includes('.'));

      const verified = verifySignedTicketPayload(ticket.qrToken);
      assert.strictEqual(verified.valid, true);
      assert.strictEqual(verified.data.t, ticket.ticketCode);
      assert.strictEqual(verified.data.tc, 'VIP');
    });

    test('verifySignedTicketPayload should reject tampered or malformed tokens', () => {
      const ticket = createSignedTicketPayload({
        bookingId: '6650a2b8e3f4123456789101',
        bookingReference: 'BKG-20261213-BBBBBB',
        eventId: '6650a2b8e3f4123456789201',
        tierCode: 'GA',
        attendeeId: '6650a2b8e3f4123456789301'
      });

      const tampered = `${ticket.qrToken.slice(0, -4)}XXXX`;
      assert.strictEqual(verifySignedTicketPayload(tampered).valid, false);
      assert.strictEqual(verifySignedTicketPayload('not-a-token').valid, false);
    });

    test('generateQrSvg should produce valid SVG markup for ticket rendering', () => {
      const svg = generateQrSvg('sample.token');
      assert.ok(svg.startsWith('<svg '));
      assert.ok(svg.includes('</svg>'));
    });
  });

  describe('EmailDispatcher', () => {
    test('should dispatch booking confirmation and cancellation emails into outbox', async () => {
      await mailer.sendBookingConfirmation({
        to: 'attendee@example.com',
        attendeeName: 'Vishal',
        eventTitle: 'NodeConf 2026',
        bookingReference: 'BKG-101',
        tickets: [{ ticketCode: 'TKT-001' }],
        totalAmount: 199
      });

      await mailer.sendCancellationNotice({
        to: 'attendee@example.com',
        attendeeName: 'Vishal',
        eventTitle: 'NodeConf 2026',
        bookingReference: 'BKG-101',
        seatCount: 1
      });

      const outbox = mailer.getOutbox();
      assert.strictEqual(outbox.length, 2);
      assert.strictEqual(outbox[0].template, 'booking-confirmation');
      assert.strictEqual(outbox[1].template, 'booking-cancellation');
    });
  });
});
