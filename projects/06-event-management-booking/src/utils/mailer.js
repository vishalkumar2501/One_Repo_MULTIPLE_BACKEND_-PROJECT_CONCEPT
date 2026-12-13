const crypto = require('crypto');
const config = require('../config/env');

/**
 * Asynchronous Email Dispatch Service with templated booking notifications
 * and an inspectable in-memory delivery outbox (easily replaceable by SMTP/SES transport).
 */
class EmailDispatcher {
  constructor() {
    this.outbox = [];
  }

  /**
   * Queues and dispatches a structured email asynchronously.
   */
  async send({ to, subject, template, context = {} }) {
    const messageId = `msg_${crypto.randomBytes(6).toString('hex')}`;
    const record = {
      messageId,
      from: config.email.from,
      to,
      subject,
      template,
      context,
      status: 'dispatched',
      dispatchedAt: new Date().toISOString()
    };

    this.outbox.push(record);
    return record;
  }

  async sendBookingConfirmation({ to, attendeeName, eventTitle, bookingReference, tickets, totalAmount }) {
    return this.send({
      to,
      subject: `Booking Confirmed: ${eventTitle} (${bookingReference})`,
      template: 'booking-confirmation',
      context: {
        attendeeName,
        eventTitle,
        bookingReference,
        ticketCount: tickets.length,
        ticketCodes: tickets.map((t) => t.ticketCode),
        totalAmount
      }
    });
  }

  async sendCancellationNotice({ to, attendeeName, eventTitle, bookingReference, seatCount }) {
    return this.send({
      to,
      subject: `Booking Cancelled: ${eventTitle} (${bookingReference})`,
      template: 'booking-cancellation',
      context: {
        attendeeName,
        eventTitle,
        bookingReference,
        seatCount
      }
    });
  }

  getOutbox() {
    return [...this.outbox];
  }

  clearOutbox() {
    this.outbox.length = 0;
  }
}

const mailer = new EmailDispatcher();

module.exports = {
  EmailDispatcher,
  mailer
};
