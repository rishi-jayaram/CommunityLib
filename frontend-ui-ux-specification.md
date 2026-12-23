# 04_FRONTEND_UI_UX — Clean Community Library UI

> **Instruction for AntiGravity:** Build a responsive, accessible, modern UI in `public/` (or Vite/React) using Tailwind CSS. Every button and form MUST call the live backend API via `public/js/api.js`.

## 1. Visual Tone & Accessibility

* **Palette:** Warm, trustworthy public-library theme — Slate/Indigo primary (`#1e3a5f`), soft neutral background (`#f8fafc`), crisp white cards, clear status pills:
  * `AVAILABLE` → Emerald green
  * `REQUESTED` → Amber
  * `ACTIVE_LOAN` → Blue
  * `EXCHANGED` / `CLAIMED` → Slate/Gray
* **Low-bandwidth friendly:** Clean typographic book cover cards with category icons so pages load instantaneously offline.

## 2. Required Screens (4 Core + Login)

1. **Catalog (`index.html`)**
   * Top nav with live role badge (`Member` / `Librarian`) + Logout/Login.
   * Search bar + filter pills (`All`, `Donate`, `Borrow`, `Exchange`, `Available Only`).
   * Book cards displaying Title, Author, Category, Condition, Listing Type badge, Status pill, and Owner neighborhood.
   * Action button opens a clean Request Modal (`Borrow`, `Claim Donation`, or `Offer Exchange` dropdown showing the user's own available books).
2. **Add / Donate Book (`add-book.html`)**
   * Form: Title, Author, ISBN (optional), Category, Condition, Listing Type (`donate` / `borrow` / `exchange`), Description.
   * Shows clear success confirmation and redirects to catalog.
3. **My Activity (`my-books.html`)**
   * Tab 1: **Incoming Requests** (Approve / Reject buttons + Mark Returned for active loans).
   * Tab 2: **My Requests & Active Loans** (shows due dates and status).
   * Tab 3: **My Listed Books** (with Delete option when `AVAILABLE`).
4. **Librarian Dashboard (`admin.html`)** *(visible only to `librarian` role)*
   * 4–5 KPI cards (Total Books, Active Loans, Overdue, Donations/Exchanges Completed).
   * Full Audit Log table.
   * **Export Transactions CSV** button that triggers a real file download from `/api/admin/export-csv`.
5. **Login / Register (`login.html`)**
   * Clean Sign In / Create Account tabs.
   * Small subtle helper card showing the seeded **Demo Librarian** and **Demo Member** credentials so evaluators can test both roles effortlessly during viva.