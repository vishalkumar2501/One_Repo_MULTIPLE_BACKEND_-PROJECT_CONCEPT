# Project 09: Multi-Tenant SaaS Billing & Subscription API

A service-layered RESTful backend for multi-tenant SaaS billing, subscription lifecycle management, mid-cycle integer-cents proration, idempotent metered usage ingestion, transactional invoicing with tax and credit balances, HMAC-SHA256 payment webhook deduplication, and MRR/ARR revenue analytics built with Node.js, Express, MongoDB, and Mongoose.

---

## 📌 Focus Concepts & Features

- **Multi-Tenant Organization Isolation (`src/middleware/tenantContext.js`, `src/models/organization.model.js`)**:
  - Resolves tenant scope via `X-Organization-Id` header or `:orgId` route param, blocks cross-tenant access (`403 Forbidden`), and enforces per-tenant RBAC (`member` < `billing_viewer` < `org_admin`).
- **SaaS Plans & Subscription Lifecycle FSM (`src/models/plan.model.js`, `src/models/subscription.model.js`)**:
  - Configurable monthly/yearly plans with included seat/API/storage entitlements and metered overage rates, plus a strict finite state machine (`trialing`, `active`, `past_due`, `paused`, `canceled`, `expired`) and immutable plan snapshots.
- **Integer-Cents Mid-Cycle Proration (`src/utils/proration.js`)**:
  - Computes exact unused-time credits and new-plan remaining-cycle charges in integer cents (`calculateProration`), handling upgrades (`pendingProrationCents`) and downgrades (`creditBalanceCents`) without floating-point drift.
- **Idempotent Metered Usage Ingestion (`src/models/usageRecord.model.js`)**:
  - Deduplicates retried telemetry events via `Idempotency-Key` header or deterministic payload hashing (`organizationId + idempotencyKey` unique index) and computes real-time quota overages (`GET /api/v1/usage/summary`).
- **Invoicing Engine & ACID Transactions (`src/models/invoice.model.js`, `src/services/invoice.service.js`)**:
  - Generates itemized invoices combining base plan, extra seats, proration adjustments, metered overages, tax (basis points), and credit balance application inside MongoDB ACID transactions (`withTransaction`).
- **HMAC-SHA256 Idempotent Payment Webhooks & Revenue Analytics (`src/utils/idempotency.js`, `src/models/webhookEvent.model.js`)**:
  - Constant-time HMAC verification (`X-Billing-Signature: t=<ts>,v1=<hex>`) with replay tolerance window, duplicate `eventId` deduplication, payload conflict detection (`409 Conflict`), and `$facet` MRR/ARR/overage analytics (`GET /api/v1/invoices/analytics/revenue`).

---

## 🏗️ Folder Structure

```
projects/09-saas-billing-subscriptions/
├── .env.example
├── .gitignore
├── package.json
├── README.md
├── src/
│   ├── config/         # Environment config & MongoDB connection + withTransaction
│   ├── controllers/    # health, auth, organization, plan, subscription, usage, invoice, webhook
│   ├── middleware/     # auth/RBAC, requireTenant isolation, Joi validate, 404, errorHandler
│   ├── models/         # User, Organization, Plan, Subscription, UsageRecord, Invoice, WebhookEvent
│   ├── routes/         # Express route definitions
│   ├── services/       # subscription.service.js, invoice.service.js
│   ├── utils/          # proration, idempotency, ApiResponse, ApiError, token, queryHelpers
│   ├── validations/    # Joi schemas (auth, billing/org/plan/subscription/usage/invoice/webhook)
│   ├── app.js          # Express application pipeline
│   └── index.js        # Server bootstrap & graceful shutdown
└── test/               # Node.js native test runner suites (15 tests, 5 suites)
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
   npm run dev   # Development mode (Port 5008)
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
| `GET` | `/api/v1/health` | Service, Database & Billing Config Health | Public |
| `POST` | `/api/v1/auth/register` | Register SaaS user account | Public |
| `POST` | `/api/v1/auth/login` | Login & issue JWT | Public |
| `GET` | `/api/v1/auth/me` | Current user profile | Bearer JWT |

### Organizations & Plans
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/organizations` | Create tenant organization | Bearer JWT |
| `GET` | `/api/v1/organizations` | List user's organizations | Bearer JWT |
| `GET` | `/api/v1/organizations/:orgId` | Get tenant details (isolated) | Tenant Member+ |
| `POST` | `/api/v1/organizations/:orgId/members` | Add/update tenant member role | Tenant Org Admin |
| `GET` | `/api/v1/plans` | List active SaaS pricing plans | Public |
| `POST` | `/api/v1/plans` | Create pricing plan with entitlements/rates | Org Admin / Super Admin |

### Subscriptions & Metered Usage
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/subscriptions` | Initialize tenant subscription (trial/active) | Tenant Org Admin |
| `GET` | `/api/v1/subscriptions/current` | Get tenant's active subscription | Tenant Billing Viewer+ |
| `PATCH` | `/api/v1/subscriptions/:id/plan` | Upgrade/downgrade plan with proration | Tenant Org Admin |
| `POST` | `/api/v1/subscriptions/:id/cancel` | Cancel immediately or at period end | Tenant Org Admin |
| `POST` | `/api/v1/usage` | Ingest metered usage (`Idempotency-Key`) | Tenant Member+ |
| `GET` | `/api/v1/usage/summary` | Current period usage & overage estimate | Tenant Billing Viewer+ |

### Invoices, Webhooks & Revenue Analytics
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/invoices/generate` | Generate itemized period invoice (ACID) | Tenant Org Admin |
| `GET` | `/api/v1/invoices` | List tenant invoices with filters/pagination | Tenant Billing Viewer+ |
| `GET` | `/api/v1/invoices/:id` | Get invoice details | Tenant Billing Viewer+ |
| `GET` | `/api/v1/invoices/analytics/revenue` | MRR, ARR, status & overage revenue breakdown | Tenant Billing Viewer+ |
| `POST` | `/api/v1/webhooks/payment-events` | Idempotent payment event ingestion | HMAC-SHA256 |
| `GET` | `/api/v1/webhooks/events` | Inspect processed/ignored webhook log | Org Admin / Super Admin |

---

## 📅 Development Roadmap (Days 91–100) - `Completed`

- [x] **Day 91**: Project workspace initialization, config, Express app, health & ACID transaction helper
- [x] **Day 92**: User RBAC, multi-tenant `Organization` schema & `requireTenant` isolation middleware
- [x] **Day 93**: Integer-cents `proration.js` math & HMAC-SHA256 `idempotency.js` replay verifier
- [x] **Day 94**: `Plan` catalog, `Subscription` FSM & plan-change mid-cycle proration service
- [x] **Day 95**: `UsageRecord` schema & idempotent metered usage ingestion (`Idempotency-Key`)
- [x] **Day 96**: Tenant usage summary & overage calculation APIs
- [x] **Day 97**: `Invoice` schema & transactional period invoice generator (base + seats + proration + overage + tax - credits)
- [x] **Day 98**: `WebhookEvent` deduplication log, HMAC payment webhook processor & MRR/ARR revenue analytics
- [x] **Day 99**: Comprehensive unit & API integration tests (15 tests across 5 suites)
- [x] **Day 100**: Root monorepo scripts & full documentation sync (`README.md`, `ROADMAP.md`, `CHANGELOG.md`)
