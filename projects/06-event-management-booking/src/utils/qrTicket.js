const crypto = require('crypto');
const config = require('../config/env');

/**
 * Generates a unique ticket code (e.g. TKT-A1B2C3D4).
 */
const generateTicketCode = () => {
  return `TKT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
};

/**
 * Signs a ticket payload using HMAC-SHA256 for tamper-proof QR verification.
 * Returns `{ ticketCode, qrToken, qrPayload }`.
 *
 * @param {Object} params
 * @returns {{ ticketCode: string, qrToken: string, qrPayload: string }}
 */
const createSignedTicketPayload = ({
  ticketCode = generateTicketCode(),
  bookingId,
  bookingReference,
  eventId,
  tierCode,
  attendeeId
}) => {
  const payloadObj = {
    t: ticketCode,
    b: bookingId.toString(),
    r: bookingReference,
    e: eventId.toString(),
    tc: tierCode,
    a: attendeeId.toString(),
    iat: Date.now()
  };

  const encodedPayload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', config.qr.signingSecret)
    .update(encodedPayload)
    .digest('base64url');

  const qrToken = `${encodedPayload}.${signature}`;
  return {
    ticketCode,
    qrToken,
    qrPayload: JSON.stringify(payloadObj)
  };
};

/**
 * Verifies an HMAC-SHA256 signed QR ticket token using constant-time comparison.
 *
 * @param {string} qrToken
 * @returns {{ valid: boolean, data: Object|null, reason?: string }}
 */
const verifySignedTicketPayload = (qrToken) => {
  if (!qrToken || typeof qrToken !== 'string' || !qrToken.includes('.')) {
    return { valid: false, data: null, reason: 'Malformed QR ticket token' };
  }

  const parts = qrToken.split('.');
  if (parts.length !== 2) {
    return { valid: false, data: null, reason: 'Invalid QR token structure' };
  }

  const [encodedPayload, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', config.qr.signingSecret)
    .update(encodedPayload)
    .digest('base64url');

  const bufProvided = Buffer.from(providedSig);
  const bufExpected = Buffer.from(expectedSig);

  if (bufProvided.length !== bufExpected.length || !crypto.timingSafeEqual(bufProvided, bufExpected)) {
    return { valid: false, data: null, reason: 'Invalid QR ticket signature' };
  }

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    return { valid: true, data: parsed };
  } catch {
    return { valid: false, data: null, reason: 'Corrupted QR payload' };
  }
};

/**
 * Generates a deterministic 21x21 QR-style SVG matrix from the signed QR token
 * for lightweight rendering without native image dependencies.
 */
const generateQrSvg = (qrToken, size = 168) => {
  const hash = crypto.createHash('sha256').update(String(qrToken)).digest();
  const grid = 21;
  const cell = Math.floor(size / grid);
  const rects = [];

  const isFinderCell = (r, c) =>
    (r < 7 && c < 7) || (r < 7 && c >= grid - 7) || (r >= grid - 7 && c < 7);

  for (let r = 0; r < grid; r += 1) {
    for (let c = 0; c < grid; c += 1) {
      let filled = false;
      if (isFinderCell(r, c)) {
        const lr = r >= grid - 7 ? r - (grid - 7) : r;
        const lc = c >= grid - 7 ? c - (grid - 7) : c;
        filled =
          lr === 0 || lr === 6 || lc === 0 || lc === 6 || (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4);
      } else {
        const idx = (r * grid + c) % hash.length;
        filled = (hash[idx] & (1 << ((r + c) % 8))) !== 0;
      }

      if (filled) {
        rects.push(`<rect x="${c * cell}" y="${r * cell}" width="${cell}" height="${cell}" fill="#111827"/>`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="100%" height="100%" fill="#ffffff"/>${rects.join('')}</svg>`;
};

module.exports = {
  generateTicketCode,
  createSignedTicketPayload,
  verifySignedTicketPayload,
  generateQrSvg
};
