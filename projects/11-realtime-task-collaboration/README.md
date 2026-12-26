# Project 11: Real-Time Task & Team Collaboration API

A service-layered RESTful backend for team workspaces, Kanban boards with column WIP limits, fractional/midpoint task card ordering, optimistic concurrency control, Server-Sent Events (SSE) live workspace streams with `Last-Event-ID` replay, threaded `@mention` comments, activity feeds, and Kanban analytics built with Node.js, Express, MongoDB, and Mongoose.

---

## 📌 Focus Concepts & Features

- **Workspaces & Role-Based Isolation (`src/models/workspace.model.js`, `src/middleware/workspaceAccess.js`)**:
  - Multi-member workspaces with monotonic task key counters (`ENG-1`, `ENG-2`) and 4-tier workspace RBAC (`viewer` < `editor` < `maintainer` < `owner`).
- **Kanban Boards, WIP Limits & Optimistic Moves (`src/models/board.model.js`, `src/models/task.model.js`, `src/utils/lexorank.js`)**:
  - Configurable Kanban columns with Work-In-Progress (`wipLimit`) enforcement (`409 Conflict`), midpoint numeric rank calculation (`computeInsertionPosition`), and optimistic `version` checks preventing concurrent overwrite races.
- **Real-Time SSE Event Bus & Replay Buffer (`src/utils/eventBus.js`, `src/controllers/stream.controller.js`)**:
  - Workspace-scoped Server-Sent Events (`GET /api/v1/workspaces/:workspaceId/events`) broadcasting `task.created`, `task.moved`, `task.updated`, `comment.created`, and `board.*` frames with a bounded replay buffer for `Last-Event-ID` reconnection recovery.
- **Threaded `@Mention` Comments & Activity Feeds (`src/models/comment.model.js`, `src/models/activityLog.model.js`)**:
  - Automatic `@username` mention extraction (`extractMentions`), parent-child comment threads, immutable workspace activity logs, and `$facet` Kanban column/priority/completion analytics (`GET /api/v1/feed/analytics`).

---

## 🏗️ Folder Structure

```
projects/11-realtime-task-collaboration/
├── .env.example
├── .gitignore
├── package.json
├── README.md
├── src/
│   ├── config/         # Environment config & MongoDB connection + withTransaction
│   ├── controllers/    # health, auth, workspace, board, task, stream, comment, feed
│   ├── middleware/     # JWT/RBAC, requireWorkspace, Joi validate, 404, errorHandler
│   ├── models/         # User, Workspace, Board, Task, Comment, ActivityLog
│   ├── routes/         # Express route definitions
│   ├── services/       # collab.service.js, feed.service.js
│   ├── utils/          # eventBus (SSE), lexorank, ApiResponse, ApiError, token, queryHelpers
│   ├── validations/    # Joi schemas (auth, collab/workspace/board/task/comment/feed)
│   ├── app.js          # Express application pipeline
│   └── index.js        # Server bootstrap & graceful shutdown
└── test/               # Node.js native test runner suites (13 tests, 5 suites)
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
   npm run dev   # Development mode (Port 5010)
   npm start     # Production mode
   ```

4. **Run Automated Tests**:
   ```bash
   npm test
   ```

---

## 📡 API Endpoints

### System, Auth & Workspaces
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | API Directory & Welcome Payload | Public |
| `GET` | `/api/v1/health` | Service, Database & SSE Stream Telemetry | Public |
| `POST` | `/api/v1/auth/register` | Register user with auto-derived `@username` | Public |
| `POST` | `/api/v1/auth/login` | Login & issue JWT | Public |
| `GET` | `/api/v1/auth/me` | Current user profile | Bearer JWT |
| `POST` | `/api/v1/workspaces` | Create team workspace with `keyPrefix` | Bearer JWT |
| `GET` | `/api/v1/workspaces` | List user's workspaces | Bearer JWT |
| `GET` | `/api/v1/workspaces/:workspaceId` | Get workspace details & role | Workspace Viewer+ |
| `POST` | `/api/v1/workspaces/:workspaceId/members` | Add/update workspace member role | Workspace Maintainer+ |
| `GET` | `/api/v1/workspaces/:workspaceId/events` | Subscribe to live SSE stream (`Last-Event-ID`) | Workspace Viewer+ |
| `GET` | `/api/v1/workspaces/:workspaceId/events/recent` | Fetch recent buffered workspace events | Workspace Viewer+ |

### Kanban Boards, Tasks, Comments & Analytics
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/boards` | Create Kanban board with columns | Workspace Maintainer+ |
| `GET` | `/api/v1/boards` | List workspace boards | Workspace Viewer+ |
| `PATCH` | `/api/v1/boards/:boardId/columns/:columnId` | Update column name or WIP limit | Workspace Maintainer+ |
| `POST` | `/api/v1/tasks` | Create task (`KEY-N`), check WIP & broadcast SSE | Workspace Editor+ |
| `GET` | `/api/v1/tasks` | Filter/search/paginate workspace tasks | Workspace Viewer+ |
| `PATCH` | `/api/v1/tasks/:id` | Update task metadata & increment version | Workspace Editor+ |
| `PATCH` | `/api/v1/tasks/:id/move` | Move/reorder card with WIP & version checks | Workspace Editor+ |
| `POST` | `/api/v1/comments/tasks/:taskId` | Post threaded comment & extract `@mentions` | Workspace Editor+ |
| `GET` | `/api/v1/comments/tasks/:taskId` | List task comment thread | Workspace Viewer+ |
| `GET` | `/api/v1/feed` | Paginated workspace/task activity feed | Workspace Viewer+ |
| `GET` | `/api/v1/feed/analytics` | Kanban `$facet` column/priority/completion metrics | Workspace Viewer+ |

---

## 📅 Development Roadmap (Days 111–120) - `Completed`

- [x] **Day 111**: Project workspace initialization, config, Express app & SSE stream diagnostics
- [x] **Day 112**: `WorkspaceEventBus` (SSE pub/sub + `Last-Event-ID` replay) & `lexorank.js` ordering/mention helpers
- [x] **Day 113**: `User` RBAC, `Workspace` schema & `requireWorkspace` isolation middleware
- [x] **Day 114**: `Board` schema with column WIP limits & `ActivityLog` immutable audit model
- [x] **Day 115**: `Task` schema with auto-incrementing `taskKey` & transactional creation
- [x] **Day 116**: Drag-and-drop `moveTask` with WIP-limit enforcement, optimistic version guard & SSE broadcast
- [x] **Day 117**: `Comment` threaded model with `@mention` extraction & live SSE endpoint (`/events`)
- [x] **Day 118**: Workspace activity feed & `$facet` Kanban completion/priority analytics
- [x] **Day 119**: Comprehensive unit & API integration tests (13 tests across 5 suites)
- [x] **Day 120**: Root monorepo scripts & full documentation sync (`README.md`, `ROADMAP.md`, `CHANGELOG.md`)
