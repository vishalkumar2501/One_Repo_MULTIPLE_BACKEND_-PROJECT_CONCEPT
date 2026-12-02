# Project 03: Blog & Community Platform API

A robust, enterprise-grade RESTful API for a modern blogging and community platform. Built with Node.js, Express, MongoDB, and Mongoose, this project emphasizes Role-Based Access Control (RBAC), recursive nested comments, SEO-optimized slug generation, full-text search indexing with score weighting, and sliding-window API rate limiting.

---

## 📌 Focus Concepts & Features

- **Role-Based Access Control (RBAC)**: Multi-tier permission hierarchy (`user`, `author`, `moderator`, `admin`) with `ROLE_HIERARCHY`, granular `ROLE_PERMISSIONS`, and ownership guards protecting publishing workflows and administrative operations.
- **Tag & Category Taxonomies**: Administrative category and tag management with automatic SEO slug generation, usage counters, and hex color tagging.
- **Article & Publishing Engine**:
  - Publication lifecycle management (`draft`, `published`, `archived`, `flagged`).
  - Collision-resistant SEO slug generation (`generateUniqueSlug`) and automatic reading time estimation.
  - Excerpt auto-generation and author ownership verification.
- **Full-Text Search Engine**: MongoDB compound weighted text indexes (`title: 10`, `excerpt: 5`, `content: 1`) with relevance score sorting and multi-faceted category/tag/author filtering.
- **Nested & Threaded Comments**: Hierarchical parent-child comment tree supporting bounded reply depth (`MAX_COMMENT_DEPTH = 5`), O(n) recursive `buildCommentTree`, soft deletion preserving reply continuity, and author edit tracking.
- **Sliding-Window Rate Limiting & Moderation**: In-memory sliding-window rate limiter with `X-RateLimit-*` / `Retry-After` headers, content flagging workflows, moderator review queue, and admin account status enforcement.
- **Community Engagement**: Like and bookmark toggles on articles, comment likes, user bookmark lists, and read view counters.

---

## 🏗️ Folder Structure

```
projects/03-blog-community-platform/
├── .env.example
├── .gitignore
├── package.json
├── README.md
├── src/
│   ├── config/         # Environment configuration & resilient MongoDB connection
│   ├── controllers/    # health, auth, category, tag, article, comment, moderation
│   ├── middleware/     # auth/RBAC, sliding-window rateLimiter, validate, 404, errorHandler
│   ├── models/         # Mongoose schemas (User, Category, Tag, Article, Comment)
│   ├── routes/         # Express route definitions
│   ├── utils/          # ApiResponse, ApiError, asyncHandler, token, slugify
│   ├── validations/    # Joi schemas (auth, taxonomy, article, comment/moderation)
│   ├── app.js          # Express application setup & middleware pipeline
│   └── index.js        # Server bootstrap & graceful shutdown listeners
└── test/               # Node.js native test runner suites (134 tests, 38 suites)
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
   # Development mode with nodemon
   npm run dev

   # Production mode
   npm start
   ```

4. **Run Automated Test Suite**:
   ```bash
   npm test
   ```

---

## 📡 API Endpoints

### System & Diagnostics
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | API Directory & Welcome Payload | Public |
| `GET` | `/health` | Health Check & System Telemetry | Public |
| `GET` | `/api/v1/health` | API v1 Diagnostic Health State | Public |

### Authentication & Profile
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | Register user account | Public |
| `POST` | `/api/v1/auth/login` | Authenticate user & issue JWT | Public |
| `GET` | `/api/v1/auth/me` | Get authenticated user profile | Bearer JWT |
| `PATCH` | `/api/v1/auth/profile` | Update profile & social links | Bearer JWT |
| `POST` | `/api/v1/auth/change-password` | Change password | Bearer JWT |
| `PATCH` | `/api/v1/auth/users/:userId/role` | Assign RBAC role | Admin |

### Categories & Tags
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/categories` | List categories with search & pagination | Public |
| `GET` | `/api/v1/categories/:idOrSlug` | Get category by ID or slug | Public |
| `POST` | `/api/v1/categories` | Create category | Admin |
| `PATCH` | `/api/v1/categories/:id` | Update category | Admin |
| `DELETE` | `/api/v1/categories/:id` | Delete category | Admin |
| `GET` | `/api/v1/tags` | List tags sorted by usage | Public |
| `GET` | `/api/v1/tags/:idOrSlug` | Get tag by ID or slug | Public |
| `POST` | `/api/v1/tags` | Create tag | Moderator / Admin |
| `PATCH` | `/api/v1/tags/:id` | Update tag | Moderator / Admin |
| `DELETE` | `/api/v1/tags/:id` | Delete tag | Moderator / Admin |

### Articles, Search & Engagement
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/articles` | List articles with filters & pagination | Public / Optional JWT |
| `GET` | `/api/v1/articles/search` | Weighted full-text search (`?q=...`) | Public |
| `GET` | `/api/v1/articles/bookmarks/me` | List authenticated user's bookmarks | Bearer JWT |
| `GET` | `/api/v1/articles/:idOrSlug` | Retrieve article & increment views | Public / Optional JWT |
| `POST` | `/api/v1/articles` | Create article with auto SEO slug | Author / Mod / Admin |
| `PATCH` | `/api/v1/articles/:id` | Update article | Owner / Admin |
| `DELETE` | `/api/v1/articles/:id` | Delete article | Owner / Admin |
| `PATCH` | `/api/v1/articles/:id/publish` | Publish draft/archived article | Owner / Admin |
| `PATCH` | `/api/v1/articles/:id/archive` | Archive article | Owner / Admin |
| `POST` | `/api/v1/articles/:id/like` | Toggle like reaction | Bearer JWT |
| `POST` | `/api/v1/articles/:id/bookmark` | Toggle bookmark reaction | Bearer JWT |

### Nested Comments & Moderation
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/articles/:articleId/comments` | Get recursive nested comment threads | Public |
| `POST` | `/api/v1/articles/:articleId/comments` | Post comment or nested reply (rate-limited) | Bearer JWT |
| `GET` | `/api/v1/comments/:id` | Get single comment & direct replies | Public |
| `PATCH` | `/api/v1/comments/:id` | Edit own comment | Owner |
| `DELETE` | `/api/v1/comments/:id` | Soft/hard delete comment | Owner / Mod / Admin |
| `POST` | `/api/v1/comments/:id/like` | Toggle comment like | Bearer JWT |
| `POST` | `/api/v1/moderation/articles/:id/flag` | Flag article for moderation | Bearer JWT |
| `POST` | `/api/v1/moderation/comments/:id/flag` | Flag comment for moderation | Bearer JWT |
| `GET` | `/api/v1/moderation/queue` | View flagged articles & comments | Moderator / Admin |
| `PATCH` | `/api/v1/moderation/articles/:id` | Resolve flagged article | Moderator / Admin |
| `PATCH` | `/api/v1/moderation/comments/:id` | Resolve flagged comment | Moderator / Admin |
| `PATCH` | `/api/v1/moderation/users/:userId/status` | Suspend/activate/deactivate user | Admin |

---

## 📅 Development Roadmap (Days 25–36) - `Completed`

- [x] **Day 25**: Project workspace initialization, package.json, environment config, Express server, health check, MongoDB connection & database architecture
- [x] **Day 26**: User & Author models with RBAC (`user`, `author`, `moderator`, `admin`), bcrypt hashing & profile management
- [x] **Day 27**: Authentication & RBAC middleware (JWT verification, role hierarchy, permission guards)
- [x] **Day 28**: Tag & Category schemas with administrative taxonomies & indexing
- [x] **Day 29**: Article schema with SEO slugs, auto-slugify, reading time computation & status workflows
- [x] **Day 30**: Article CRUD APIs with author ownership verification & status transitions
- [x] **Day 31**: Full-Text Search pipeline with MongoDB text indexing, search score weights & multi-facet filters
- [x] **Day 32**: Nested Comment schema with parent-child tree structure, depth limits & moderation flags
- [x] **Day 33**: Comment CRUD & recursive thread retrieval endpoints
- [x] **Day 34**: Community engagement (reactions, likes, bookmarks, view metrics)
- [x] **Day 35**: Sliding-window Rate Limiting middleware & moderation enforcement APIs
- [x] **Day 36**: Comprehensive test suites, performance optimization & full documentation
