# Project 07: IT Asset Management API

A service-layered RESTful backend for IT hardware equipment & software license tracking, employee custody lifecycle workflows, multi-method depreciation computation, and immutable audit logging built with Node.js, Express, MongoDB, and Mongoose.

---

## 📌 Focus Concepts & Features

- **Equipment & Software License Tracking**:
  - Hardware asset registry (`laptop`, `desktop`, `monitor`, `mobile`, `server`, `networking`, `peripheral`) with unique `assetTag`, `serialNumber`, purchase cost, warranty alerts, and custody state.
  - Software license tracking (`per_seat`, `site`, `subscription`, `perpetual`) with `totalSeats`, `usedSeats`, `availableSeats`, renewal alerts, and atomic seat allocation/revocation (`assignSeatAtomic`, `revokeSeatAtomic`).
- **Employee Assignment & Lifecycle (`src/services/lifecycle.service.js`)**:
  - Transactional employee assignment (`available` → `assigned`), return (`assigned` → `available` / `maintenance`), and retirement/disposal transitions inside Mongoose ACID sessions.
- **Depreciation Computation Engine (`src/utils/depreciation.js`)**:
  - Supports **Straight-Line**, **Double Declining Balance**, and **Sum-of-Years-Digits** depreciation schedules returning current book value, accumulated depreciation, remaining useful months, and year-by-year breakdowns.
- **Immutable Audit Logging (`src/models/auditLog.model.js`)**:
  - Logs `created`, `updated`, `assigned`, `returned`, `maintenance_started`, `maintenance_completed`, `retired`, `lost`, `disposed`, `license_assigned`, and `license_revoked`.
- **Portfolio Valuation Analytics**:
  - Aggregates hardware purchase cost vs. current depreciated book value and software seat utilization.

---

## 🏗️ Folder Structure

```
projects/07-asset-management/
├── .env.example
├── .gitignore
├── package.json
├── README.md
├── src/
│   ├── config/         # Environment config & MongoDB connection + withTransaction helper
│   ├── controllers/    # health, auth, asset, license, audit
│   ├── middleware/     # auth/RBAC, Joi validate, 404, centralized error handler
│   ├── models/         # Mongoose schemas (User, Asset, License, AuditLog)
│   ├── routes/         # Express route definitions
│   ├── services/       # lifecycle.service.js
│   ├── utils/          # depreciation engine, ApiResponse, ApiError, token, queryHelpers
│   ├── validations/    # Joi schemas (auth, asset/license)
│   ├── app.js          # Express application pipeline
│   └── index.js        # Server bootstrap & graceful shutdown
└── test/               # Node.js native test runner suites (14 tests, 5 suites)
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
   npm run dev   # Development mode (Port 5006)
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
| `POST` | `/api/v1/auth/register` | Register employee account | Public |
| `POST` | `/api/v1/auth/login` | Login & issue JWT | Public |
| `GET` | `/api/v1/auth/me` | Current user profile | Bearer JWT |

### Hardware Assets, Depreciation & Custody
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/assets` | List/search assets (scoped to own for employees) | Bearer JWT |
| `GET` | `/api/v1/assets/alerts/warranties` | Assets with warranties expiring within window | IT Support+ |
| `GET` | `/api/v1/assets/:idOrTag` | Get asset by ObjectId or Asset Tag | Owner / IT Support+ |
| `GET` | `/api/v1/assets/:idOrTag/depreciation` | Compute depreciation schedule & current book value | IT Support+ |
| `POST` | `/api/v1/assets` | Register new equipment asset | Asset Manager+ |
| `PATCH` | `/api/v1/assets/:id` | Update asset details & depreciation settings | Asset Manager+ |
| `POST` | `/api/v1/assets/:id/assign` | Assign asset to employee (ACID + audit log) | IT Support+ |
| `POST` | `/api/v1/assets/:id/return` | Return asset to inventory or maintenance | IT Support+ |
| `PATCH` | `/api/v1/assets/:id/status` | Transition lifecycle (`maintenance`/`retired`/`lost`/`disposed`) | Asset Manager+ |
| `DELETE` | `/api/v1/assets/:id` | Delete unassigned asset | Admin |

### Software Licenses & Seat Allocation
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/licenses` | List software licenses | IT Support+ |
| `GET` | `/api/v1/licenses/alerts/expiring` | Licenses expiring within window | IT Support+ |
| `POST` | `/api/v1/licenses` | Register software license | Asset Manager+ |
| `PATCH` | `/api/v1/licenses/:id` | Update seat count or renewal metadata | Asset Manager+ |
| `POST` | `/api/v1/licenses/:id/assign` | Atomically assign seat to employee | IT Support+ |
| `POST` | `/api/v1/licenses/:id/revoke` | Atomically revoke seat from employee | IT Support+ |

### Audit Logs & Portfolio Valuation
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/audit/logs` | Paginated immutable audit log | IT Support+ |
| `GET` | `/api/v1/audit/portfolio` | Depreciated hardware valuation & license seat utilization | Asset Manager+ |

---

## 📅 Development Roadmap (Days 71–80) - `Completed`

- [x] **Day 71**: Project workspace initialization, config, Express app, health check & MongoDB ACID transaction helper
- [x] **Day 72**: User model with department/employeeCode, JWT auth & 4-tier RBAC (`employee`, `it_support`, `asset_manager`, `admin`)
- [x] **Day 73**: Multi-method Depreciation Computation Engine (`straight_line`, `double_declining`, `sum_of_years`)
- [x] **Day 74**: `Asset` equipment schema with `assetTag`/`serialNumber` indexes & warranty/depreciation helpers
- [x] **Day 75**: `License` schema with atomic seat allocation/revocation & expiration tracking
- [x] **Day 76**: Asset & License CRUD APIs, depreciation endpoint & warranty/license expiry alerts
- [x] **Day 77**: `AuditLog` immutable history schema & transactional custody assignment/return workflows
- [x] **Day 78**: Asset maintenance/retired/lost/disposed transitions & license seat assign/revoke endpoints
- [x] **Day 79**: Portfolio hardware valuation & software seat utilization analytics (`GET /api/v1/audit/portfolio`)
- [x] **Day 80**: Comprehensive test suites (14 tests across 5 suites) & full documentation sync
