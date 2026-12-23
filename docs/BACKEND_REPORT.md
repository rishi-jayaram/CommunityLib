# CommunityLib — Backend Report

> **VTU 2025 Scheme — Community Project / Societal Project (`1BCP308`, 3 Credits)**  
> **Topic:** Sl. No. 27 — Digital Public Library and Book Exchange System  
> **Alignment:** PO6 | **SDG 4 (Quality Education)**

---

## 1. Backend Objective

The backend provides a secure, persistent REST API for a neighborhood/school book-sharing system. It manages:

- User registration, login, and role-based access (`member`, `librarian`)
- Book catalog listings for **donation**, **borrowing**, and **book-for-book exchange**
- Request → decision → return / completion workflows with server-enforced state rules
- Audit logging of all significant actions and CSV export for the librarian
- Dual-database support: local **SQLite** for offline demos, cloud **PostgreSQL** for production

**Live backend:** `https://community-lib-1bcp308.onrender.com`  
**Health endpoint:** `GET /api/health` → `{ "status": "ok", "database": "postgresql", "timestamp": "..." }`

---

## 2. Technology Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| Runtime | Node.js (CommonJS) | Server runtime |
| Web framework | Express 5 | REST routing, static file serving, JSON parsing (100 KB limit) |
| Local DB | `better-sqlite3` (`library.db`, WAL mode) | Zero-setup offline/demo persistence |
| Cloud DB | `pg` + Neon PostgreSQL 18 | Persistent production storage with SSL |
| Password hashing | `bcryptjs` (10 salt rounds) | One-way password storage |
| Auth tokens | `jsonwebtoken` (HS256, 8 h expiry) | Stateless bearer authentication |
| Security | `helmet`, `cors`, `express-rate-limit` | HTTP headers, CSP, CORS, login/register throttling |
| Configuration | `dotenv`, `.env.example` | Environment-driven DB and secret configuration |
| Hosting | Render Web Service (Free) + Neon Postgres | Automated build/deploy, `/api/health` monitoring |

---

## 3. Backend Module Structure

| File | Responsibility |
| :--- | :--- |
| `server.js` | Express app, all 15 REST endpoints, input validation, state transitions, audit logging, CSV export, static frontend serving, global error handling, startup seeding |
| `db/database.js` | Unified async DB adapter (`get`, `all`, `run`, `transaction`, `initDb`, `close`) selecting SQLite or PostgreSQL based on `DATABASE_URL`; translates `?` placeholders to `$1..$n` for PostgreSQL and appends `RETURNING id` on inserts |
| `db/schema.sql` | SQLite DDL with `CHECK` constraints, `UNIQUE` email, and `FOREIGN KEY` cascade rules |
| `db/schema.pg.sql` | Equivalent PostgreSQL DDL (`SERIAL`, `TIMESTAMPTZ`, foreign keys) |
| `db/seed.js` | Idempotent demo data seeding (3 users, 12 books, 3 transactions, 13 audit logs) — runs only when `users` table is empty |
| `middleware/auth.js` | `signToken()`, `requireAuth` (Bearer JWT verification + live user lookup), `requireRole()` RBAC guard |
| `render.yaml` | Render Blueprint: `npm install`, `node server.js`, `NODE_ENV=production`, generated `JWT_SECRET`, `DATABASE_URL` from Neon |
| `.env.example` | Template for `PORT`, `JWT_SECRET`, optional `DATABASE_URL` |

---

## 4. Database Design

### 4.1 Entity Relationship Overview

```text
users (1) ──────< (N) books              [owner_id → users.id, ON DELETE CASCADE]
users (1) ──────< (N) transactions       [requester_id → users.id, ON DELETE CASCADE]
books (1) ──────< (N) transactions       [book_id → books.id, ON DELETE CASCADE]
books (1) ──────< (N) transactions       [offered_book_id → books.id, ON DELETE SET NULL]
users (1) ──────< (N) audit_logs         [actor_id, nullable]
```

### 4.2 Table Specifications

| Table | Columns | Constraints / Notes |
| :--- | :--- | :--- |
| `users` | `id`, `name`, `email`, `password_hash`, `role`, `neighborhood`, `created_at` | `email UNIQUE`; `role IN ('member','librarian')` default `'member'`; password stored as bcrypt hash only |
| `books` | `id`, `title`, `author`, `isbn`, `category`, `condition`, `listing_type`, `status`, `owner_id`, `description`, `created_at` | `condition IN ('New','Good','Fair','Worn')`; `listing_type IN ('donate','borrow','exchange')`; `status IN ('AVAILABLE','REQUESTED','ACTIVE_LOAN','EXCHANGED','CLAIMED')` default `'AVAILABLE'` |
| `transactions` | `id`, `book_id`, `requester_id`, `type`, `offered_book_id`, `status`, `due_date`, `returned_at`, `notes`, `created_at` | `type IN ('borrow','exchange','donation_claim')`; `status IN ('PENDING','APPROVED','REJECTED','RETURNED')` default `'PENDING'`; `offered_book_id` used for exchanges |
| `audit_logs` | `id`, `actor_id`, `action`, `target_type`, `target_id`, `details`, `created_at` | Append-only activity trail joined with `users` for actor name/role |

### 4.3 Dual-Database Adapter

`db/database.js` exposes one identical async interface for both engines. Setting `DATABASE_URL` switches from SQLite to PostgreSQL automatically — no route code changes are needed.

- **PostgreSQL mode:** `pg.Pool`, SSL enabled for non-local hosts, `BEGIN/COMMIT/ROLLBACK` via a dedicated client for atomic operations.
- **SQLite mode:** `better-sqlite3` with `foreign_keys = ON` and `journal_mode = WAL`; serialized `BEGIN IMMEDIATE` transactions via a promise queue to prevent concurrent write conflicts.
- **Parameter translation:** `toPgParamsSql()` rewrites `?` placeholders to `$1, $2, ...` while respecting single-quoted SQL literals, keeping all queries parameterized against SQL injection.

---

## 5. Authentication & Authorization

1. **Registration (`POST /api/auth/register`):** validates name (≥ 2 chars), email format, password (≥ 6 chars); rejects duplicate emails with `409`; hashes password with bcrypt (10 rounds); always assigns role `'member'` (prevents privilege escalation).
2. **Login (`POST /api/auth/login`):** verifies email + bcrypt hash; returns a signed JWT containing `{ sub: user.id, role: user.role }` with `expiresIn: '8h'`. Both auth endpoints are rate-limited to 60 requests / 15 minutes.
3. **`requireAuth`:** enforces `Authorization: Bearer <token>`, verifies the signature/expiry, then fetches the user row from the database so deleted accounts are rejected immediately.
4. **`requireRole('librarian')`:** protects admin-only endpoints; returns `403` for members.
5. **Resource ownership checks:** only a book's owner or a librarian may delete a listing, decide a request, or mark a return.
6. **Secret management:** production `JWT_SECRET` is generated and stored by Render; a random per-process fallback is used for local development if unset. User responses never include `password_hash` (`sanitizeUser()`).

---

## 6. REST API Specification

| # | Method & Path | Auth | Description | Key Status Codes |
| :-- | :--- | :--- | :--- | :--- |
| 1 | `GET /api/health` | Public | Database connectivity & engine check | `200` |
| 2 | `POST /api/auth/register` | Public | Create member account, return JWT | `201`, `400`, `409` |
| 3 | `POST /api/auth/login` | Public | Authenticate, return JWT | `200`, `400`, `401` |
| 4 | `GET /api/auth/me` | Bearer | Current sanitized user profile | `200`, `401` |
| 5 | `GET /api/books` | Public | Catalog with `q`, `type`, `category`, `status`, `mine=true&owner_id=` filters; case-insensitive search across title/author/ISBN/category; joins owner name & neighborhood | `200`, `400` |
| 6 | `GET /api/books/:id` | Public | Single book with owner details | `200`, `400`, `404` |
| 7 | `POST /api/books` | Bearer | List a book (`AVAILABLE`), write `BOOK_CREATED` audit | `201`, `400`, `401` |
| 8 | `DELETE /api/books/:id` | Owner / Librarian | Delete only if `AVAILABLE`, write `BOOK_DELETED` audit | `200`, `400`, `403`, `404`, `409` |
| 9 | `POST /api/transactions` | Bearer | Create `PENDING` request (`borrow`, `exchange`, `donation_claim`), set book `REQUESTED`, validate offered book for exchanges | `201`, `400`, `403`, `409` |
| 10 | `GET /api/transactions/my` | Bearer | Incoming requests (as owner) and outgoing requests (as requester) with book, owner, requester, and offered-book details | `200`, `401` |
| 11 | `PATCH /api/transactions/:id/decision` | Owner / Librarian | `APPROVE` or `REJECT` a `PENDING` request; sets `due_date` (1–90 days, default 14) for borrows; updates both books for exchanges | `200`, `400`, `403`, `409`, `404` |
| 12 | `PATCH /api/transactions/:id/return` | Owner / Librarian | Mark an `APPROVED` borrow `RETURNED`, stamp `returned_at`, restore book to `AVAILABLE` with updated condition | `200`, `400`, `403`, `409`, `404` |
| 13 | `GET /api/admin/overview` | Librarian | 9 aggregate metrics: totals, available, active/overdue loans, exchanges, donations, returns, pending, users | `200`, `401`, `403` |
| 14 | `GET /api/admin/audit-logs` | Librarian | Latest 100 audit entries with actor name/role | `200`, `401`, `403` |
| 15 | `GET /api/admin/export-csv` | Librarian | Downloadable `transactions.csv` with formula-injection escaping and `CSV_EXPORTED` audit entry | `200`, `401`, `403` |

---

## 7. Business Logic & State Machine

### 7.1 Book Status Transitions (enforced server-side)

```text
AVAILABLE ──(request)──────────────► REQUESTED
                                      ├──(reject)──────────────► AVAILABLE
                                      ├──(approve borrow)──────► ACTIVE_LOAN ──(return)──► AVAILABLE
                                      ├──(approve exchange)────► EXCHANGED
                                      └──(approve donation)────► CLAIMED
```

### 7.2 Transaction Rules

- **No self-borrow:** a user cannot request a book they own (`409`).
- **Single active claim:** only `AVAILABLE` books can be requested; concurrent/duplicate requests are blocked (`409`) because the request and status update run inside one database transaction.
- **Listing-type match:** `donate` → `donation_claim`, `exchange` → `exchange`, `borrow` → `borrow`; mismatched request types are rejected (`400`).
- **Exchange validation:** the requester must supply one of their own `AVAILABLE` books (not the same book); on approval both books become `EXCHANGED`.
- **Loan due date:** computed at approval (`due_days`, default 14, range 1–90); overdue loans are counted in the librarian overview by comparing `due_date < NOW()`.
- **Return:** writes `RETURNED` + `returned_at` and optional condition/notes, then makes the book `AVAILABLE` again (all in one atomic transaction).
- **Deletion guard:** books that are `REQUESTED`, `ACTIVE_LOAN`, `EXCHANGED`, or `CLAIMED` cannot be deleted (`409`).

### 7.3 Audit Trail

`writeAudit()` records `USER_REGISTERED`, `USER_LOGIN`, `BOOK_CREATED`, `BOOK_DELETED`, `REQUEST_CREATED`, `REQUEST_APPROVED`, `REQUEST_REJECTED`, `EXCHANGE_APPROVED`, `DONATION_CLAIMED`, `BOOK_RETURNED`, and `CSV_EXPORTED` — using the same transaction executor where applicable so audit entries commit atomically with the state change.

---

## 8. Security Controls Summary

| Control | Implementation |
| :--- | :--- |
| SQL injection prevention | 100% parameterized queries (`?` → `$n` adapter) |
| Password storage | bcrypt, 10 rounds; hashes never returned to clients |
| Session security | HS256 JWT, 8-hour expiry, secret from environment; `requireAuth` re-checks user existence |
| Privilege separation | Registration forces `member`; admin endpoints require `librarian` role; owner checks on all mutations |
| Brute-force protection | Rate limiter on `/api/auth/*` (60 requests / 15 min) |
| HTTP hardening | `helmet` with tailored Content-Security-Policy |
| Input validation | Type/range/enum checks on all payloads; JSON body capped at 100 KB; `400` on malformed JSON |
| CSV injection defense | `escapeCsvCell()` prefixes formula-leading characters with `'` |
| Proxy awareness | `app.set('trust proxy', 1)` for correct rate limiting behind Render |

---

## 9. Deployment & Persistence

- **Render Web Service** `community-lib-1bcp308` (Free, Virginia) builds with `npm install`, starts with `node server.js`, monitors `/api/health`, and auto-deploys on commits to `main`.
- **Neon PostgreSQL** (`community_lib`, `aws-us-east-1`) is connected through the pooled `DATABASE_URL`; `JWT_SECRET` is generated by Render. `render.yaml` keeps `DATABASE_URL` as `sync: false` so credentials are never committed.
- On first boot `initDb()` applies `db/schema.pg.sql` (`CREATE TABLE IF NOT EXISTS`) and `db/seed.js` seeds demo data only if `users` is empty — subsequent deploys preserve all user-created data.
- **Demo credentials:** `librarian@communitylib.local` / `Lib@2026`; `arjun@communitylib.local` and `priya@communitylib.local` / `Member@2026`.

---

## 10. Verification Results

End-to-end API verification passed **7/7 checks** on both local SQLite and the live Render + Neon PostgreSQL deployment:

1. `GET /api/health` returns `ok` with the expected database engine and case-insensitive catalog search works
2. `401` on unauthenticated `POST /api/books`
3. `403` when a member accesses `GET /api/admin/overview`
4. `409` on double-borrow (non-`AVAILABLE` book)
5. `409` on self-borrow request
6. Complete lifecycle: **List → Borrow Request → Approve → Return → Delete**
7. Librarian CSV export, dashboard overview, audit logs, and all static pages served

---

## 11. Limitations & Scope for Future Work

- JWTs are stateless; there is no token revocation/refresh-token rotation or password-reset flow.
- Exchanges and donation claims are recorded as completed on approval (no separate handover confirmation step).
- Rate limiting is in-memory per instance (single-instance deployment assumed).
- The backend does not yet support book-listing edits, image uploads, email notifications, or fine calculation for overdue loans.
