# 01_ARCHITECTURE_AND_STACK — System Design

## 1. Zero-Friction Stack (Offline-Demo Ready)

To guarantee reliability during college CIE/SEE reviews with zero cloud/network dependencies:

* **Backend Runtime:** Node.js + Express.js
* **Database:** SQLite via `better-sqlite3` (single local file: `library.db` — zero external DB server needed)
* **Frontend:** Clean HTML5 + Tailwind CSS (via CDN or local build) + Vanilla JS **OR** React (Vite) — *keep it in a single cohesive repo so `server.js` serves the frontend statically.*
* **Authentication & Security:** `bcryptjs` (password hashing), `jsonwebtoken` (JWT sessions), `helmet` (security headers), `express-rate-limit`, `cors`, strict server-side validation.

## 2. Recommended Folder Structure

```text
book-exchange-1bcp308/
├── docs/
│   ├── 00_MASTER_PROMPT.md
│   ├── 01_ARCHITECTURE_AND_STACK.md
│   ├── 02_DATABASE_AND_SEED.md
│   ├── 03_BACKEND_API_AND_SECURITY.md
│   ├── 04_FRONTEND_UI_UX.md
│   └── 05_COMMANDS_AND_VERIFICATION.md
├── public/                 # Static frontend (or built React dist/)
│   ├── index.html          # Catalog, Search, Filters
│   ├── add-book.html       # Donate / List Book for Borrow or Exchange
│   ├── my-books.html       # Incoming/Outgoing Requests & Returns
│   ├── admin.html          # Librarian Dashboard & CSV Export
│   ├── login.html          # Sign In / Register
│   └── js/api.js           # Shared fetch wrapper attaching JWT token
├── db/
│   ├── schema.sql          # Relational schema with foreign keys & CHECK constraints
│   ├── database.js         # SQLite connection & auto-migration
│   └── seed.js             # Idempotent seed data for live demo
├── middleware/
│   └── auth.js             # JWT verification & RBAC (`requireAuth`, `requireRole`)
├── .env                    # Auto-generated local secret (JWT_SECRET, PORT)
├── server.js               # Express entry point + API routes + static serving
└── package.json
```

## 3. Core Architecture Rules

1. **Single Source of Truth:** All book availability statuses live in SQLite. Never trust status updates sent from the frontend.
2. **State Machine Enforcement:**

   ```
   AVAILABLE ──(request)──► REQUESTED ──(approve borrow)──► ACTIVE_LOAN ──(return)──► AVAILABLE
                                      ├──(approve exchange)──► EXCHANGED
                                      ├──(approve donation)──► CLAIMED
                                      └──(reject)──► AVAILABLE
   ```
3. **Graceful Offline Support:** Avoid mandatory external APIs (no required Google Books key, no cloud image buckets). Use clean CSS-styled book cover cards or optional local uploads with MIME/size validation.