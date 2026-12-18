# Project 08: Recruiter Email & Pipeline API

A service-layered RESTful backend for candidate hiring pipeline management, finite state machine stage transitions, templated automated email dispatching, in-process async job queues with exponential backoff & dead-letter recovery, HMAC-SHA256 webhook verification, and recruiting funnel analytics built with Node.js, Express, MongoDB, and Mongoose.

---

## 📌 Focus Concepts & Features

- **Candidate Hiring Pipeline & Finite State Machine (`src/models/candidate.model.js`)**:
  - Tracks candidates across stages (`applied`, `screening`, `interview`, `offer`, `hired`, `rejected`, `withdrawn`) with enforced allowed transitions, stage history audit trail, interviewer assignments, and stage durations.
- **Templated Mail Triggers & Variable Interpolation (`src/utils/templateEngine.js`)**:
  - Dynamic `{{variable}}` / `{{nested.key}}` extraction (`extractVariables`) and safe interpolation (`renderTemplate`) supporting strict mode validation before dispatching automated stage-change emails or manual outreach.
- **Resilient Async Job Queue & Dead-Letter Queue (`src/utils/jobQueue.js`)**:
  - Concurrent worker processing with bounded retries, exponential backoff, persistent `EmailDeliveryLog` tracking (`queued` -> `sent` -> `delivered` -> `opened` / `bounced` / `failed`), and dead-letter recovery (`retryDeadLetterQueue`).
- **Signed Email Provider Webhooks (`src/utils/webhookSignature.js`)**:
  - Timing-safe HMAC-SHA256 verification (`x-webhook-signature` header via `signWebhookPayload` / `verifyWebhookSignature`) to authenticate external email delivery callbacks (`delivered`, `opened`, `bounced`, `complained`, `failed`).
- **Role-Based Access Control (`src/middleware/auth.js`)**:
  - 4-tier RBAC hierarchy (`interviewer` < `recruiter` < `hiring_manager` < `admin`) controlling template creation/deletion, candidate outreach, funnel analytics, and DLQ reprocessing.
- **Recruiting Funnel & Email Delivery Analytics**:
  - MongoDB aggregation breakdowns across pipeline stages and email delivery statuses (`GET /api/v1/candidates/analytics/funnel`).

---

## 🏗️ Folder Structure

```
projects/08-recruiter-email-pipeline/
├── .env.example
├── .gitignore
├── package.json
├── README.md
├── src/
│   ├── config/         # Environment config & MongoDB connection
│   ├── controllers/    # health, auth, template, candidate, webhook
│   ├── middleware/     # auth/RBAC, Joi validate, 404, centralized error handler
│   ├── models/         # Mongoose schemas (User, EmailTemplate, Candidate, EmailDeliveryLog)
│   ├── routes/         # Express route definitions
│   ├── services/       # pipeline.service.js (FSM transitions, queued mail orchestration, analytics)
│   ├── utils/          # templateEngine, jobQueue, webhookSignature, ApiResponse, ApiError, token, queryHelpers
│   ├── validations/    # Joi schemas (auth, pipeline/template/webhook)
│   ├── app.js          # Express application pipeline
│   └── index.js        # Server bootstrap & graceful shutdown
└── test/               # Node.js native test runner suites (16 tests, 8 suites)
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
   npm run dev   # Development mode (Port 5007)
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
| `GET` | `/api/v1/health` | Service, Database & Queue Telemetry | Public |
| `POST` | `/api/v1/auth/register` | Register recruiter/interviewer account | Public |
| `POST` | `/api/v1/auth/login` | Login & issue JWT | Public |
| `GET` | `/api/v1/auth/me` | Current user profile | Bearer JWT |

### Email Templates
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/templates` | List email templates | Recruiter+ |
| `POST` | `/api/v1/templates` | Create template & auto-extract `{{variables}}` | Recruiter+ |
| `PATCH` | `/api/v1/templates/:id` | Update template subject, body, or trigger stage | Recruiter+ |
| `DELETE` | `/api/v1/templates/:id` | Delete email template | Hiring Manager+ |

### Candidates, Pipeline Transitions & Funnel Analytics
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/candidates/analytics/funnel` | Stage distribution & email delivery breakdown | Recruiter+ |
| `GET` | `/api/v1/candidates` | List/filter candidates with pagination | Bearer JWT |
| `GET` | `/api/v1/candidates/:id` | Get candidate profile & stage history | Bearer JWT |
| `POST` | `/api/v1/candidates` | Create candidate & optionally trigger welcome mail | Recruiter+ |
| `PATCH` | `/api/v1/candidates/:id/stage` | Transition pipeline stage (FSM) & queue email | Recruiter+ |
| `POST` | `/api/v1/candidates/:id/email` | Queue manual/custom templated email | Recruiter+ |

### Webhooks & Async Queue Resilience
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/webhooks/email-events` | Ingest signed delivery webhook (`x-webhook-signature`) | HMAC-SHA256 |
| `GET` | `/api/v1/webhooks/queue/stats` | Inspect active, queued, failed & DLQ metrics | Recruiter+ |
| `POST` | `/api/v1/webhooks/queue/retry-dlq` | Requeue failed dead-letter jobs for processing | Hiring Manager+ |

---

## 📅 Development Roadmap (Days 81–90) - `Completed`

- [x] **Day 81**: Project workspace initialization, config, Express app, health & queue telemetry
- [x] **Day 82**: User model, JWT auth & 4-tier RBAC (`interviewer`, `recruiter`, `hiring_manager`, `admin`)
- [x] **Day 83**: Safe `{{variable}}` template interpolation engine, async job queue with backoff/DLQ & HMAC webhook signing
- [x] **Day 84**: `EmailTemplate`, `Candidate` (FSM stage graph) & `EmailDeliveryLog` schemas
- [x] **Day 85**: Email Template CRUD APIs with automatic placeholder extraction & strict-mode validation
- [x] **Day 86**: Candidate intake, stage transition FSM & automated templated email queueing
- [x] **Day 87**: HMAC-SHA256 webhook verification & delivery log event synchronization
- [x] **Day 88**: Dead-letter queue (DLQ) telemetry & authorized recovery endpoints
- [x] **Day 89**: Candidate recruiting funnel & email delivery analytics aggregation (`GET /api/v1/candidates/analytics/funnel`)
- [x] **Day 90**: Comprehensive test suites (16 tests across 8 suites) & full repository documentation sync
