# Project 10: API Gateway, Rate-Limited Webhook Relay & Notification Hub

A service-layered RESTful backend for API gateway key management, Token Bucket rate limiting (`X-Api-Key` & JWT), 3-state circuit breaking, wildcard topic webhook fan-out with exponential backoff & dead-letter recovery, HMAC-SHA256 outbound payload signing, and multi-channel notifications (`email`, `sms`, `slack`, `push`) with automatic fallback routing built with Node.js, Express, MongoDB, and Mongoose.

---

## 📌 Focus Concepts & Features

- **API Key Registry & Dual Gateway Ingress (`src/models/apiKey.model.js`, `src/middleware/auth.js`)**:
  - Stores HMAC-SHA256 peppered API key digests (`gw_live_*`), granular scopes (`relay:publish`, `notify:send`, `endpoints:read`, `analytics:read`), and per-key burst/refill quotas.
- **Token Bucket Rate Limiter (`src/utils/rateLimiter.js`)**:
  - Enforces per-API-key / per-user burst capacities and continuous token refills, emitting standard `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`, and `Retry-After` headers (`429 Too Many Requests`).
- **3-State Circuit Breaker Registry (`src/utils/circuitBreaker.js`)**:
  - Tracks target webhook endpoints and notification channels across `CLOSED` -> `OPEN` -> `HALF_OPEN` states to short-circuit failing downstream targets and prevent cascading retries.
- **Wildcard Webhook Relay, Exponential Backoff & DLQ (`src/models/webhookEndpoint.model.js`, `src/utils/relayQueue.js`)**:
  - Topic-pattern matching (`*`, `order.*`, exact matches), HMAC-SHA256 outbound signatures (`X-Relay-Signature: t=<ts>,v1=<hex>`), persistent `RelayDelivery` attempt logs, and dead-letter queue replay (`POST /api/v1/relay/dlq/retry`).
- **Multi-Channel Notification Hub & Fallback Routing (`src/utils/channelDispatcher.js`, `src/models/notification.model.js`)**:
  - Dispatches alerts across `email`, `sms`, `slack`, and `push`, automatically falling back to secondary channels when a primary adapter fails or its circuit opens (`sent` / `fallback_sent`).
- **Gateway & Notification Analytics (`src/services/notification.service.js`)**:
  - MongoDB `$facet` aggregations combined with live runtime rate-limiter, relay-queue, and circuit-breaker snapshots (`GET /api/v1/notifications/analytics/overview`).

---

## 🏗️ Folder Structure

```
projects/10-api-gateway-webhook-relay/
├── .env.example
├── .gitignore
├── package.json
├── README.md
├── src/
│   ├── config/         # Environment config & MongoDB connection
│   ├── controllers/    # health, auth, apiKey, endpoint, relay, notification
│   ├── middleware/     # JWT/RBAC, authenticateGateway, Joi validate, 404, errorHandler
│   ├── models/         # User, ApiKey, WebhookEndpoint, RelayDelivery, Notification
│   ├── routes/         # Express route definitions
│   ├── services/       # relay.service.js, notification.service.js
│   ├── utils/          # rateLimiter, circuitBreaker, relayQueue, channelDispatcher, webhookSigner
│   ├── validations/    # Joi schemas (auth, relay/apiKey/endpoint/notification)
│   ├── app.js          # Express application pipeline
│   └── index.js        # Server bootstrap & graceful shutdown
└── test/               # Node.js native test runner suites (12 tests, 5 suites)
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
   npm run dev   # Development mode (Port 5009)
   npm start     # Production mode
   ```

4. **Run Automated Tests**:
   ```bash
   npm test
   ```

---

## 📡 API Endpoints

### System, Auth & API Keys
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | API Directory & Welcome Payload | Public |
| `GET` | `/api/v1/health` | Service, Database, Rate Limiter & Circuit Diagnostics | Public |
| `POST` | `/api/v1/auth/register` | Register developer/ops account | Public |
| `POST` | `/api/v1/auth/login` | Login & issue JWT | Public |
| `GET` | `/api/v1/auth/me` | Current user profile | Bearer JWT |
| `POST` | `/api/v1/api-keys` | Issue scoped `gw_live_*` API key with rate limit | Developer+ |
| `GET` | `/api/v1/api-keys` | List user's API keys | Bearer JWT |
| `DELETE` | `/api/v1/api-keys/:id` | Revoke API key | Developer+ |

### Webhook Endpoints & Relay Pipeline
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/endpoints` | Register webhook subscriber with wildcard topics | Developer+ |
| `GET` | `/api/v1/endpoints` | List webhook endpoints | Bearer JWT |
| `PATCH` | `/api/v1/endpoints/:id` | Update URL, topics, retries, or active status | Developer+ |
| `POST` | `/api/v1/endpoints/:id/rotate-secret` | Rotate HMAC signing secret | Developer+ |
| `POST` | `/api/v1/relay/events` | Publish event & fan-out signed webhooks (rate-limited) | `X-Api-Key` (`relay:publish`) or JWT |
| `GET` | `/api/v1/relay/deliveries` | List delivery ledger & attempt history | Bearer JWT |
| `POST` | `/api/v1/relay/dlq/retry` | Replay failed dead-letter deliveries | Developer+ |
| `GET` | `/api/v1/relay/circuits` | Inspect circuit breaker & relay queue stats | Viewer+ |
| `POST` | `/api/v1/relay/circuits/:targetKey/reset` | Manually reset open circuit breaker | Ops Manager+ |

### Multi-Channel Notification Hub & Analytics
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/notifications/send` | Dispatch alert with ordered fallback channels | `X-Api-Key` (`notify:send`) or JWT |
| `GET` | `/api/v1/notifications` | List notification delivery logs | Bearer JWT |
| `GET` | `/api/v1/notifications/analytics/overview` | Relay + notification `$facet` & runtime telemetry | Viewer+ |

---

## 📅 Development Roadmap (Days 101–110) - `Completed`

- [x] **Day 101**: Project workspace initialization, config, Express app & health telemetry
- [x] **Day 102**: `TokenBucketRateLimiter` & 3-state `CircuitBreakerRegistry` engines
- [x] **Day 103**: `User` RBAC, `ApiKey` hashed credential store & `authenticateGateway` ingress middleware
- [x] **Day 104**: `WebhookEndpoint` wildcard topic matcher & HMAC-SHA256 `webhookSigner.js`
- [x] **Day 105**: `RelayDelivery` ledger & async `RelayJobQueue` with exponential backoff
- [x] **Day 106**: Dead-letter queue (DLQ) replay & circuit breaker diagnostic/reset endpoints
- [x] **Day 107**: `Notification` schema & `ChannelDispatcher` (`email`, `sms`, `slack`, `push`) fallback router
- [x] **Day 108**: Gateway & notification `$facet` analytics overview endpoint
- [x] **Day 109**: Comprehensive unit & API integration tests (12 tests across 5 suites)
- [x] **Day 110**: Root monorepo scripts & full documentation sync (`README.md`, `ROADMAP.md`, `CHANGELOG.md`)
