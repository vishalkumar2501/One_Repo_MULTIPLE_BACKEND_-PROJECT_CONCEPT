# Multi-Backend Projects & Concepts Repository

[![Node.js](https://img.shields.io/badge/Node.js-20.x-green.svg)](https://nodejs.org/)
[![Express.js](https://img.shields.io/badge/Express.js-4.x-black.svg)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-brightgreen.svg)](https://mongoosejs.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

A structured, production-focused monorepo housing multiple practical backend projects, micro-services, and architectural concepts. Each project is designed to tackle distinct industry requirements—ranging from standard CRUD APIs to complex aggregations, role-based access control (RBAC), concurrency control, and rate limiting.

---

## 🎯 Repository Objectives

- **Modular Backend Architecture**: Clear separation of concerns with controllers, services, models, middlewares, and route handlers.
- **Progressive Concept Mastery**: Step-by-step implementation of real-world backend features (Auth, Validation, Search/Filter/Pagination, Aggregations, Caching, Error Handling).
- **Portfolio & Production Quality**: Secure, validated, and thoroughly tested REST APIs following industry standards.

---

## 📂 Projects Catalog

| # | Project | Description | Tech Stack | Status | Tests |
|---|---|---|---|---|---|
| **01** | [Job Application Tracker API](projects/01-job-application-tracker) | Full-featured career tracking API with user auth, status workflow, search/filter, and multi-facet analytics. | Node.js, Express, MongoDB, JWT | ✅ *Completed* | 213 passing |
| **02** | [Expense & Budget Tracker API](projects/02-expense-budget-tracker) | Financial tracking API with category budgeting, alerts, recurring subscriptions, CSV/JSON exports, and monthly aggregations. | Express, MongoDB Aggregation | ✅ *Completed* | 106 passing |
| **03** | [Blog & Community Platform API](projects/03-blog-community-platform) | Publishing engine with RBAC, SEO slugs, full-text search, nested comment threads, reactions, moderation, and sliding-window rate limiting. | Express, MongoDB, RBAC | ✅ *Completed* | 134 passing |
| **04** | [Product Inventory & Order API](projects/04-product-inventory-orders) | E-commerce inventory, SKU tracking, ACID transactions, order state machine, audit trail, and valuation analytics. | Express, Mongoose Transactions | ✅ *Completed* | 23 passing |
| **05** | [URL Shortener & Analytics API](projects/05-url-shortener-analytics) | High-throughput URL shortening service with Base62 encoding, LRU+TTL cache, click stream analytics, and rate limiting. | Express, In-memory Cache | ✅ *Completed* | 20 passing |
| **06** | [Event Management & Booking API](projects/06-event-management-booking) | Ticket tiers, atomic seat reservation, concurrency control, HMAC-SHA256 QR tickets, and async email dispatch. | Express, Concurrency handling | ✅ *Completed* | 17 passing |
| **07** | [Asset Management API](projects/07-asset-management) | IT equipment & software license tracking, employee assignment lifecycle, depreciation schedules, and audit logs. | Express, MongoDB | ✅ *Completed* | 14 passing |
| **08** | [Recruiter Email & Pipeline API](projects/08-recruiter-email-pipeline) | Candidate pipeline FSM, templated automated emails, async job queue with DLQ, signed webhooks, and funnel analytics. | Express, Background Tasks | ✅ *Completed* | 16 passing |
| **09** | [Multi-Tenant SaaS Billing & Subscription API](projects/09-saas-billing-subscriptions) | Multi-tenant org isolation, subscription FSM, mid-cycle proration, idempotent usage metering, invoicing, and HMAC payment webhooks. | Express, Multi-Tenancy, ACID | ✅ *Completed* | 15 passing |
| **10** | [API Gateway, Webhook Relay & Notification Hub](projects/10-api-gateway-webhook-relay) | Token bucket rate limiting, 3-state circuit breaker, wildcard webhook fan-out with DLQ, and multi-channel fallback notifications. | Express, Resilience Patterns | ✅ *Completed* | 12 passing |
| **11** | [Real-Time Task & Team Collaboration API](projects/11-realtime-task-collaboration) | Workspaces, Kanban WIP limits, lexorank card moves, optimistic concurrency, SSE live stream with replay, `@mention` comments, and activity feeds. | Express, SSE, Kanban | ✅ *Completed* | 13 passing |
| **12** | [Distributed File Vault & Presigned Sharing API](projects/12-distributed-file-vault) | Chunked multipart uploads, CAS SHA-256 deduplication, HMAC expiring presigned URLs, fine-grained ACLs, and access audits. | Express, CAS Storage, HMAC | ✅ *Completed* | 11 passing |

---

## 🛠️ Tech Stack & Concepts

- **Runtime & Framework**: Node.js, Express.js
- **Database**: MongoDB with Mongoose ODM
- **Security & Authentication**: JSON Web Tokens (JWT), bcrypt password hashing, Helmet, CORS, Rate Limiting
- **Validation**: Joi / Schema-level Mongoose validation
- **Architecture**: Controller-Service-Repository Pattern, Centralized Error Handling, Modular Routers

---

## 🚀 Getting Started

### Prerequisites
- Node.js (v18.x or later)
- MongoDB Community Server or MongoDB Atlas cluster URI
- npm or yarn

### Running a Project
Navigate to any individual project directory or use root scripts:
```bash
# Clone the repository
git clone https://github.com/vishalkumar2501/One_Repo_MULTIPLE_BACKEND_-PROJECT_CONCEPT.git
cd One_Repo_MULTIPLE_BACKEND_-PROJECT_CONCEPT

# Run all automated tests across all 12 completed projects (594 tests total)
npm test

# Run individual projects in development mode
npm run dev:project-01   # Job Application Tracker (Port 5000)
npm run dev:project-02   # Expense & Budget Tracker (Port 5001)
npm run dev:project-03   # Blog & Community Platform (Port 5002)
npm run dev:project-04   # Product Inventory & Order API (Port 5003)
npm run dev:project-05   # URL Shortener & Analytics API (Port 5004)
npm run dev:project-06   # Event Management & Booking API (Port 5005)
npm run dev:project-07   # IT Asset Management API (Port 5006)
npm run dev:project-08   # Recruiter Email & Pipeline API (Port 5007)
npm run dev:project-09   # Multi-Tenant SaaS Billing & Subscription API (Port 5008)
npm run dev:project-10   # API Gateway, Webhook Relay & Notification Hub (Port 5009)
npm run dev:project-11   # Real-Time Task & Team Collaboration API (Port 5010)
npm run dev:project-12   # Distributed File Vault & Presigned Sharing API (Port 5011)

# Or run directly inside a project folder
cd projects/03-blog-community-platform
npm install
cp .env.example .env
npm run dev
```

---

## 📖 Tracking & Progress
- Detailed step-by-step daily milestones: [ROADMAP.md](ROADMAP.md)
- Chronological release & development log: [CHANGELOG.md](CHANGELOG.md)

---

## 📜 License
This repository is licensed under the [MIT License](LICENSE).
