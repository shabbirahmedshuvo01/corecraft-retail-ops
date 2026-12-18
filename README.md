# CoreCraft Retail Ops

A full-stack **Retail Operations System** built for a Dhaka clothing brand operating **1 Central Warehouse** and **3 Dhaka Outlets** (Dhanmondi, Banani, Uttara). Designed to eliminate negative stock under concurrent POS sales, track warehouse-to-outlet shrinkage, enforce 7-day return policies, and reconcile end-of-day cash drawers.

---

## Tech Stack & Architecture

- **Framework:** Next.js 16 (App Router, `--src-dir`), React 19, TypeScript
- **Styling:** Tailwind CSS v4, Lucide Icons
- **Database & ORM:** PostgreSQL (Neon) with Prisma v6 (`prisma/schema.prisma`)
- **Validation:** Zod
- **Auth & RBAC:** HS256 JWT via `jose` stored in an `HttpOnly`, `SameSite=Lax` cookie (`session`), bcrypt password hashing (`bcryptjs`), route protection in `src/middleware.ts`, and server-side RBAC helpers (`requireAuth`, `requireOwner`, `getAllowedLocationFilter`) in `src/lib/auth.ts`.

---

## Setup Instructions

1. **Clone & install dependencies**
   ```bash
   git clone <repo-url>
   cd corecraft-retail-ops
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env` (or pull from Neon via `neon deploy` / `neon env pull`):
   ```bash
   cp .env.example .env
   ```
   Required variables:
   - `DATABASE_URL` — PostgreSQL connection string
   - `JWT_SECRET` — Strong random secret for signing session JWTs

3. **Apply schema & seed the database**
   ```bash
   npx prisma migrate deploy   # or: npx prisma db push / npx prisma migrate dev
   npx prisma db seed
   ```

4. **Build & run**
   ```bash
   npm run build
   npm start
   ```
   For local development: `npm run dev`

---

## Demo Login Credentials

All seeded accounts use the password: **`password123`**

| Role | Scope | Email |
| :--- | :--- | :--- |
| `OWNER` | All Locations (Warehouse + 3 Outlets) | `owner@corecraft.com` |
| `MANAGER` | Dhanmondi Outlet | `dhanmondi@corecraft.com` |
| `MANAGER` | Banani Outlet | `banani@corecraft.com` |
| `MANAGER` | Uttara Outlet | `uttara@corecraft.com` |

> Note: The seed script sets `PNJ-BLK-L` at Dhanmondi Outlet to `3` units (below the default threshold of `5`) to demonstrate low-stock alerts immediately.

---

## Key Routes & API Summary

### UI Pages
- `/` — **Owner Dashboard** (KPIs, per-outlet sales, cash variances, in-transit/shrinkage, low-stock alerts) for `OWNER`; scoped outlet quick-action workspace for `MANAGER`.
- `/pos` — **Point of Sale & Stock**: Outlet stock view with low-stock badges, cart checkout (`CASH` / `CARD` / `BKASH`), and recent invoices.
- `/transfers` — **Warehouse-to-Outlet Transfers**: Owner dispatch form (`IN_TRANSIT`) and outlet shipment receiving with live shrinkage/missing quantity preview.
- `/returns` — **7-Day Returns & Exchanges**: Invoice lookup, 7-day eligibility check, `RESTOCKABLE` vs `DAMAGED` handling, and replacement exchange checkout.
- `/reconciliation` — **EOD Cash Reconciliation**: Live preview of expected `CASH` sales vs. physical drawer count with `EXACT` / `SHORTAGE` / `OVERAGE` variance calculation.
- `/login` — Sign-in page with one-click demo credential helper.

### API Endpoints
- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `GET /api/locations` — RBAC-scoped locations
- `GET /api/stock` — RBAC-scoped inventory (`?locationId=`)
- `GET /api/sales`, `POST /api/sales` — Atomic POS checkout and invoice lookup (`?invoiceNo=`)
- `GET /api/transfers`, `POST /api/transfers` — Dispatch from warehouse (`OWNER` only)
- `POST /api/transfers/[id]/receive` — Receive shipment and record `missingQty`
- `GET /api/returns`, `POST /api/returns` — 7-day returns & exchanges
- `GET /api/reconciliations/preview`, `GET /api/reconciliations`, `POST /api/reconciliations`
- `GET /api/dashboard` — Owner-only aggregated reporting (`?date=YYYY-MM-DD`)

---

## Decisions

### Key Assumptions
- **Dhaka Business Day Boundary:** Sales and EOD cash reconciliations use the `Asia/Dhaka` (`UTC+6`) calendar day window (`00:00:00+06:00` to `+24h`) so late-night outlet sales are attributed to the correct local business date.
- **Topology:** One `WAREHOUSE` (`Central Warehouse`) supplies three `OUTLET` locations; POS sales and EOD cash reconciliations are restricted to `OUTLET` locations.
- **Authoritative Pricing:** Sale totals and refund values are always calculated server-side from `ProductVariant.price` / `SaleItem.unitPrice`, never trusted from client payloads.
- **Partial Returns:** `SaleItem.returnedQty` tracks cumulative returns per line item so a customer can return 1 of 2 items without allowing over-returns.

### Architectural Decisions & Why
- **Atomic Conditional Stock Decrements (`prisma.$transaction` + `updateMany`):** Instead of reading stock, checking in JS, and then decrementing (which races under concurrent requests), `POST /api/sales`, `POST /api/transfers`, and exchange checkouts execute `tx.stock.updateMany({ where: { locationId, variantId, quantity: { gte: qty } }, data: { quantity: { decrement: qty } } })`. If `count === 0`, the transaction throws `409 Conflict` and rolls back completely, guaranteeing stock never goes negative.
- **Two-Stage Transfer & Shrinkage Tracking:** Dispatching deducts warehouse stock and creates an `IN_TRANSIT` transfer without immediately crediting the outlet. Receiving increments outlet stock **only** by `receivedQty` and records `missingQty = sentQty - receivedQty`, automatically flagging `RECEIVED_WITH_DISCREPANCY` for owner visibility.
- **Backend RBAC Enforcement:** UI scoping is backed by server-side checks in every route handler (`requireOwner()` for warehouse dispatches and owner dashboard; `session.locationId` enforcement returning `403` if a `MANAGER` requests another outlet).
- **`HttpOnly` JWT Cookie Auth:** Using `jose` + `HttpOnly` cookies with `src/middleware.ts` keeps auth stateless, Edge-compatible, and free of heavy session-provider boilerplate while protecting both pages and API routes.

### What I'd Improve With More Time
- **Automated Integration & Concurrency Tests:** Add a test suite (e.g., Vitest + Playwright) that fires parallel `POST /api/sales` requests against a single unit of stock to verify the `409` guard under load.
- **Immutable Stock Ledger / Audit Log:** Record every stock mutation (sale, transfer dispatch, transfer receipt, restockable return) in an append-only `StockMovement` table for full forensic traceability.
- **Barcode / SKU Scanner Support:** Add keyboard-wedge barcode focus/auto-add in `/pos` for faster checkout.
- **Exports & Trend Charts:** Add CSV export for EOD reconciliations and multi-day revenue/shrinkage trend charts on the Owner Dashboard.
