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
    models/             # SQLAlchemy models (cafe, user, category, menu_item, variant, addon, discount, order)
    routes/             # Blueprints (auth, admin, owner, manager, customer)
    services/           # Business logic (menu, order, pricing, discount, payment)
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

Default `.env` database connection string:
```env
DATABASE_URL=postgresql+psycopg2://cafe_automation:root@localhost:5432/cafe1
CORS_ORIGINS=http://localhost:5173
```

### 5. Run Database Migrations

```bash
flask --app run.py db upgrade
```

### 6. Seed Demo Data

```bash
python seed.py
```

`seed.py` idempotently creates **Brew Haven Cafe** (`slug: brew-haven-cafe`) along with categories, menu items, variants, addon groups/addons, and promo codes (`WELCOME10`, `FLAT50`).

#### Demo Login Credentials

| Role | Email | Password |
| :--- | :--- | :--- |
| `owner` | `owner@brewhaven.local` | `Owner@123` |
| `manager` | `manager@brewhaven.local` | `Manager@123` |
| `staff` | `staff@brewhaven.local` | `Staff@123` |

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

Configure `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in `.env` from your Razorpay Test Dashboard (and set `RAZORPAY_MOCK_MODE=false` to call Razorpay's live test API `https://api.razorpay.com/v1/orders`, or `RAZORPAY_MOCK_MODE=true` for offline local testing with real HMAC signature verification).
