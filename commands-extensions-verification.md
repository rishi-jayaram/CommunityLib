# 05_COMMANDS_AND_VERIFICATION — Terminal Commands, Extensions & Tests

## 1. Recommended VS Code / AntiGravity Extensions

Install these inside the IDE for smoother frontend, backend, and SQLite work:

* **SQLite Viewer** (`qwtel.sqlite-viewer`) — Inspect `library.db` tables visually while testing.
* **REST Client** (`humao.rest-client`) or **Thunder Client** (`rangav.vscode-thunder-client`) — Test API endpoints without leaving the IDE.
* **Tailwind CSS IntelliSense** (`bradlc.vscode-tailwindcss`) — Autocomplete for UI styling.
* **ESLint** (`dbaeumer.vscode-eslint`) — Catch JS bugs early.

## 2. Bootstrap Terminal Commands

Run these in AntiGravity's integrated terminal to initialize the project:

```bash
mkdir -p docs db middleware public/js
npm init -y
npm install express better-sqlite3 cors bcryptjs jsonwebtoken helmet express-rate-limit dotenv
npm install -D nodemon
```

## 3. Useful Runtime & Database Commands

```bash
# Start server in development (auto-reloads on edit)
npx nodemon server.js

# Reset & re-seed the SQLite database anytime
rm -f library.db && node db/seed.js

# Quick security/dependency check
npm audit
```

## 4. What AntiGravity Must Prompt the User For (Only If Needed)

* Before running `npm install` (if terminal approval is required).
* If the default port (`3000`) is already in use, ask which port to bind.
* Do **NOT** ask the user to sign up for any paid cloud service, Firebase, or external database.

## 5. Verification Checklist (Edge Cases for CIE/SEE Viva)

AntiGravity should verify and report pass/fail on each:

* \[ \] **Auth guard:** Unauthenticated `POST /api/books` returns `401 Unauthorized`.
* \[ \] **RBAC guard:** Logged-in `member` calling `GET /api/admin/overview` returns `403 Forbidden`.
* \[ \] **Double-borrow block:** Requesting an already `REQUESTED` or `ACTIVE_LOAN` book returns `409 Conflict`.
* \[ \] **Self-borrow block:** Owner requesting their own book returns `400` or `409`.
* \[ \] **Full loop:** Donate → Borrow Request → Approve (`ACTIVE_LOAN`) → Mark Returned (`AVAILABLE`).
* \[ \] **CSV Export:** Librarian can download `transactions.csv` cleanly.