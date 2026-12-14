# Cafe Automation System — Backend API

Multi-tenant Flask backend for the **Cafe Automation System** (PostgreSQL + SQLAlchemy + Alembic + JWT + Marshmallow).

---

## Tech Stack

- **Python**: 3.11+
- **Web Framework**: Flask (application factory pattern)
- **ORM & Migrations**: Flask-SQLAlchemy, Flask-Migrate (Alembic), PostgreSQL (`psycopg2-binary`)
- **Auth & Validation**: Flask-JWT-Extended, Werkzeug password hashing, Marshmallow
- **CORS & Config**: Flask-CORS (`http://localhost:5173`), `python-dotenv`
- **WSGI & Tests**: Gunicorn, Pytest

---

## Folder Structure

```text
backend/
  app/
    __init__.py         # create_app() factory
    main.py             # WSGI entry + GET /health
    config.py           # Environment configs
    extensions.py       # db, migrate, jwt, cors instances
    models/             # SQLAlchemy models (cafe, cafe_table, user, category, menu_item, variant, addon, discount, order, food_court, platform)
    routes/             # Blueprints (auth, admin, owner, manager, customer, food_court, super_admin)
    services/           # Business logic (menu, order, pricing, discount, payment, food_court_service, subscription_service, super_admin_service)
    schemas/            # Marshmallow validation schemas
    utils/              # role_required decorator, global error handlers, helpers
  migrations/           # Alembic migrations
  tests/                # Pytest test suite
  .env
  .env.example
  requirements.txt
  run.py
  seed.py
  README.md
```

---

## Setup & Run Steps

### 1. Create and Activate Virtual Environment

**Windows (PowerShell):**
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

**Linux / macOS:**
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
```

### 2. Install Dependencies

```bash
pip install -r requirements.txt
```

### 3. Create PostgreSQL User and Database

Connect as the PostgreSQL superuser (`psql -U postgres`) and run:

```sql
CREATE USER cafe_automation WITH PASSWORD 'root';
CREATE DATABASE cafe1 OWNER cafe_automation;
GRANT ALL PRIVILEGES ON DATABASE cafe1 TO cafe_automation;
```

If using PostgreSQL 15+, also grant schema privileges on `cafe1`:
```sql
\c cafe1
GRANT ALL ON SCHEMA public TO cafe_automation;
```

### 4. Configure Environment Variables

Copy `.env.example` to `.env` and adjust keys for your environment:

```bash
cp .env.example .env
```

Default `.env` configuration variables:
```env
DATABASE_URL=postgresql+psycopg2://cafe_automation:root@localhost:5432/cafe1
CORS_ORIGINS=http://localhost:5173
FRONTEND_URL=http://localhost:5173
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_MOCK_MODE=false
RAZORPAY_WEBHOOK_SECRET=
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=mailto:support@cafe-automation.local
```

### 5. Run Database Migrations

```bash
flask --app run.py db upgrade
```

### 6. Seed Demo Data

```bash
python seed.py
```

`seed.py` idempotently creates **Brew Haven Cafe** (`slug: brew-haven-cafe`, tables `1..10`), **Metro Spice Food Court** (`slug: metro-spice-food-court`, tables `1..10`) with **10 stalls** (token prefixes `A`–`J`, 1 owner + 1–2 staff each, menus/variants, and online payment incentives), 3 subscription plans (`Starter`, `Growth`, `Enterprise`), promo codes (`WELCOME10`, `FLAT50`), and the platform Super Admin.

#### Demo Login Credentials

| Role | Email | Password | Scope |
| :--- | :--- | :--- | :--- |
| `admin` (`super_admin`) | `admin@platform.local` | `Admin@123` | Platform Super Admin (`/superadmin/login`) |
| `food_court_manager` | `fcmanager@metrofc.local` | `FcManager@123` | Metro Spice Food Court (`/foodcourt/manage/login`) |
| `owner` | `owner@brewhaven.local` | `Owner@123` | Brew Haven Cafe (`/owner/login`) |
| `manager` | `manager@brewhaven.local` | `Manager@123` | Brew Haven Cafe (`/manager/login`) |
| `staff` | `staff@brewhaven.local` | `Staff@123` | Brew Haven Cafe (`/kitchen/login`) |
| `owner` (Stalls 1–10) | `stall1@metrofc.local` .. `stall10@metrofc.local` | `Stall@123` | Food Court Stalls (`/stall/login` -> `/stall/console`) |
| `staff` (Kitchen 1–10 & Counter 1,2,4,6,7,9) | `kitchen1..10@metrofc.local`, `counter{1,2,4,6,7,9}@metrofc.local` | `Staff@123` | Food Court Stall Staff (`/stall/login` -> `/stall/console`) |

### 7. Run the Application

**Development server:**
```bash
python run.py
```
(Serves on `http://localhost:5000` by default.)

**Production WSGI (Linux/macOS):**
```bash
gunicorn -w 4 -b 0.0.0.0:5000 app.main:app
```

---

## Running Tests

```bash
pytest -v
```

Tests run against an isolated in-memory database (`TestingConfig`) with foreign-key enforcement enabled.

---

## Payment Gateway Endpoints (Addition to Documented API)

> **Note:** The following endpoints are an **addition beyond the core documented API** to support online customer checkout via Razorpay test mode (abstracted in `app/services/payment_service.py`).

| Method | Endpoint | Roles | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/customer/cafes/<int:cafe_id>/payments/razorpay/order` | Public | Create a Razorpay gateway order for an existing `order_id` |
| `POST` | `/customer/cafes/<int:cafe_id>/payments/razorpay/verify` | Public | Verify HMAC-SHA256 signature and mark order `payment_status='paid'` |

Configure `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in `.env` from your Razorpay Test Dashboard (and set `RAZORPAY_MOCK_MODE=false` to call Razorpay's live test API `https://api.razorpay.com/v1/orders`, or `RAZORPAY_MOCK_MODE=true` for offline local testing with real HMAC signature verification). Gateway secrets are read strictly from environment variables and never stored in the database.

---

## Extended Modules & Endpoint Reference

### QR Tables & Subscriptions (Existing Role Prefixes)
| Method | Endpoint | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/admin\|owner\|manager/tables` | `owner`, `manager`, `staff` | List cafe tables and generated `{FRONTEND_URL}/c/<cafe_id>/menu?table=<no>` URLs |
| `POST` | `/admin\|owner\|manager/tables` | `owner`, `manager` | Create a single cafe table |
| `POST` | `/admin\|owner\|manager/tables/bulk` | `owner`, `manager` | Bulk-create tables `start_no..end_no` |
| `PATCH` | `/admin\|owner\|manager/tables/<table_id>` | `owner`, `manager` | Toggle `is_active` or edit label/number |
| `DELETE` | `/admin\|owner\|manager/tables/<table_id>` | `owner`, `manager` | Delete cafe table |
| `GET` | `/owner/subscription` | `owner`, `manager` | Inspect current cafe SaaS subscription & read-only status |
| `GET` | `/auth/announcements` | Any authenticated user | List active global announcements |

### Food Court Endpoints (`/foodcourt`)
| Method | Endpoint | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/foodcourt` | Public | List active food courts |
| `GET` | `/foodcourt/<fc_id>` | Public | Food court details + active stalls + `?table=` validity |
| `GET` | `/foodcourt/<fc_id>/menu` | Public | Combined menu grouped by stall (`cafe_id`, `is_veg`, `available_only`, `search`) |
| `POST` | `/foodcourt/<fc_id>/orders/quote` | Public | Quote multi-stall cart totals reusing per-cafe `pricing_service` |
| `POST` | `/foodcourt/<fc_id>/orders` | Public | Create parent `food_court_order` split into per-stall `orders` rows (`fc_order_id`) |
| `POST` | `/foodcourt/<fc_id>/payments/razorpay/order` | Public | Create combined Razorpay gateway order for multi-stall order |
| `POST` | `/foodcourt/<fc_id>/payments/razorpay/verify` | Public | Verify Razorpay HMAC and mark parent + active child orders paid |
| `GET` | `/foodcourt/<fc_id>/orders` | Public | Lookup food court orders by `customer_phone` or `table_no` |
| `GET` | `/foodcourt/<fc_id>/orders/<fc_order_id>` | Public | Track parent order and per-stall statuses |
| `POST` | `/foodcourt/<fc_id>/orders/<fc_order_id>/cancel` | Public | Cancel pending stalls via body filter (`order_id`/`cafe_id`) or entire pending order |
| `POST` | `/foodcourt/<fc_id>/orders/<fc_order_id>/stalls/<order_id>/cancel` | Public | Cancel a single stall sub-order while pending and recalculate parent total |
| `GET/PATCH` | `/foodcourt/manage/profile` | `food_court_manager`, `admin` | Read/update food court profile |
| `GET/POST` | `/foodcourt/manage/stalls` | `food_court_manager`, `admin` | List stalls (`?include_unassigned=true`) or link cafe to food court |
| `PATCH/DELETE` | `/foodcourt/manage/stalls/<cafe_id>` | `food_court_manager`, `admin` | Update stall cuisine/logo/open flag or unlink stall |
| `GET` | `/foodcourt/manage/orders` | `food_court_manager`, `admin` | Live feed across all stalls in food court with filters |
| `GET` | `/foodcourt/manage/fc-orders` | `food_court_manager`, `admin` | Consolidated parent food court orders list |
| `PATCH` | `/foodcourt/manage/fc-orders/<fc_order_id>/payment` | `food_court_manager`, `admin` | Update payment status on parent + sub-orders |
| `GET` | `/foodcourt/manage/reports` | `food_court_manager`, `admin` | Stall sales comparison, peak hours, footfall, daily revenue (`?format=csv` supported) |
| `GET` | `/foodcourt/manage/reports/export` | `food_court_manager`, `admin` | Download food court report CSV |
| `GET/POST/PATCH/DELETE` | `/foodcourt/manage/tables*` | `food_court_manager`, `admin` | Food court QR table CRUD & `/tables/bulk` |

### Super Admin Console (`/superadmin`)
| Group | Endpoints | Allowed `platform_role` |
| :--- | :--- | :--- |
| **Analytics** | `GET /superadmin/analytics` | `super_admin`, `billing_admin`, `support_admin` |
| **Cafes** | `GET/POST /superadmin/cafes`, `GET/PATCH/DELETE /superadmin/cafes/<id>`, `POST .../approve\|reject\|suspend\|reactivate\|restore\|reset-owner-password\|force-logout\|impersonate`, `GET .../export`, `GET/POST/DELETE .../notes` | View/Suspend/Impersonate/Reset: `super_admin`, `support_admin`; Create/Edit/Delete/Restore: `super_admin`; List/View: +`billing_admin` |
| **Food Courts** | `GET/POST/PATCH/DELETE /superadmin/food-courts*`, `.../stalls`, `.../managers`, `.../reports`, `.../tables*` | Mutate: `super_admin`; View/Reports: all three |
| **Billing** | `GET/POST/PATCH/DELETE /superadmin/plans*`, `GET /superadmin/subscriptions`, `POST .../assign`, `.../change-plan\|extend\|mark-past-due\|cancel`, `GET/POST/PATCH/DELETE /superadmin/coupons*`, `GET/POST/PATCH /superadmin/invoices*` | Write: `super_admin`, `billing_admin`; View: all three |
| **Users & Security** | `GET /superadmin/users`, `POST /superadmin/platform-admins`, `PATCH /superadmin/users/<id>`, `POST .../reset-password\|force-logout`, `GET /superadmin/audit-logs`, `GET /superadmin/login-history`, `GET /superadmin/sessions`, `POST /superadmin/sessions/<id>/revoke` | Admins/User edit: `super_admin`; Support actions & sessions: `super_admin`, `support_admin` |
| **System & Support** | `GET/POST/PATCH/DELETE /superadmin/announcements*`, `GET/POST/PATCH /superadmin/tickets*`, `GET/PATCH /superadmin/settings` | Announcements & Settings write: `super_admin`; Tickets write: `super_admin`, `support_admin` |

### Portal-Scoped Authentication & Impersonation
| Method | Endpoint | Allowed Account | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/superadmin/login` | `role='admin'` | Rejects non-admin accounts (`403`) |
| `POST` | `/owner/login` | `role='owner'` | Rejects admin/staff/manager accounts (`403`) |
| `POST` | `/manager/login` | `role IN ('owner', 'manager')` | Rejects admin/staff accounts (`403`) |
| `POST` | `/admin/login` | `role IN ('owner', 'manager', 'staff')` | Rejects admin/FC manager accounts (`403`) |
| `POST` | `/stall/login` | `owner` or `staff` of `outlet_type='stall'` | Rejects standalone cafe accounts & platform admins (`403`) |
| `POST` | `/foodcourt/manage/login` | `food_court_manager` or `admin` | Rejects cafe/stall accounts (`403`) |
| `GET` | `/auth/me` | Authenticated | Returns active `user`, `cafe`, `food_court`, and `impersonated` claim flag |
| `POST` | `/superadmin/cafes/<id>/impersonate` | `super_admin`, `support_admin` | Issues short-lived (30 min) `is_impersonation: true` JWT without altering super admin session |

> Every `/superadmin/*` route verifies JWT `claims["role"] == "admin"` and `platform_role` claims server-side in `@platform_role_required`.

### Stall Console, Tokens, Secure Pickup, QR & Ready Alerts
| Method | Endpoint | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET/PATCH` | `/stall/cafe`, `/stall/categories*`, `/stall/menu-items*`, `/stall/addon-groups*`, `/stall/addons*`, `/stall/discounts*`, `/stall/staff*`, `/stall/orders*` | Stall `owner`, `staff` (`staff` mutations restricted by role) | Reuses shared cafe handlers/services under `/stall/*` prefix; enforces max 3 users per stall (`1 owner + 2 staff`, configurable via `Plan.limits` `max_stall_users`/`max_stall_owners`) on user creation |
| `GET` | `/stall/orders/queue` | Stall `owner`, `staff` | Active queue columns sorted with paid orders first when `prioritise_paid_orders=true`; strips `pickup_code` |
| `POST` | `/stall/orders/verify-pickup` | Stall `owner`, `staff` | Verifies `{token_label, pickup_code}` on a `'ready'` stall order; logs failed attempts to `AuditLog` & rate-limits (`429`) after 5 wrong tries |
| `PATCH` | `/stall/orders/<order_id>/handover` | Stall `owner`, `staff` | Completes handover (`status='served'`, sets `handed_over_at`, `handed_over_by`); blocks unpaid `counter` or non-`'ready'` orders (`409`) |
| `GET` | `/stall/today` | Stall `owner`, `staff` | Today's stall sales, order count, and paid vs counter breakdown |
| `GET` | `/stall/qr`, `/stall/qr/png` | Stall `owner`, `staff` | Stall deep-link QR payload (`/s/<cafe_id>`) and downloadable PNG |
| `GET` | `/foodcourt/manage/stalls/qrs`, `/foodcourt/manage/stalls/<id>/qr[/png]`, `/superadmin/cafes/<id>/qr/png` | `food_court_manager`, `admin` | Printable A4 QR sheet data & per-stall QR PNG export |
| `GET` | `/customer/push/vapid-public-key` | Public | Returns configured `VAPID_PUBLIC_KEY` and `configured` boolean |
| `POST` | `/customer/orders/<order_id>/push-subscribe` | Public | Saves browser Web Push subscription (`endpoint`, `p256dh`, `auth`) in `push_subscriptions`; triggered via `notify_order_ready(order)` when status becomes `'ready'` (404/410 cleaned up automatically) |
| `GET` | `/foodcourt/<fc_id>/display` | Public | Live food court TV "Now Ready" board grouped by stall (token labels only; `pickup_code` omitted) |
