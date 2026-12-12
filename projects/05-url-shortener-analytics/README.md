# Project 05: URL Shortener & Analytics API

A high-throughput, service-layered RESTful URL shortening and click-stream analytics backend built with Node.js, Express, MongoDB, and Mongoose. Designed around Base62 encoding, O(1) in-memory LRU+TTL caching, expiring/click-capped links, referrer & device parsing, MongoDB `$facet` click analytics, and sliding-window rate limiting.

---

## 📌 Focus Concepts & Features

- **Base62 Short Code Generation (`src/utils/base62.js`)**:
  - `encodeBase62()` / `decodeBase62()` base-62 converters and cryptographically random `generateShortCode(7)` (3.52 trillion combinations).
  - Custom alias support (`3–32` chars) with reserved keyword protection and collision checking.
- **In-Memory LRU + TTL Caching (`src/utils/cache.js`)**:
  - O(1) `Map`-backed Least Recently Used (LRU) cache with configurable `maxItems` and per-entry TTL aligned with link expiration.
  - Exposes `X-Cache: HIT | MISS` redirect headers, cache invalidation on update/delete, and live hit-rate telemetry.
- **TTL Expiring & Click-Capped Links (`src/models/shortUrl.model.js`)**:
  - Supports `ttlSeconds` / `expiresAt` (backed by MongoDB TTL index) and `maxClicks` limits returning `410 Gone` once expired or exhausted.
- **Click Stream Tracking & Analytics (`src/models/clickEvent.model.js`, `src/services/analytics.service.js`)**:
  - Privacy-preserving SHA-256 IP hashing (`hashIpAddress`), `User-Agent` parsing (`deviceType`, `browser`, `os`), and `Referer` domain extraction.
  - MongoDB `$facet` aggregation pipeline computing window clicks, unique visitors, daily trends, top referrers, device breakdowns, and browser breakdowns.
- **Sliding-Window Rate Limiting (`src/middleware/rateLimiter.js`)**:
  - Protects `/api/v1` and link creation endpoints with `X-RateLimit-*` and `Retry-After` headers.

---

## 🏗️ Folder Structure

```
projects/05-url-shortener-analytics/
├── .env.example
├── .gitignore
├── package.json
├── README.md
├── src/
│   ├── config/         # Environment config & resilient MongoDB connection manager
│   ├── controllers/    # health, auth, url, analytics
│   ├── middleware/     # auth/optionalAuth, sliding-window rateLimiter, validate, 404, errorHandler
│   ├── models/         # Mongoose schemas (User, ShortUrl, ClickEvent)
│   ├── routes/         # Express route definitions
│   ├── services/       # url.service.js, analytics.service.js
│   ├── utils/          # base62, InMemoryCache (LRU+TTL), userAgentParser, ApiResponse, ApiError, token
│   ├── validations/    # Joi schemas (auth, url)
│   ├── app.js          # Express application pipeline + public /:code redirect
│   └── index.js        # Server bootstrap & graceful shutdown
└── test/               # Node.js native test runner suites (20 tests, 8 suites)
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
   npm run dev   # Development mode (Port 5004)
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
| `GET` | `/api/v1/health` | Service, Database & Cache Telemetry | Public |
| `POST` | `/api/v1/auth/register` | Register account | Public |
| `POST` | `/api/v1/auth/login` | Login & issue JWT | Public |
| `GET` | `/api/v1/auth/me` | Current user profile | Bearer JWT |

### URL Shortening & Redirects
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/urls` | Create short URL (Base62 or custom alias, TTL, maxClicks) | Public / Optional JWT |
| `GET` | `/api/v1/urls` | List owned short URLs with search, tag filter & pagination | Bearer JWT |
| `GET` | `/api/v1/urls/:code` | Get metadata & expiry/click-limit status | Owner / Admin |
| `PATCH` | `/api/v1/urls/:code` | Update destination URL, TTL, active state & refresh cache | Owner / Admin |
| `DELETE` | `/api/v1/urls/:code` | Delete short URL & evict from cache | Owner / Admin |
| `GET` | `/:code` | Cache-first 302 redirect + click stream logging (`410` if expired/capped) | Public |

### Click Analytics & Cache Diagnostics
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/analytics/overview` | User link summary, top links & cache stats | Bearer JWT |
| `GET` | `/api/v1/analytics/urls/:code` | `$facet` click timeline, unique visitors, referrers, devices & browsers | Owner / Admin |
| `GET` | `/api/v1/analytics/cache` | Live LRU+TTL cache hit-rate & eviction diagnostics | Admin |

---

## 📅 Development Roadmap (Days 49–58) - `Completed`

- [x] **Day 49**: Project workspace initialization, config, Express app, health check & MongoDB connection manager
- [x] **Day 50**: Base62 encoder/decoder, crypto short-code generator, O(1) In-Memory LRU+TTL cache & User/JWT auth
- [x] **Day 51**: `ShortUrl` schema with Base62 codes, custom alias validation, MongoDB TTL expiration index & click caps
- [x] **Day 52**: `ClickEvent` click stream model, `User-Agent` parser, referrer domain extractor & SHA-256 IP hashing
- [x] **Day 53**: `url.service.js` cache-first redirect resolution (`X-Cache: HIT/MISS`) & `410 Gone` expiry/cap enforcement
- [x] **Day 54**: URL CRUD APIs with ownership enforcement, cache warming/invalidation & sliding-window rate limiting
- [x] **Day 55**: Link click analytics `$facet` aggregation (daily trends, unique visitors, referrers, devices, browsers)
- [x] **Day 56**: Overview link performance aggregation & admin cache diagnostics endpoint
- [x] **Day 57**: Comprehensive unit & API integration test suites (20 tests across 8 suites)
- [x] **Day 58**: Full documentation sync (`README.md`, `ROADMAP.md`, `CHANGELOG.md`)
