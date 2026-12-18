# Project 06: Event Management & Booking API

A concurrency-safe, service-layered RESTful backend for event management, tiered ticketing, atomic seat reservations, tamper-proof HMAC-SHA256 QR ticket generation & gate verification, and asynchronous email notifications built with Node.js, Express, MongoDB, and Mongoose.

---

## 📌 Focus Concepts & Features

- **Ticket Tiers & Event Lifecycle (`src/models/event.model.js`)**:
  - Multi-tier ticketing (`VIP`, `GA`, `Early Bird`, etc.) with `totalSeats`, `reservedSeats`, `soldSeats`, per-booking limits (`maxPerBooking`), and computed `availableSeats`.
  - Event publishing lifecycle (`draft`, `published`, `cancelled`, `completed`) with auto-slugification and optimistic concurrency control.
- **Atomic Seat Reservation & Concurrency Management (`Event.reserveSeatsAtomic`, `src/services/booking.service.js`)**:
  - Uses conditional MongoDB `findOneAndUpdate` (`$elemMatch` + `$expr`) inside Mongoose ACID `withTransaction()` sessions so concurrent buyers cannot oversell a ticket tier.
  - Bounded TTL seat holds (`BOOKING_HOLD_TTL_SECONDS`) with automatic expiry rejection (`410 Gone`) and seat release.
- **Signed QR Ticket Generation & Check-In (`src/utils/qrTicket.js`)**:
  - Generates HMAC-SHA256 signed ticket tokens (`createSignedTicketPayload`) with constant-time signature verification (`verifySignedTicketPayload`) and deterministic 21×21 QR SVG rendering (`generateQrSvg`).
  - Gate check-in endpoint (`POST /api/v1/bookings/verify-qr`) preventing duplicate scans (`409 Conflict`).
- **Asynchronous Email Dispatch (`src/utils/mailer.js`)**:
  - Dispatches templated booking confirmation and cancellation emails with an inspectable delivery outbox.
- **Role-Based Access Control (RBAC)**:
  - Four-tier hierarchy: `attendee`, `staff`, `organizer`, `admin`.

---

## 🏗️ Folder Structure

```
projects/06-event-management-booking/
├── .env.example
├── .gitignore
├── package.json
├── README.md
├── src/
│   ├── config/         # Environment config & MongoDB connection + withTransaction helper
│   ├── controllers/    # health, auth, event, booking
│   ├── middleware/     # auth/RBAC, Joi validate, 404, centralized error handler
│   ├── models/         # Mongoose schemas (User, Event, Booking)
│   ├── routes/         # Express route definitions
│   ├── services/       # event.service.js, booking.service.js
│   ├── utils/          # qrTicket (HMAC-SHA256 + SVG), mailer, ApiResponse, ApiError, token
│   ├── validations/    # Joi schemas (auth, event, booking)
│   ├── app.js          # Express application pipeline
│   └── index.js        # Server bootstrap & graceful shutdown
└── test/               # Node.js native test runner suites (17 tests, 7 suites)
```

---

## 🚦 Getting Started

1. **Install Dependencies**:
   ```bash
   npm install
   ```

2. **Configure Environment**:
   ```bash
   cp .env.example .env
   ```

3. **Start the Server**:
   ```bash
   npm run dev   # Development mode (Port 5005)
   npm start     # Production mode
   ```

4. **Run Automated Tests**:
   ```bash
   npm test
   ```

---

## 📡 API Endpoints

### System & Auth
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | API Directory & Welcome Payload | Public |
| `GET` | `/api/v1/health` | Service & Database Telemetry | Public |
| `POST` | `/api/v1/auth/register` | Register attendee account | Public |
| `POST` | `/api/v1/auth/login` | Login & issue JWT | Public |
| `GET` | `/api/v1/auth/me` | Current user profile | Bearer JWT |

### Events & Ticket Tiers
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/events` | List published events with city/category/search filters | Public / Optional JWT |
| `GET` | `/api/v1/events/:idOrSlug` | Get event details & tier seat availability | Public / Optional JWT |
| `POST` | `/api/v1/events` | Create event with ticket tiers | Organizer / Admin |
| `PATCH` | `/api/v1/events/:id` | Update event details | Owner Organizer / Admin |
| `PATCH` | `/api/v1/events/:id/publish` | Publish event for ticket sales | Owner Organizer / Admin |
| `DELETE` | `/api/v1/events/:id` | Delete event | Owner Organizer / Admin |

### Bookings, QR Verification & Analytics
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/bookings/hold` | Atomically reserve seats with hold TTL | Bearer JWT |
| `POST` | `/api/v1/bookings/:id/confirm` | Confirm hold, issue signed QR tickets & send email | Owner / Admin |
| `POST` | `/api/v1/bookings/:id/cancel` | Cancel booking, release seats & send email | Owner / Organizer+ |
| `GET` | `/api/v1/bookings` | List attendee bookings (or all for organizer/admin) | Bearer JWT |
| `GET` | `/api/v1/bookings/:id` | Get booking details & QR SVG previews | Owner / Staff+ |
| `POST` | `/api/v1/bookings/verify-qr` | Verify HMAC QR ticket & check attendee in | Staff+ |
| `GET` | `/api/v1/bookings/events/:eventId/summary` | Per-tier seat occupancy & revenue summary | Owner Organizer / Admin |

---

## 📅 Development Roadmap (Days 59–70) - `Completed`

- [x] **Day 59**: Project workspace initialization, config, Express app, health check & MongoDB ACID transaction helper
- [x] **Day 60**: User model, JWT auth & 4-tier RBAC (`attendee`, `staff`, `organizer`, `admin`)
- [x] **Day 61**: HMAC-SHA256 QR ticket signer/verifier, QR SVG generator & asynchronous `EmailDispatcher`
- [x] **Day 62**: `Event` & `ticketTier` schemas with optimistic concurrency & atomic seat methods
- [x] **Day 63**: Event service, validations & CRUD/publishing routes
- [x] **Day 64**: Event filtering, city/category search & ownership tests
- [x] **Day 65**: `Booking` schema with TTL holds, booking references & embedded signed tickets
- [x] **Day 66**: Atomic seat reservation (`reserveSeatsAtomic`) preventing concurrent overselling
- [x] **Day 67**: Transactional booking confirmation (`confirmSeatsAtomic`), QR ticket issuance & confirmation email dispatch
- [x] **Day 68**: Booking cancellation/refund rollback (`releaseSeatsAtomic`) & cancellation email dispatch
- [x] **Day 69**: Staff QR gate verification (`verify-qr`), duplicate scan prevention (`409 Conflict`) & event tier summary
- [x] **Day 70**: Comprehensive concurrency/QR tests (17 tests across 7 suites) & full documentation sync
