# CommunityLib — Digital Public Library & Book Exchange System

> **VTU 2025 Scheme — Community Project / Societal Project (`1BCP308`, 3 Credits)**  
> **Topic:** Sl. No. 27 — Digital Public Library and Book Exchange System  
> **Alignment:** PO6 | **SDG 4 (Quality Education)**

An offline-ready, non-commercial web application enabling community members and schools to manage **book donations, borrowing, returns, and book-for-book exchanges**.

## Tech Stack
* **Backend:** Node.js, Express 5
* **Database:** SQLite (`better-sqlite3`) with foreign keys, `CHECK` constraints, and auto-seeding
* **Security & Auth:** `bcryptjs` (salt rounds = 10), `jsonwebtoken` (8h JWT), `helmet`, `express-rate-limit`, `cors`, parameterized SQL queries, and RBAC (`member` / `librarian`)
* **Frontend:** Responsive HTML5, Tailwind CSS, offline-safe custom CSS (`public/css/styles.css`), and Vanilla JS ES modules

## Quick Start (Local)

```bash
npm install
npm start
```

Open **http://localhost:3000** in your browser.

To reset and re-seed the demo database anytime:

```bash
rm -f library.db && npm run seed
```

## Pre-Seeded Demo Accounts

| Role | Email | Password |
| :--- | :--- | :--- |
| **Librarian** | `librarian@communitylib.local` | `Lib@2026` |
| **Member 1 (Arjun)** | `arjun@communitylib.local` | `Member@2026` |
| **Member 2 (Priya)** | `priya@communitylib.local` | `Member@2026` |

## Project Structure

```text
├── db/
│   ├── schema.sql          # Relational schema (users, books, transactions, audit_logs)
│   ├── database.js         # SQLite connection & auto-migration
│   └── seed.js             # Idempotent demo seed data
├── middleware/
│   └── auth.js             # JWT verification & RBAC middleware
├── public/
│   ├── index.html          # Catalog, search, filters & request modal
│   ├── add-book.html       # Donate / list a book
│   ├── my-books.html       # Incoming/outgoing requests, returns & listed books
│   ├── admin.html          # Librarian dashboard, audit trail & CSV export
│   ├── login.html          # Sign in / register with demo credential helper
│   ├── css/styles.css      # Offline-safe styling
│   └── js/                 # API client & page scripts
├── server.js               # Express entry point & REST API
├── .env                    # Local environment config (not committed)
└── package.json
```

## State Machine (Server-Side Enforced)

```text
AVAILABLE ──(request)──► REQUESTED ──(approve borrow)──► ACTIVE_LOAN ──(return)──► AVAILABLE
                                   ├──(approve exchange)──► EXCHANGED
                                   ├──(approve donation)──► CLAIMED
                                   └──(reject)──► AVAILABLE
```
