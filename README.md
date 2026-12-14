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
3. **Food Court Individual Stalls, Single-Page Stall Console & Tokens (`/s/:stallId`, `/stall/console`)**:
   - Individual stalls stored in `cafes` with `outlet_type='stall'` and `token_prefix`, reusing core menu/variant/addon/discount/pricing/order services (max 3 users per stall: 1 owner + up to 2 staff, configurable via plan limits; optional `table_no`).
   - Per-stall QR (`/s/:stallId`) with PNG export and Food Court Manager A4 printable QR sheet (`/foodcourt/manage/qr`), daily per-stall sequential tokens (`A-001`) + customer-only 4-digit `pickup_code` verified via rate-limited handover (`/stall/orders/verify-pickup`, `/stall/orders/<id>/handover`).
   - Ready notifications via Web Push (`pywebpush` + `public/sw.js`), 5s-polling looping buzzer (`Stop alert` modal), Capacitor Android FCM + Local Notifications fallback, public `/fc/:foodCourtId/display` TV board, and server-calculated online payment incentives + paid-priority queue sorting.
4. **Super Admin Platform & SaaS Subscriptions Console (`/superadmin/*`)**:
   - Role-scoped platform access (`super_admin`, `billing_admin`, `support_admin`):
     - Tenant onboarding approvals, suspension (with optional customer ordering bypass), soft-delete with retention & restore, owner password resets, forced session logout, and 30-minute isolated owner impersonation (`sessionStorage`).
     - SaaS plans (`limits` for `max_items`/`max_staff`/`max_outlets`/`max_stall_users`/`max_stall_owners` + `feature_flags`), subscriptions (`trial`, `active`, `past_due`, `expired`, `cancelled`), grace window -> read-only enforcement, promotional coupons, and GST (CGST+SGST) invoices.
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

### Frontend & Mobile
See [frontend/README.md](frontend/README.md) for Vite configuration, Vitest tests, production builds, and Capacitor Android sync:

```bash
cd frontend
cp .env.example .env
npm install
npm test
npm run dev
```

---

## Environment Variables (`backend/.env` & `frontend/.env`)

### Backend (`backend/.env`)
| Variable | Purpose | Notes |
| :--- | :--- | :--- |
| `DATABASE_URL` | PostgreSQL connection string | e.g. `postgresql+psycopg2://cafe_automation:root@localhost:5432/cafe1` |
| `SECRET_KEY`, `JWT_SECRET_KEY` | Flask & JWT signing secrets | Set strong random strings in production |
| `CORS_ORIGINS`, `FRONTEND_URL` | Allowed CORS origins & QR URL base | Default `http://localhost:5173` (use your HTTPS domain in production) |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Razorpay Test/Live API credentials | Never exposed to clients beyond public `key_id` |
| `RAZORPAY_MOCK_MODE` | `true` / `false` | `false` calls Razorpay API (`RAZORPAY_KEY_*` test keys); `true` runs local mock verification |
| `RAZORPAY_WEBHOOK_SECRET` | Razorpay webhook HMAC verification | Required when webhook endpoint receives live/test Razorpay events |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Web Push VAPID keypair (`pywebpush`) | Leave blank to disable Web Push gracefully (in-page buzzer & polling still work) |
| `VAPID_SUBJECT` | Contact URI included in VAPID JWT | e.g. `mailto:support@yourdomain.com` |

Generate a VAPID keypair once with Python inside `backend/.venv`:
```bash
python -c "from py_vapid import Vapid; v = Vapid(); v.generate_keys(); print('VAPID_PUBLIC_KEY=' + v.public_key_urlsafe_base64()); print('VAPID_PRIVATE_KEY=' + v.private_pem().decode())"
```
(Or use `vapid --gen --applicationServerKey` if using the CLI from `py-vapid`, storing single-line PEM/base64 values in `backend/.env`.)

### Frontend (`frontend/.env`)
- `VITE_API_BASE_URL=http://localhost:5000` (set to your HTTPS backend API URL in production).

---

## Firebase / FCM Setup (Capacitor Android Ready Alerts)

The Capacitor Android app uses `@capacitor/push-notifications` (FCM) and `@capacitor/local-notifications`, and degrades gracefully to 5-second status polling + looping in-app buzzer if Firebase is not configured.

1. Create a Firebase project and register an **Android app** with application ID `com.cafeautomation.app`.
2. Download `google-services.json` from Firebase Console and place it at:
   `frontend/android/app/google-services.json`
3. Verify `frontend/android/app/build.gradle` applies the Google Services plugin automatically when `google-services.json` is present (Capacitor 8's default template includes `if (servicesJSON.text)` check).
4. Ensure permissions exist in `frontend/android/app/src/main/AndroidManifest.xml` (already included):
   - `<uses-permission android:name="android.permission.CAMERA" />`
   - `<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />`
   - `<uses-permission android:name="android.permission.VIBRATE" />`
5. Build and sync native assets:
   ```bash
   cd frontend
   npm run build
   npx cap sync android
   ```
6. Note: Without `google-services.json`, `PushNotifications.register()` is wrapped in a guarded try/catch inside `frontend/src/utils/notifications.js`, so Android orders still trigger local notifications and the in-app buzzer via 5-second polling.

---

## iOS Web Push Limitation

On iOS / iPadOS Safari, the W3C Push API (`Notification` / `PushManager`) only works when the customer adds the web app to their **Home Screen** (`Share -> Add to Home Screen` on iOS 16.4+) and opens it as an installed standalone PWA over HTTPS. When browsing in regular Safari tabs, the tracking page displays a small iOS Home Screen hint and relies on the 5-second polling buzzer + **"Enable sound alert"** button.

---

## QR Camera Scanner Troubleshooting (`/scan`)

- **Blank camera or "HTTPS required for camera"**: Browsers block `navigator.mediaDevices.getUserMedia` on plain `http://` origins (except `http://localhost` / `127.0.0.1`). Serve the frontend over **HTTPS** (e.g., Netlify, Vercel, or local HTTPS reverse proxy).
- **Camera blocked on Netlify / Static hosts**: Confirm `netlify.toml` and `frontend/public/_headers` include `Permissions-Policy: camera=(self)` (not `camera=()`).
- **Permission denied / blocked**: Clear site permissions in Chrome/Safari address bar -> **Camera -> Allow**, then tap **Retry Camera**.
- **Camera busy (`NotReadableError`)**: Close other apps or browser tabs using the camera before retrying.
- **No rear camera / Android WebView camera issues**: The web scanner requests `facingMode: { ideal: 'environment' }` with `<video playsinline muted>`, and in the native Capacitor Android app (`/scan` detects `Capacitor.isNativePlatform()`), it uses `@capacitor-mlkit/barcode-scanning` directly instead of WebView `getUserMedia`.
- **Always-available fallbacks**: Customers can use **Upload QR Image** (`Html5Qrcode.scanFile`) or **Enter QR link / code manually**; only app URLs (`/c/:cafeId/menu`, `/s/:stallId`, `/fc/:foodCourtId`) are accepted.

---

## Payment Settlement Note (Razorpay Route Gap)

Online checkout currently collects payments into a single merchant Razorpay account (`RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`), while tracking per-stall net totals, online incentives, and counter-vs-online splits cleanly in `orders` (`orders.fc_order_id`, `orders.online_discount_amount`, `GET /stall/today`, and `GET /foodcourt/manage/reports`). Automated **direct payout / split settlement to individual food court stall bank accounts** is not wired yet and requires **Razorpay Route** (creating linked accounts per stall and passing `transfers` on Razorpay order creation) or manual periodic payout reconciliation from food court reports.

---

## Seeded Demo Credentials (`backend/seed.py`)

| Portal / Role | Email | Password | Tenant / Scope |
| :--- | :--- | :--- | :--- |
| **Platform Super Admin** (`admin` / `super_admin`) | `admin@platform.local` | `Admin@123` | `/superadmin/login` (Global platform) |
| **Food Court Manager** (`food_court_manager`) | `fcmanager@metrofc.local` | `FcManager@123` | `/foodcourt/manage/login` (**Metro Spice Food Court**, `fc/1`) |
| **Cafe Owner** (`owner`) | `owner@brewhaven.local` | `Owner@123` | `/owner/login` (**Brew Haven Cafe**, `c/1/menu`) |
| **Cafe Manager** (`manager`) | `manager@brewhaven.local` | `Manager@123` | `/manager/login` (**Brew Haven Cafe**) |
| **Cafe Kitchen Staff** (`staff`) | `staff@brewhaven.local` | `Staff@123` | `/kitchen/login` (**Brew Haven Cafe**) |
| **Food Court Stall Owners (10 stalls)** (`owner`, `outlet_type='stall'`) | `stall1@metrofc.local` .. `stall10@metrofc.local` | `Stall@123` | `/stall/login` -> `/stall/console` (`s/2` .. `s/11`) |
| **Food Court Stall Kitchen Staff** (`staff`) | `kitchen1@metrofc.local` .. `kitchen10@metrofc.local` | `Staff@123` | `/stall/login` -> `/stall/console` |
| **Food Court Stall Counter Staff (stalls 1,2,4,6,7,9)** (`staff`) | `counter1@metrofc.local`, `counter2@metrofc.local`, `counter4@metrofc.local`, `counter6@metrofc.local`, `counter7@metrofc.local`, `counter9@metrofc.local` | `Staff@123` | `/stall/login` -> `/stall/console` |
