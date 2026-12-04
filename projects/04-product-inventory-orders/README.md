# Project 04: Product Inventory & Order API

A clean, service-layered RESTful backend service for e-commerce inventory management, SKU tracking, low-stock alerts, inventory audit logs, valuation analytics, and transactional order workflows (Mongoose ACID transactions & finite state machine) using Node.js, Express, MongoDB, and Mongoose.

---

## 📌 Focus Concepts & Features

- **Service-Oriented Modular Architecture**: Clean separation between Express route handlers (`controllers/`), business & transaction orchestration (`services/`), and Mongoose schemas (`models/`).
- **Inventory & SKU Tracking**:
  - Normalized unique SKU codes (`SKU_REGEX`), pricing/cost tracking, warehouse locations, and physical vs. reserved stock invariants.
  - Real-time computed virtuals (`availableQuantity`, `stockStatus`: `in_stock` | `low_stock` | `out_of_stock`).
  - Atomic stock adjustments and ACID batch purchase-order restocking.
- **Mongoose ACID Transactions & Order State Machine**:
  - `withTransaction()` session wrapper ensuring atomic stock reservation on order placement and clean rollback on insufficient stock or errors.
  - Immutable `OrderItem` price & SKU snapshots preserved against future catalog changes.
  - Strict finite state machine (`pending` → `confirmed` → `processing` → `shipped` → `delivered`, plus `cancelled` and `refunded`) with status audit history.
  - Automatic inventory deduction on shipment (`shipped`), reserved stock release on cancellation (`cancelled`), and physical stock restoration on refund (`refunded`).
- **Inventory Audit Trail (`StockMovement`)**:
  - Immutable movement log tracking `initial`, `restock`, `adjustment`, `reservation`, `release`, `fulfillment`, and `refund_return`.
- **Low-Stock Alerts & Valuation Analytics**:
  - Dedicated `/api/v1/products/alerts/low-stock` alert endpoint, `$facet` inventory retail/cost valuation pipeline, and sales/top-SKU order analytics.
- **Role-Based Access Control (RBAC)**:
  - Four-tier hierarchy (`customer`, `warehouse_staff`, `manager`, `admin`).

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
│   ├── controllers/    # health, auth, product, order, analytics
│   ├── middleware/     # auth/RBAC, Joi validate, 404, centralized error handler
│   ├── models/         # Mongoose schemas (User, Product, Order, StockMovement)
│   ├── routes/         # Express route definitions
│   ├── services/       # inventory.service.js, order.service.js
│   ├── utils/          # ApiResponse, ApiError, asyncHandler, token, queryHelpers
│   ├── validations/    # Joi schemas (auth, product, order)
│   ├── app.js          # Express application pipeline
│   └── index.js        # Server bootstrap & graceful shutdown
└── test/               # Node.js native test runner suites (23 tests, 9 suites)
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
   npm run dev   # Development mode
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
| `POST` | `/api/v1/auth/register` | Register account | Public |
| `POST` | `/api/v1/auth/login` | Login & issue JWT | Public |
| `GET` | `/api/v1/auth/me` | Current user profile | Bearer JWT |

### Product, SKU Inventory & Audit Trail
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/products` | List/search/filter products with pagination | Public |
| `GET` | `/api/v1/products/alerts/low-stock` | Low-stock & out-of-stock SKU alerts | Warehouse Staff+ |
| `GET` | `/api/v1/products/movements/audit` | Paginated inventory audit movement log | Warehouse Staff+ |
| `POST` | `/api/v1/products/restock/batch` | Atomic ACID batch restock across SKUs | Manager+ |
| `GET` | `/api/v1/products/:idOrSku` | Lookup product by ObjectId or SKU | Public |
| `POST` | `/api/v1/products` | Create new product SKU | Warehouse Staff+ |
| `PATCH` | `/api/v1/products/:id` | Update product details/threshold | Manager+ |
| `PATCH` | `/api/v1/products/:id/stock` | Adjust physical stock (`delta`, `reason`) | Warehouse Staff+ |
| `DELETE` | `/api/v1/products/:id` | Delete product SKU | Admin |

### Orders & State Machine
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/orders` | List orders (own for customers, all for staff+) | Bearer JWT |
| `POST` | `/api/v1/orders` | Place order with ACID stock reservation | Bearer JWT |
| `GET` | `/api/v1/orders/:id` | Get order details | Owner / Staff+ |
| `PATCH` | `/api/v1/orders/:id/status` | Advance order state machine (`confirmed`/`processing`/`shipped`/`delivered`) | Warehouse Staff+ |
| `POST` | `/api/v1/orders/:id/cancel` | Cancel unshipped order or refund delivered order (ACID rollback) | Owner / Staff+ |

### Valuation & Sales Analytics
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/analytics/inventory` | Retail/cost inventory valuation & category breakdown | Warehouse Staff+ |
| `GET` | `/api/v1/analytics/orders` | Gross revenue, status breakdown & top-selling SKUs | Manager+ |

---

## 📅 Development Roadmap (Days 37–48) - `Completed`

- [x] **Day 37**: Project workspace initialization, config, Express server, health check, MongoDB connection & `withTransaction()` ACID session helper
- [x] **Day 38**: User model, JWT auth & RBAC middleware (`customer`, `warehouse_staff`, `manager`, `admin`)
- [x] **Day 39**: Product & SKU model with `availableQuantity`/`stockStatus` virtuals, stock reservation methods & indexes
- [x] **Day 40**: Product CRUD APIs, atomic stock adjustment endpoint & low-stock alerts endpoint
- [x] **Day 41**: Order & OrderItem schemas with immutable price/SKU snapshots
- [x] **Day 42**: Order creation workflow with Mongoose ACID transactions & atomic stock reservation
- [x] **Day 43**: Order State Machine (`pending`, `confirmed`, `processing`, `shipped`, `delivered`, `cancelled`, `refunded`) & transition guards
- [x] **Day 44**: Order cancellation & refund rollback releasing/restoring stock inside ACID transaction
- [x] **Day 45**: Inventory Audit Log / Stock Movement history tracking (`StockMovement`)
- [x] **Day 46**: Restock & purchase order batch updates inside ACID transaction
- [x] **Day 47**: Sales & inventory valuation aggregation analytics
- [x] **Day 48**: Service-layer refactoring, comprehensive test suites & full documentation
