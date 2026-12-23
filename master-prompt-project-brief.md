# 00_MASTER_PROMPT — Digital Public Library & Book Exchange System

> **For AntiGravity AI Agent:** Read this file FIRST before writing any code. Execute the project strictly phase-by-phase using the companion `.md` files in this workspace (`01_` through `05_`).

## 1. Project Context & Academic Purpose

* **Course:** VTU 2025 Scheme — Community Project / Societal Project (`1BCP308`, 3 Credits)
* **Selected Topic:** Sl. No. 27 — **Digital Public Library and Book Exchange System**
* **Alignment:** PO6 | **SDG 4 (Quality Education)**
* **Measurable Engineering Outcome:** Design and develop a web-based platform enabling community members or schools to manage **book donations, borrowing, returns, and book exchange activities**.
* **Constraint:** Strictly academic, non-commercial (no payment gateways/paid marketplace features), and politically neutral. Must work reliably offline/locally for a live college seminar demo.

## 2. How You (AntiGravity) Must Operate

1. **End-to-End Autonomous Wiring:** Build and connect the **Frontend**, **Backend API**, **SQLite Database**, and **Authentication/Security** layers yourself. Do not leave stubbed `TODO` routes or disconnected mock data in the final build.
2. **Ask Before Manual Steps:** If you need a manual action from the user (e.g., creating an external API key, approving a terminal install, opening a port, or confirming a `.env` secret), **PAUSE and explicitly ask the user** before continuing. For everything local (installing npm packages, creating SQLite tables, seeding demo accounts), execute it automatically.
3. **Phase-by-Phase Execution:**
   * Step 1: Read `01_ARCHITECTURE_AND_STACK.md` → initialize folder structure & install dependencies.
   * Step 2: Read `02_DATABASE_AND_SEED.md` → create `schema.sql`, DB helper, and seed realistic community library data.
   * Step 3: Read `03_BACKEND_API_AND_SECURITY.md` → implement Express server, JWT/bcrypt auth, RBAC, and strict state-machine validation.
   * Step 4: Read `04_FRONTEND_UI_UX.md` → build clean, responsive UI screens connected live to the backend API.
   * Step 5: Read `05_COMMANDS_AND_VERIFICATION.md` → run verification tests and confirm zero runtime errors.

## 3. Recommended First Command to User

If starting in an empty workspace, ask the user to confirm running the bootstrap script in `05_COMMANDS_AND_VERIFICATION.md`.

## 4. Definition of Done (MVP for SEE Demo)

* \[ \] Single command (`npm run dev` or `node server.js`) starts the full app locally.
* \[ \] Pre-seeded **Librarian** and **Member** accounts work out of the box (credentials shown on the login screen for easy demoing).
* \[ \] Complete lifecycle works end-to-end: **Donate Book → Browse/Filter → Borrow/Exchange Request → Approve/Handover → Return & Condition Check → CSV Audit Export**.
* \[ \] Double-booking and invalid state transitions are blocked on the **server side**.