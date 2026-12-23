# 03_BACKEND_API_AND_SECURITY — Express API, Auth & Hardening

> **Instruction for AntiGravity:** Build `middleware/auth.js` and `server.js` implementing every endpoint and security control below. Use SQLite transactions (`db.transaction(...)`) whenever updating both `books` and `transactions` tables.

## 1. Security & Hygiene Controls (Viva Talking Points)

* **Password Hashing:** `bcryptjs` with salt rounds = 10.
* **JWT Auth:** Signed with `process.env.JWT_SECRET` (auto-generate a fallback only in local dev `.env`, never hardcode production secrets). Token expiry: `8h`.
* **RBAC Middleware:**
  * `requireAuth`: Verifies Bearer token from `Authorization` header.
  * `requireRole('librarian')`: Blocks regular members from `/api/admin/*` routes (`403 Forbidden`).
* **Input & Header Hardening:** `helmet()`, `express-rate-limit` on `/api/auth/*`, parameterized SQL queries everywhere (zero string concatenation), strict body validation.
* **Privacy:** Never return `password_hash` or expose other members' private emails in public catalog endpoints.
* **Audit Logging:** Every book creation, request, approval, rejection, and return writes a row to `audit_logs`.

## 2. REST API Endpoints

### Auth

* `POST /api/auth/register` — Create a new `member` account.
* `POST /api/auth/login` — Authenticate and return `{ token, user }`.
* `GET /api/auth/me` *(Auth)* — Return current logged-in user profile.

### Books (Catalog)

* `GET /api/books` — Public list with query filters: `?q=`, `?type=donate|borrow|exchange`, `?category=`, `?status=`.
* `GET /api/books/:id` — Single book details (with owner name & neighborhood only).
* `POST /api/books` *(Auth)* — Add/donate a new book (`owner_id` set from JWT, never request body).
* `DELETE /api/books/:id` *(Auth: owner or librarian)* — Delete only if status is `AVAILABLE`.

### Circulation & Exchange (Transactions)

* `POST /api/transactions` *(Auth)* — Create a `borrow`, `exchange`, or `donation_claim` request:
  * **Guard:** Reject with `409 Conflict` if book status ≠ `AVAILABLE` or if `requester_id === owner_id`.
  * **Atomic Update:** Insert `PENDING` transaction AND set book status to `REQUESTED`.
* `GET /api/transactions/my` *(Auth)* — Returns incoming requests (for books I own) and outgoing requests (books I requested).
* `PATCH /api/transactions/:id/decision` *(Auth: book owner or librarian)* — Body `{ decision: "APPROVE" | "REJECT", due_days?: 14 }`:
  * If `REJECT` → transaction `REJECTED`, book back to `AVAILABLE`.
  * If `APPROVE` + `borrow` → transaction `APPROVED`, set `due_date`, book `ACTIVE_LOAN`.
  * If `APPROVE` + `exchange` → transaction `APPROVED`, book `EXCHANGED`.
  * If `APPROVE` + `donation_claim` → transaction `APPROVED`, book `CLAIMED`.
* `PATCH /api/transactions/:id/return` *(Auth: book owner or librarian)* — Mark loan `RETURNED`, stamp `returned_at`, reset book status to `AVAILABLE`.

### Librarian / Admin

* `GET /api/admin/overview` *(Librarian)* — KPI counts (total books, active loans, overdue loans, completed exchanges, total users).
* `GET /api/admin/audit-logs` *(Librarian)* — Recent activity feed.
* `GET /api/admin/export-csv` *(Librarian)* — Download all transactions as a clean `.csv` file (great for SEE sustainability/governance demos).