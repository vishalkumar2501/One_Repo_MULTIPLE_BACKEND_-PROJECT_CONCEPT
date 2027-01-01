# Project 12: Distributed File Vault & Presigned Sharing API

A service-layered RESTful backend for chunked multipart file uploads, Content-Addressable Storage (CAS) with SHA-256 deduplication and integrity verification, HMAC-SHA256 expiring presigned download URLs with optional password & download-cap enforcement, fine-grained file ACLs, immutable access audit logs, and storage deduplication analytics built with Node.js, Express, MongoDB, and Mongoose.

---

## 📌 Focus Concepts & Features

- **Chunked Multipart Upload Sessions (`src/models/uploadSession.model.js`, `src/services/vault.service.js`)**:
  - Initiates quota-checked upload sessions (`POST /api/v1/vault/uploads/init`), stages individual base64 chunks with optional per-part SHA-256 checksums (`PUT /uploads/:sessionId/parts/:partNumber`), and assembles ordered parts into CAS storage (`POST /uploads/:sessionId/complete`).
- **Content-Addressable Storage & Deduplication (`src/utils/storageEngine.js`)**:
  - Computes SHA-256 digests (`contentHash`), deduplicates identical blobs via reference counting, and verifies payload integrity on every read (`X-Content-Sha256`).
- **Fine-Grained File ACLs & Visibility (`src/models/fileObject.model.js`)**:
  - Supports `private`, `shared`, and `public` visibility alongside per-user ACL grants (`read`, `write`, `admin`) and soft-deletion with CAS reference release.
- **HMAC-SHA256 Expiring Presigned URLs (`src/utils/presignUrl.js`, `src/models/shareLink.model.js`)**:
  - Generates constant-time verified `base64url.hmac` tokens (`POST /api/v1/shares/files/:fileId`) with TTL expiration, `maxDownloads` caps (`410 Gone`), optional bcrypt share passwords (`X-Share-Password`), and instant link revocation.
- **Access Audit Logs & Storage Analytics (`src/models/accessAudit.model.js`, `src/services/share.service.js`)**:
  - Records upload, download, ACL, and share lifecycle events and exposes `$facet` logical vs. CAS deduplicated storage analytics (`GET /api/v1/shares/analytics/storage`).

---

## 🏗️ Folder Structure

```
projects/12-distributed-file-vault/
├── .env.example
├── .gitignore
├── package.json
├── README.md
├── src/
│   ├── config/         # Environment config & MongoDB connection + withTransaction
│   ├── controllers/    # health, auth, vault, share
│   ├── middleware/     # JWT/RBAC, Joi validate, 404, errorHandler
│   ├── models/         # User, UploadSession, FileObject, ShareLink, AccessAudit
│   ├── routes/         # Express route definitions
│   ├── services/       # vault.service.js, share.service.js
│   ├── utils/          # storageEngine (CAS), presignUrl (HMAC), ApiResponse, ApiError, token, queryHelpers
│   ├── validations/    # Joi schemas (auth, vault/upload/acl/share)
│   ├── app.js          # Express application pipeline
│   └── index.js        # Server bootstrap & graceful shutdown
└── test/               # Node.js native test runner suites (11 tests, 5 suites)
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
   npm run dev   # Development mode (Port 5011)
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
| `GET` | `/api/v1/health` | Service, Database & CAS Storage Telemetry | Public |
| `POST` | `/api/v1/auth/register` | Register vault user with storage quota | Public |
| `POST` | `/api/v1/auth/login` | Login & issue JWT | Public |
| `GET` | `/api/v1/auth/me` | Current user profile | Bearer JWT |

### Chunked Uploads, Vault Files & ACLs
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/vault/uploads/init` | Initiate quota-checked multipart upload session | Contributor+ |
| `PUT` | `/api/v1/vault/uploads/:sessionId/parts/:partNumber` | Stage chunk & verify optional part SHA-256 | Contributor+ |
| `POST` | `/api/v1/vault/uploads/:sessionId/complete` | Assemble chunks, verify SHA-256 & store in CAS | Contributor+ |
| `DELETE` | `/api/v1/vault/uploads/:sessionId` | Abort incomplete upload session | Contributor+ |
| `GET` | `/api/v1/vault/files` | List/filter accessible files with pagination | Bearer JWT |
| `GET` | `/api/v1/vault/files/:id` | Get file metadata & hash | File Read ACL |
| `GET` | `/api/v1/vault/files/:id/download` | Download file bytes with `X-Content-Sha256` | File Read ACL |
| `PATCH` | `/api/v1/vault/files/:id/acl` | Update visibility & grant/revoke user ACLs | File Admin ACL |
| `DELETE` | `/api/v1/vault/files/:id` | Soft-delete file & release CAS blob ref | File Admin ACL |

### Presigned Share Links, Audits & Analytics
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/shares/files/:fileId` | Generate expiring HMAC presigned download URL | File Read ACL |
| `GET` | `/api/v1/shares/files/:fileId` | List share links for file | File Read ACL |
| `DELETE` | `/api/v1/shares/:shareId` | Revoke presigned share link | File Admin ACL |
| `GET` | `/api/v1/shares/download/:token` | Download file via signed expiring token | HMAC Presigned Token |
| `GET` | `/api/v1/shares/files/:fileId/audit` | Retrieve immutable file access audit log | File Read ACL |
| `GET` | `/api/v1/shares/analytics/storage` | `$facet` file + CAS deduplication savings telemetry | Bearer JWT |

---

## 📅 Development Roadmap (Days 121–130) - `Completed`

- [x] **Day 121**: Project workspace initialization, config, Express app & CAS storage diagnostics
- [x] **Day 122**: `ContentAddressableVault` (chunk staging, SHA-256 verification & dedup ref-counting) & `presignUrl.js` HMAC tokens
- [x] **Day 123**: `User` RBAC with storage quotas & JWT auth middleware
- [x] **Day 124**: `UploadSession` & `FileObject` models with fine-grained ACL hierarchy (`read`, `write`, `admin`)
- [x] **Day 125**: Chunked multipart upload pipeline (`init` -> `parts` -> `complete` / `abort`)
- [x] **Day 126**: Vault file listing, ACL grant/revoke, authenticated download & soft-delete CAS release
- [x] **Day 127**: `ShareLink` expiring presigned download generator, password protection & download caps (`410 Gone`)
- [x] **Day 128**: `AccessAudit` immutable log & `$facet` storage/deduplication analytics (`GET /api/v1/shares/analytics/storage`)
- [x] **Day 129**: Comprehensive unit & API integration tests (11 tests across 5 suites)
- [x] **Day 130**: Root monorepo scripts & full documentation sync (`README.md`, `ROADMAP.md`, `CHANGELOG.md`)
