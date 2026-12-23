# CommunityLib — Digital Public Library & Book Exchange System

> **VTU 2025 Scheme — Community Project / Societal Project (`1BCP308`, 3 Credits)**  
> **Topic:** Sl. No. 27 — Digital Public Library and Book Exchange System  
> **Alignment:** PO6 | **SDG 4 (Quality Education)**

A full-stack, non-commercial web application enabling schools and neighborhoods to manage **book donations, borrowing, returns, and book-for-book exchanges** — working both **offline locally (SQLite)** for classroom demos and **online in production (PostgreSQL + Render)** with persistent storage.

---

## Live Deployment

* **Live App:** https://community-lib-1bcp308.onrender.com
* **Health Check:** https://community-lib-1bcp308.onrender.com/api/health (reports `postgresql` database status)
* **GitHub Repository:** https://github.com/rishi-jayaram/community-lib-1bcp308
* **Database:** Neon PostgreSQL (`community-lib-1bcp308`, `community_lib` database, `aws-us-east-1`) — demo users, books, transactions, and audit logs persist across restarts and redeploys.

---

## Tech Stack

* **Backend:** Node.js, Express 5 (`server.js`)
* **Dual Database Support (`db/database.js`):**
  * **Local Demo Mode:** SQLite (`better-sqlite3`, `library.db`) — zero external setup
  * **Cloud Production Mode:** PostgreSQL (`pg` + Neon / Render) — enabled automatically when `DATABASE_URL` is set
* **Authentication & Security (`middleware/auth.js`):** `bcryptjs` (salt rounds = 10), `jsonwebtoken` (8h JWT), `helmet`, `express-rate-limit` on `/api/auth/*`, `cors`, parameterized SQL queries, RBAC (`member` / `librarian`), and authenticated profile/password management.
* **UI Theme & Motion (`public/css/styles.css`, `public/js/effects.js`, `public/assets/hero-books.svg`):** Editorial monochrome visual system with Inter, oversized uppercase typography, thin rules, pill controls, device-aware light/dark themes, and responsive desktop/mobile layouts. Native CSS/JS motion includes staggered scroll reveals, a looping catalog ticker, subtle hover treatments, toast notifications, and skeleton loaders. No UI plugin or React build step; honors `prefers-reduced-motion`.
* **Frontend (`public/`):** Responsive HTML5, Tailwind CSS, custom CSS (`public/css/styles.css`), and Vanilla JS ES modules

---

## Quick Start (Local Demo)

```bash
npm install
npm start
```

Open **http://localhost:3000** in your browser.

The app uses the local `library.db` SQLite file when `DATABASE_URL` is not set. Never place production secrets in source control.

To reset and re-seed the local SQLite database, stop the server first, then run:

```bash
# macOS / Linux
rm -f library.db library.db-shm library.db-wal
npm run seed
```

---

## Verification

Run the automated API integration test against an isolated temporary SQLite database:

```bash
npm test
```

The test starts a local server and checks health, registration validation and role assignment, authentication/RBAC, book creation, concurrent borrow-request conflicts, owner-only decisions, invalid premature returns, the full approve/return lifecycle, librarian audit, and CSV export. It does not write to the demo `library.db` or the live production database. For additional checks, use `npm start` and open the catalog at `http://localhost:3000`; verify the member and librarian workflows in a browser.

---

## Project Report

The report files and captured website evidence are in `docs/`:

* `docs/CommunityLib_Project_Report.pdf` — paginated report (starts with an index page; no cover page).
* `docs/CommunityLib_Project_Report.docx` — editable Word conversion of the final PDF.
* `docs/CommunityLib_Project_Report.html` — editable HTML source.
* `docs/report-assets/` — catalog desktop/mobile and librarian dashboard screenshots.

The report includes the six-phase academic work plan at the start of **Implementation**, system requirements for users and operators, results, and future work. Proposed activities and unimplemented features are identified separately from verified app capabilities. The librarian dashboard also groups audit events into Accounts, Book listings, Circulation, Operations, and Other filters.

The report index points to: Introduction (page 3), System Requirements (page 7), Implementation (page 11), Results (page 23), and Conclusion & Future Work (page 29).

---

## Cloud Deployment (Render + Neon PostgreSQL)

1. **Create a Free PostgreSQL Database on [Neon](https://neon.tech/):**
   * Sign in with GitHub → **Create Project** → copy the `DATABASE_URL` connection string.
2. **Deploy on [Render](https://render.com/):**
   * Sign in with GitHub → **New + → Blueprint** (uses `render.yaml`) or **New + → Web Service** connected to this repository.
   * Set Environment Variables:
     * `DATABASE_URL` = your Neon connection string
     * `JWT_SECRET` = auto-generated or a long random string
   * Render runs `npm install` and `node server.js`, auto-creates all tables (`db/schema.pg.sql`), seeds demo accounts idempotently, and monitors `/api/health`.
   * Current live service: `community-lib-1bcp308` (Free plan, `virginia` region, branch `main`, auto-deploy on commit); use the **pooled** Neon connection string for `DATABASE_URL` and let Render generate `JWT_SECRET`.

---

## Pre-Seeded Demo Accounts

| Role | Email | Password |
| :--- | :--- | :--- |
| **Librarian** | `librarian@communitylib.local` | `Lib@2026` |
| **Member 1 (Arjun)** | `arjun@communitylib.local` | `Member@2026` |
| **Member 2 (Priya)** | `priya@communitylib.local` | `Member@2026` |

---

## REST API Overview

| Group | Endpoints |
| :--- | :--- |
| **Health** | `GET /api/health` |
| **Auth** | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` |
| **Books** | `GET /api/books`, `GET /api/books/:id`, `POST /api/books`, `DELETE /api/books/:id` |
| **Transactions** | `POST /api/transactions`, `GET /api/transactions/my`, `PATCH /api/transactions/:id/decision`, `PATCH /api/transactions/:id/return` |
| **Librarian Admin** | `GET /api/admin/overview`, `GET /api/admin/audit-logs`, `GET /api/admin/export-csv` |

---

## State Machine (Server-Side Enforced)

```text
AVAILABLE ──(request)──► REQUESTED ──(approve borrow)──► ACTIVE_LOAN ──(return)──► AVAILABLE
                                   ├──(approve exchange)──► EXCHANGED
                                   ├──(approve donation)──► CLAIMED
                                   └──(reject)──► AVAILABLE
```

---

## Repository Branch Structure

| Branch | Purpose |
| :--- | :--- |
| `main` | Stable, production- and demo-ready release |
| `develop` | Active integration branch |
| `backend/api` | Express API, database adapters, and auth middleware |
| `frontend/ui` | HTML/CSS/JS UI screens and client logic |
| `deploy/production` | Render + Neon PostgreSQL deployment configuration |

---

## Project Structure

```text
├── db/
│   ├── schema.sql          # SQLite schema
│   ├── schema.pg.sql       # PostgreSQL schema (Neon / Render)
│   ├── database.js         # Unified async DB adapter (SQLite / PostgreSQL)
│   └── seed.js             # Idempotent demo seed data
├── middleware/
│   └── auth.js             # JWT verification & RBAC middleware
├── public/
│   ├── index.html          # Catalog, search, filters & request modal
│   ├── add-book.html       # Donate / list a book
│   ├── my-books.html       # Incoming/outgoing requests, returns & listed books
│   ├── admin.html          # Librarian dashboard, audit trail & CSV export
│   ├── login.html          # Sign in / register (no demo credentials shown)
│   ├── css/styles.css      # Offline-safe styling
│   ├── js/                 # API client, page scripts & motion effects.js
│   └── assets/             # Friendly 3D-style hero illustration (SVG)
├── render.yaml             # Render Web Service Blueprint
├── .env.example            # Environment variable template
├── server.js               # Express entry point & REST API
└── package.json
```
