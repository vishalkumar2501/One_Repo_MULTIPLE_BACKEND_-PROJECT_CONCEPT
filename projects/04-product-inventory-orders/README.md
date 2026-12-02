# Project 04: Product Inventory & Order API

A production-focused RESTful backend service for e-commerce inventory management, SKU tracking, low-stock alerts, and transactional order workflows (Mongoose ACID transactions & order state machine) using Node.js, Express, MongoDB, and Mongoose.

---

## 📌 Focus Concepts & Features

- **Inventory & SKU Tracking** *(Implemented)*:
  - Normalized unique SKU codes (`SKU_REGEX`), pricing/cost tracking, warehouse locations, and physical vs. reserved stock invariants.
  - Real-time computed virtuals (`availableQuantity`, `stockStatus`: `in_stock` | `low_stock` | `out_of_stock`).
  - Atomic stock adjustments with negative-stock and reserved-unit protection.
- **Low-Stock Alerts** *(Implemented)*:
  - Per-product `lowStockThreshold` with dedicated `/api/v1/products/alerts/low-stock` endpoint for warehouse staff.
- **Role-Based Access Control (RBAC)** *(Implemented)*:
  - Four-tier hierarchy (`customer`, `warehouse_staff`, `manager`, `admin`).
- **Mongoose ACID Transactions & Order State Machine** *(Planned — Days 41–48)*:
  - `withTransaction()` session helper ready in `src/config/db.js`.
  - Order creation with atomic stock reservation, order state machine (`pending` → `confirmed` → `shipped` → `delivered` / `cancelled`), and stock release/rollback on cancellation.

---

## 🏗️ Folder Structure

```
projects/04-product-inventory-orders/
├── .env.example
├── .gitignore
├── package.json
├── README.md
├── src/
│   ├── config/         # Environment config & MongoDB connection + withTransaction helper
│   ├── controllers/    # health, auth, product
│   ├── middleware/     # auth/RBAC, Joi validate, 404, centralized error handler
│   ├── models/         # Mongoose schemas (User, Product)
│   ├── routes/         # Express route definitions
│   ├── utils/          # ApiResponse, ApiError, asyncHandler, JWT token utility
│   ├── validations/    # Joi schemas (auth, product)
│   ├── app.js          # Express application pipeline
│   └── index.js        # Server bootstrap & graceful shutdown
└── test/               # Node.js native test runner suites
```

---

## 📡 API Endpoints (Days 37–40)

### System & Auth
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | API Directory & Welcome Payload | Public |
| `GET` | `/api/v1/health` | Service & Database Telemetry | Public |
| `POST` | `/api/v1/auth/register` | Register account | Public |
| `POST` | `/api/v1/auth/login` | Login & issue JWT | Public |
| `GET` | `/api/v1/auth/me` | Current user profile | Bearer JWT |

### Product & SKU Inventory
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/products` | List/search/filter products with pagination | Public |
| `GET` | `/api/v1/products/alerts/low-stock` | Low-stock & out-of-stock SKU alerts | Warehouse Staff+ |
| `GET` | `/api/v1/products/:idOrSku` | Lookup product by ObjectId or SKU | Public |
| `POST` | `/api/v1/products` | Create new product SKU | Warehouse Staff+ |
| `PATCH` | `/api/v1/products/:id` | Update product details/threshold | Manager+ |
| `PATCH` | `/api/v1/products/:id/stock` | Adjust physical stock (`delta`, `reason`) | Warehouse Staff+ |
| `DELETE` | `/api/v1/products/:id` | Delete product SKU | Admin |

---

## 📅 Development Roadmap (Days 37–48) - `In Progress`

- [x] **Day 37**: Project workspace initialization, config, Express app, health check, MongoDB connection & `withTransaction` session helper
- [x] **Day 38**: User model, JWT auth & RBAC middleware (`customer`, `warehouse_staff`, `manager`, `admin`)
- [x] **Day 39**: Product & SKU model with `availableQuantity`/`stockStatus` virtuals, stock reservation methods & text/compound indexes
- [x] **Day 40**: Product CRUD APIs, atomic stock adjustment endpoint & low-stock alerts endpoint
- [ ] **Day 41**: Order & OrderItem schemas with immutable price/SKU snapshots
- [ ] **Day 42**: Order creation workflow with Mongoose ACID transactions & atomic stock reservation
- [ ] **Day 43**: Order State Machine (`pending`, `confirmed`, `processing`, `shipped`, `delivered`, `cancelled`) & transition guards
- [ ] **Day 44**: Order cancellation & refund rollback releasing reserved stock inside ACID transaction
- [ ] **Day 45**: Inventory Audit Log / Stock Movement history tracking
- [ ] **Day 46**: Restock & purchase order batch updates
- [ ] **Day 47**: Sales & inventory valuation aggregation analytics
- [ ] **Day 48**: Comprehensive ACID transaction tests & full documentation
