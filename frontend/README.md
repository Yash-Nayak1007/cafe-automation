# Cafe Automation System — Frontend

Multi-tenant React + Vite frontend for the **Cafe Automation System**, built directly against the Flask REST backend without mock data.

## Tech Stack

- **React 19 + Vite**
- **React Router DOM** (role-based protected routes & QR table deep links)
- **Axios** (single instance with JWT attachment + single-retry `/auth/refresh` 401 interceptor)
- **Tailwind CSS v4** (warm coffee/oat-cream theme with light & dark mode toggle)
- **Zustand** (auth, cart, and theme state)
- **Recharts** (owner dashboard charts)
- **react-hot-toast** (action feedback & kitchen new-order notifications)
- **html2canvas + jsPDF** (printable bill & PDF invoice download)
- **qrcode.react + html5-qrcode** (table/food-court QR code generation, printing, and in-app camera QR scanning)

---

## Setup & Run Steps

### 1. Configure Environment Variables

Copy `.env.example` to `.env`:

```bash
cd frontend
cp .env.example .env
```

`.env` variables:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | `http://localhost:5000` | Base URL of the running Flask backend API (CORS enabled for `http://localhost:5173`) |

### 2. Install Dependencies

```bash
npm install
```

### 3. Run Development Server

```bash
npm run dev
```

Open `http://localhost:5173`.

### 4. Tests, Production Build, Lint & Capacitor Android

```bash
npm test
npm run lint
npm run build
npx cap sync android
```

Key mobile & PWA configuration:
- **Camera Scanner (`/scan`)**: Netlify `netlify.toml` and `public/_headers` configure `Permissions-Policy: camera=(self)`. Android uses `@capacitor-mlkit/barcode-scanning` (`CAMERA` permission in `android/app/src/main/AndroidManifest.xml`); Web uses HTTPS `getUserMedia` + `html5-qrcode` + file upload + manual link entry.
- **Ready Alerts (`public/sw.js`)**: Supports VAPID Web Push, in-page 5-second polling buzzer + vibration, and Capacitor `@capacitor/push-notifications` + `@capacitor/local-notifications`. On iOS Safari, Web Push requires adding the site to the Home Screen first.

---

## Role-Based Interfaces & Routes

| Interface | Routes | Allowed Roles |
| :--- | :--- | :--- |
| **Customer (Public Cafe)** | `/`, `/scan`, `/c/:cafeId/menu?table=<no>`, `/c/:cafeId/checkout`, `/c/:cafeId/orders`, `/c/:cafeId/orders/:orderId`, `/c/:cafeId/orders/:orderId/bill` | Public (no login) |
| **Customer (Public Food Court & Stall)** | `/s/:stallId/*` (per-stall menu/checkout/tracking/bill), `/fc/:foodCourtId?table=<no>`, `/fc/:foodCourtId/checkout`, `/fc/:foodCourtId/orders`, `/fc/:foodCourtId/orders/:fcOrderId`, `/fc/:foodCourtId/orders/:fcOrderId/bill`, `/fc/:foodCourtId/display` (TV ready board) | Public (no login) |
| **Authentication & Portal Logins** | `/login`, `/superadmin/login`, `/owner/login`, `/manager/login`, `/stall/login`, `/foodcourt/manage/login`, `/kitchen/login`, `/register`, `/change-password` | Portal-isolated login & password routes |
| **Stall Console** | `/stall/console` | `owner`, `staff` (`cafe.outlet_type === 'stall'`) |
| **Kitchen Display** | `/kitchen` | `staff`, `manager`, `owner` |
| **Manager Dashboard** | `/manager`, `/manager/orders`, `/manager/menu`, `/manager/discounts`, `/manager/qr`, `/manager/staff`, `/manager/settings` | `manager`, `owner` |
| **Owner Portal** | `/owner`, `/owner/orders`, `/owner/menu`, `/owner/discounts`, `/owner/qr`, `/owner/staff`, `/owner/settings` | `owner` |
| **Food Court Manager Portal** | `/foodcourt/manage`, `/foodcourt/manage/stalls`, `/foodcourt/manage/orders`, `/foodcourt/manage/reports`, `/foodcourt/manage/qr`, `/foodcourt/manage/settings` | `food_court_manager`, `admin` |
| **Super Admin Console** | `/superadmin`, `/superadmin/cafes`, `/superadmin/food-courts`, `/superadmin/billing`, `/superadmin/security`, `/superadmin/system` | `admin` (`super_admin`, `billing_admin`, `support_admin`) |

---

## Endpoints Used Per Page

### Auth Pages
- `LoginPage` (`/login`): `POST /auth/login`
- `RegisterCafePage` (`/register`): `POST /auth/register`
- `ChangePasswordPage` (`/change-password`): `POST /auth/change-password`
- `AppBootstrap` & Axios 401 interceptor: `GET /auth/me`, `POST /auth/refresh`

### Customer Interface
- `CafeDirectoryPage` (`/`): `GET /customer/cafes`
- `CustomerRouteShell` (`/c/:cafeId/*`): `GET /customer/cafes/:cafeId`
- `CustomerMenuPage` (`/c/:cafeId/menu`): `GET /customer/cafes/:cafeId/menu`, `GET /customer/cafes/:cafeId/items/:itemId`, `POST /customer/cafes/:cafeId/orders/quote`
- `CartDrawer`: `POST /customer/cafes/:cafeId/orders/quote`
- `CustomerCheckoutPage` (`/c/:cafeId/checkout`): `POST /customer/cafes/:cafeId/orders/quote`, `POST /customer/cafes/:cafeId/orders` *(plus optional backend Razorpay gateway extension in `src/services/paymentService.js`: `POST /customer/cafes/:cafeId/payments/razorpay/order`, `POST /customer/cafes/:cafeId/payments/razorpay/verify`)*
- `OrderLookupPage` (`/c/:cafeId/orders`): `GET /customer/cafes/:cafeId/orders`, `GET /customer/cafes/:cafeId/orders/:orderId`
- `OrderTrackingPage` (`/c/:cafeId/orders/:orderId`): `GET /customer/cafes/:cafeId/orders/:orderId`, `POST /customer/cafes/:cafeId/orders/:orderId/cancel`
- `BillPage` (`/c/:cafeId/orders/:orderId/bill`): `GET /customer/cafes/:cafeId`, `GET /customer/cafes/:cafeId/orders/:orderId`

### Kitchen Display (`/kitchen`)
- `KitchenBoardPage`: `GET /manager/orders/queue`, `PATCH /:prefix/orders/:orderId/status`, `POST /:prefix/orders/:orderId/cancel`
- `QuickStockDrawer`: `GET /:prefix/menu-items`, `PATCH /:prefix/menu-items/:itemId/availability`, `GET /:prefix/addon-groups`, `PATCH /:prefix/addons/:addonId/availability` *(where `:prefix` is `/owner` for owners or `/manager` for managers/staff)*

### Manager Dashboard (`/manager/*`)
- `ManagerShiftSummaryPage`: `GET /manager/shift-summary`, `GET /manager/orders/:orderId`, `PATCH /manager/menu-items/:itemId/availability`, `PATCH /manager/addons/:addonId/availability`
- `ManagerOrdersPage`: `GET /manager/orders`, `PATCH /manager/orders/:orderId`, `PATCH /manager/orders/:orderId/status`, `PATCH /manager/orders/:orderId/payment`, `POST /manager/orders/:orderId/cancel`
- `ManagerMenuPage`: `GET/POST/PATCH/DELETE /manager/categories`, `PATCH /manager/categories/reorder`, `GET/POST/PATCH/DELETE /manager/menu-items`, `PATCH /manager/menu-items/:itemId/availability`, `GET/POST/PATCH/DELETE /manager/menu-items/:itemId/variants`, `GET/POST/PATCH/DELETE /manager/addon-groups`, `POST/PATCH/DELETE /manager/addon-groups/:groupId/addons` & `/manager/addons/:addonId`, `PATCH /manager/addons/:addonId/availability`, `PUT /manager/menu-items/:itemId/addon-groups`
- `ManagerDiscountsPage`: `GET /manager/discounts`, `POST /manager/discounts`, `PATCH /manager/discounts/:discountId` *(no delete)*
- `ManagerStaffPage`: `GET /manager/staff`, `PATCH /manager/staff/:userId/active` *(staff role only)*
- `ManagerSettingsPage`: `GET /manager/cafe`

### Owner Portal (`/owner/*`)
- `OwnerDashboardPage`: `GET /owner/dashboard`, `GET /owner/analytics/top-items`, `GET /owner/orders`, `GET /manager/orders/queue`
- `OwnerOrdersPage`: `GET /owner/orders`, `PATCH /owner/orders/:orderId`, `PATCH /owner/orders/:orderId/status`, `PATCH /owner/orders/:orderId/payment`, `POST /owner/orders/:orderId/cancel`
- `OwnerMenuPage`: All shared menu endpoints under `/owner/*`
- `OwnerDiscountsPage`: `GET /owner/discounts`, `POST /owner/discounts`, `PATCH /owner/discounts/:discountId`, `DELETE /owner/discounts/:discountId`
- `OwnerStaffPage`: `GET /owner/staff`, `POST /owner/staff`, `PATCH /owner/staff/:userId`, `DELETE /owner/staff/:userId`
- `OwnerSettingsPage`: `GET /owner/cafe`, `PATCH /owner/cafe`
- `OwnerQrPage` & `ManagerQrPage`: `GET/POST/PATCH/DELETE /:prefix/tables`, `POST /:prefix/tables/bulk`

### Food Court Customer (`/fc/:foodCourtId/*`), Stall Customer (`/s/:stallId/*`), Stall Console (`/stall/console`) & QR Scanner (`/scan`)
- `ScanQrPage` (`/scan`): Native `@capacitor-mlkit/barcode-scanning` on Android (`Capacitor.isNativePlatform()`), web HTTPS pre-flight + `getUserMedia` permission handling + `html5-qrcode` fallback (`facingMode: { ideal: 'environment' }`, `<video playsinline muted>`, StrictMode cleanup), QR image upload, and manual URL/code entry validating `/c/...`, `/s/...`, and `/fc/...` routes.
- `StallCustomer` (`/s/:stallId/*`): Reuses `CustomerMenuPage`, `CustomerCheckoutPage`, `OrderLookupPage`, `OrderTrackingPage`, and `BillPage` with online payment benefits preselected (`Pay online (UPI/Card)`), server incentive savings, optional table field, persistent `"Pay now online"` counter button, `"Explore other stalls"` link to `/fc/:foodCourtId`, token + 4-digit pickup code, Web Push (`public/sw.js`), Capacitor push/local fallback, and 5s-polling looping buzzer (`OrderReadyAlertControls`).
- `StallConsolePage` (`/stall/console`): Single-page 5-tab console (`Orders`, `Handover`, `Menu`, `Today`, `Staff`) via `/stall/*` endpoints (`GET /stall/orders/queue`, `POST /stall/orders/verify-pickup`, `PATCH /stall/orders/<id>/handover`, `GET /stall/today`, `GET /stall/qr`, `GET /stall/qr/png`, `GET/POST/PATCH/DELETE /stall/staff`).
- `FoodCourtDisplayPage` (`/fc/:foodCourtId/display`): Full-screen public TV board polling `GET /foodcourt/:id/display` for ready tokens per stall with sound alert on new entries.
- **Session Isolation**: Auth sessions use per-portal keys (`sessionStorage` for `cafe_auth_superadmin` & `cafe_auth_impersonation`, `localStorage` for `cafe_auth_owner`, `cafe_auth_manager`, `cafe_auth_stall`, `cafe_auth_fc_manager`, `cafe_auth_kitchen`), validating `GET /auth/me` role against the active route prefix on every reload and isolating cross-tab `storage` events.
- `FoodCourtMenuPage`, `FoodCourtCheckoutPage`, `FoodCourtOrderLookupPage`, `FoodCourtOrderTrackingPage`, `FoodCourtBillPage`: `foodCourtApi` (`GET /foodcourt`, `GET /foodcourt/:id`, `GET /foodcourt/:id/menu`, `POST /foodcourt/:id/orders/quote`, `POST /foodcourt/:id/orders`, `POST /foodcourt/:id/payments/razorpay/*`, `GET /foodcourt/:id/orders*`, `POST .../cancel`)

### Food Court Manager (`/foodcourt/manage/*`)
- `FcManagerDashboardPage`, `FcManagerStallsPage`, `FcManagerOrdersPage`, `FcManagerReportsPage`, `FcManagerQrPage`, `FcManagerSettingsPage`: `foodCourtApi` management endpoints (`/foodcourt/manage/*`) and `qrApi`

### Super Admin Console (`/superadmin/*`)
- `SuperAdminDashboardPage`, `SuperAdminCafesPage`, `SuperAdminFoodCourtsPage`, `SuperAdminBillingPage`, `SuperAdminUsersSecurityPage`, `SuperAdminSystemPage`: `superAdminApi` (`/superadmin/*`) with role-gated sidebar navigation and audited owner impersonation

---

## API Gaps Noted

1. **Online Payment Gateway (Core API Spec)**: Core documented endpoints do not include payment gateway order creation or verification routes. The Checkout payment gateway step displays a `"Pending Backend"` indicator behind `src/services/paymentService.js`. When the backend exposes the optional Razorpay extension routes (`/customer/cafes/:cafeId/payments/razorpay/order` and `/verify`) with live Razorpay test credentials (`RAZORPAY_MOCK_MODE=false`), `paymentService` integrates Checkout.js; in mock mode or when unconfigured, it explicitly remains `"Pending Backend"` without faking payment signatures.
2. **Owner Revenue Trend Time-Series**: There is no dedicated `/owner/analytics/revenue-trend` endpoint. `OwnerDashboardPage` aggregates daily non-cancelled revenue directly from real order records fetched via `GET /owner/orders`.
3. **Auth Refresh Token Semantics**: `POST /auth/refresh` expects a currently valid Bearer `access_token` rather than a separate long-lived `refresh_token`. If an access token has already expired, `/auth/refresh` returns `401` and the Axios interceptor logs the user out and redirects to `/login`.
