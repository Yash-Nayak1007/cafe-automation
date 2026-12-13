# Cafe Automation System

Multi-tenant SaaS ordering & operations platform built with **Flask + PostgreSQL + SQLAlchemy/Alembic + JWT** (`backend/`) and **React 19 + Vite + Tailwind CSS v4 + Zustand** (`frontend/`).

## Core Capabilities

1. **Single-Cafe QR Ordering**:
   - Table QR management (`/owner/qr`, `/manager/qr`) encoding `{FRONTEND_URL}/c/{cafe_id}/menu?table={table_no}` with PNG download, printable sheet export, and `qrcode.react`.
   - Public mobile-first QR menu, item customization, promo discounts, Razorpay/cash checkout, live order tracking, and itemized GST/tax bill + `/scan` (`html5-qrcode`) in-app camera scanner.
2. **Food Court Multi-Stall Ordering Module**:
   - Multi-stall food courts (`/fc/:foodCourtId?table={table_no}`) grouping existing `cafes` rows via `cafes.food_court_id`.
   - Shared cross-stall menu browser, per-stall cart grouping, **single combined checkout & payment** atomically split into per-stall `orders` rows linked by `orders.fc_order_id`.
   - Existing cafe kitchen displays (`/kitchen`) remain completely isolated per stall while the customer tracks per-stall status steppers, receives stall-ready alerts, cancels pending sub-orders individually, and downloads one consolidated bill.
   - Dedicated Food Court Manager Portal (`/foodcourt/manage/*`) for stall directory, live cross-stall order monitor, date-filtered revenue/peak-hour reports with CSV export, food court table QR generator, and profile settings.
3. **Super Admin Platform & SaaS Subscriptions Console (`/superadmin/*`)**:
   - Role-scoped platform access (`super_admin`, `billing_admin`, `support_admin`):
     - Tenant onboarding approvals, suspension (with optional customer ordering bypass), soft-delete with retention & restore, owner password resets, forced session logout, and audited owner impersonation.
     - SaaS plans (`limits` for `max_items`/`max_staff`/`max_outlets` + `feature_flags`), subscriptions (`trial`, `active`, `past_due`, `expired`, `cancelled`), grace window -> read-only enforcement, promotional coupons, and GST (CGST+SGST) invoices.
     - Platform analytics (MRR, ARR, GMV, trial conversion rate, top cafes, revenue by plan, commission earned), immutable audit logs, login history, JWT session revocation, global staff announcements, support tickets, tenant JSON export, and platform settings (gateway secrets read strictly from env).

---

## Quick Start

### Backend
See [backend/README.md](backend/README.md) for PostgreSQL setup, Alembic migrations, seeding, and pytest verification:

```bash
cd backend
cp .env.example .env
flask --app run.py db upgrade
python seed.py
python run.py
```

### Frontend
See [frontend/README.md](frontend/README.md) for Vite configuration and production builds:

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

---

## Seeded Demo Credentials (`backend/seed.py`)

| Portal / Role | Email | Password | Tenant / Scope |
| :--- | :--- | :--- | :--- |
| **Platform Super Admin** (`admin` / `super_admin`) | `admin@platform.local` | `Admin@123` | `/superadmin` (Global platform) |
| **Food Court Manager** (`food_court_manager`) | `fcmanager@metrofc.local` | `FcManager@123` | **Metro Spice Food Court** (`fc/1`) |
| **Cafe Owner** (`owner`) | `owner@brewhaven.local` | `Owner@123` | **Brew Haven Cafe** (`c/1/menu`) |
| **Cafe Manager** (`manager`) | `manager@brewhaven.local` | `Manager@123` | **Brew Haven Cafe** (`/manager`) |
| **Cafe Kitchen Staff** (`staff`) | `staff@brewhaven.local` | `Staff@123` | **Brew Haven Cafe** (`/kitchen`) |
| **Food Court Stall 1 Owner** (`owner`) | `stall1@metrofc.local` | `Stall@123` | Chai & Samosa Express |
| **Food Court Stall 2 Owner** (`owner`) | `stall2@metrofc.local` | `Stall@123` | Bombay Burger Co. |
| **Food Court Stall 3 Owner** (`owner`) | `stall3@metrofc.local` | `Stall@123` | Noodle Bowl Kitchen |
| **Food Court Stall Kitchen Staff** (`staff`) | `kitchen1@metrofc.local`, `kitchen2@metrofc.local`, `kitchen3@metrofc.local` | `Staff@123` | Respective stall `/kitchen` |
