import { Link, Navigate, Route, Routes } from 'react-router-dom'
import { Button } from '../components'
import { FoodCourtManagerLayout } from '../layouts/FoodCourtManagerLayout'
import { KitchenLayout } from '../layouts/KitchenLayout'
import { ManagerLayout } from '../layouts/ManagerLayout'
import { OwnerLayout } from '../layouts/OwnerLayout'
import { SuperAdminLayout } from '../layouts/SuperAdminLayout'
import { ChangePasswordPage } from '../pages/auth/ChangePasswordPage'
import { LoginPage } from '../pages/auth/LoginPage'
import { RegisterCafePage } from '../pages/auth/RegisterCafePage'
import { BillPage } from '../pages/customer/BillPage'
import { CafeDirectoryPage } from '../pages/customer/CafeDirectoryPage'
import { CustomerCheckoutPage } from '../pages/customer/CustomerCheckoutPage'
import { CustomerMenuPage } from '../pages/customer/CustomerMenuPage'
import { CustomerRouteShell } from '../pages/customer/CustomerRouteShell'
import { OrderLookupPage } from '../pages/customer/OrderLookupPage'
import { OrderTrackingPage } from '../pages/customer/OrderTrackingPage'
import { ScanQrPage } from '../pages/customer/ScanQrPage'
import { FoodCourtBillPage } from '../pages/foodcourt/FoodCourtBillPage'
import { FoodCourtCheckoutPage } from '../pages/foodcourt/FoodCourtCheckoutPage'
import { FoodCourtDisplayPage } from '../pages/foodcourt/FoodCourtDisplayPage'
import { FoodCourtMenuPage } from '../pages/foodcourt/FoodCourtMenuPage'
import { FoodCourtOrderLookupPage } from '../pages/foodcourt/FoodCourtOrderLookupPage'
import { FoodCourtOrderTrackingPage } from '../pages/foodcourt/FoodCourtOrderTrackingPage'
import { FoodCourtRouteShell } from '../pages/foodcourt/FoodCourtRouteShell'
import { FcManagerDashboardPage } from '../pages/foodcourt/manage/FcManagerDashboardPage'
import { FcManagerOrdersPage } from '../pages/foodcourt/manage/FcManagerOrdersPage'
import { FcManagerQrPage } from '../pages/foodcourt/manage/FcManagerQrPage'
import { FcManagerReportsPage } from '../pages/foodcourt/manage/FcManagerReportsPage'
import { FcManagerSettingsPage } from '../pages/foodcourt/manage/FcManagerSettingsPage'
import { FcManagerStallsPage } from '../pages/foodcourt/manage/FcManagerStallsPage'
import { KitchenBoardPage } from '../pages/kitchen/KitchenBoardPage'
import { ManagerDiscountsPage } from '../pages/manager/ManagerDiscountsPage'
import { ManagerMenuPage } from '../pages/manager/ManagerMenuPage'
import { ManagerOrdersPage } from '../pages/manager/ManagerOrdersPage'
import { ManagerQrPage } from '../pages/manager/ManagerQrPage'
import { ManagerSettingsPage } from '../pages/manager/ManagerSettingsPage'
import { ManagerShiftSummaryPage } from '../pages/manager/ManagerShiftSummaryPage'
import { ManagerStaffPage } from '../pages/manager/ManagerStaffPage'
import { OwnerBillingPage } from '../pages/owner/OwnerBillingPage'
import { OwnerDashboardPage } from '../pages/owner/OwnerDashboardPage'
import { OwnerDiscountsPage } from '../pages/owner/OwnerDiscountsPage'
import { OwnerMenuPage } from '../pages/owner/OwnerMenuPage'
import { OwnerOrdersPage } from '../pages/owner/OwnerOrdersPage'
import { OwnerQrPage } from '../pages/owner/OwnerQrPage'
import { OwnerSettingsPage } from '../pages/owner/OwnerSettingsPage'
import { OwnerStaffPage } from '../pages/owner/OwnerStaffPage'
import { StallConsolePage } from '../pages/stall/StallConsolePage'
import { SuperAdminBillingPage } from '../pages/superadmin/SuperAdminBillingPage'
import { SuperAdminCafesPage } from '../pages/superadmin/SuperAdminCafesPage'
import { SuperAdminDashboardPage } from '../pages/superadmin/SuperAdminDashboardPage'
import { SuperAdminFoodCourtsPage } from '../pages/superadmin/SuperAdminFoodCourtsPage'
import { SuperAdminSystemPage } from '../pages/superadmin/SuperAdminSystemPage'
import { SuperAdminUsersSecurityPage } from '../pages/superadmin/SuperAdminUsersSecurityPage'
import { ProtectedRoute } from './ProtectedRoute'

function NotFoundPage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[var(--surface-bg)] text-[var(--text-primary)] p-6 text-center space-y-4">
      <p className="text-5xl font-extrabold text-[var(--bb-primary)]">404</p>
      <h1 className="text-2xl font-bold">Page not found</h1>
      <p className="text-sm text-[var(--text-secondary)] max-w-md">
        The cafe link or dashboard page you requested does not exist.
      </p>
      <div className="flex gap-3">
        <Link to="/">
          <Button>Cafe Directory</Button>
        </Link>
        <Link to="/login">
          <Button variant="outline">Staff Login</Button>
        </Link>
      </div>
    </div>
  )
}

export function AppRoutes() {
  return (
    <Routes>
      {/* Public Customer & Auth Routes */}
      <Route path="/" element={<CafeDirectoryPage />} />
      <Route path="/scan" element={<ScanQrPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/superadmin/login" element={<LoginPage portal="superadmin" />} />
      <Route path="/owner/login" element={<LoginPage portal="owner" />} />
      <Route path="/manager/login" element={<LoginPage portal="manager" />} />
      <Route path="/stall/login" element={<LoginPage portal="stall" />} />
      <Route path="/foodcourt/manage/login" element={<LoginPage portal="fc_manager" />} />
      <Route path="/kitchen/login" element={<LoginPage portal="kitchen" />} />
      <Route path="/register" element={<RegisterCafePage />} />

      {/* Customer QR Ordering Flow */}
      <Route path="/c/:cafeId" element={<CustomerRouteShell />}>
        <Route index element={<Navigate to="menu" replace />} />
        <Route path="menu" element={<CustomerMenuPage />} />
        <Route path="checkout" element={<CustomerCheckoutPage />} />
        <Route path="orders" element={<OrderLookupPage />} />
        <Route path="orders/:orderId" element={<OrderTrackingPage />} />
        <Route path="orders/:orderId/bill" element={<BillPage />} />
      </Route>

      {/* Per-Stall Customer QR Ordering Flow */}
      <Route path="/s/:stallId" element={<CustomerRouteShell />}>
        <Route index element={<CustomerMenuPage />} />
        <Route path="menu" element={<CustomerMenuPage />} />
        <Route path="checkout" element={<CustomerCheckoutPage />} />
        <Route path="orders" element={<OrderLookupPage />} />
        <Route path="orders/:orderId" element={<OrderTrackingPage />} />
        <Route path="orders/:orderId/bill" element={<BillPage />} />
      </Route>

      {/* Public Food Court TV Now Ready Display */}
      <Route path="/fc/:foodCourtId/display" element={<FoodCourtDisplayPage />} />

      {/* Food Court Customer QR Ordering Flow */}
      <Route path="/fc/:foodCourtId" element={<FoodCourtRouteShell />}>
        <Route index element={<FoodCourtMenuPage />} />
        <Route path="checkout" element={<FoodCourtCheckoutPage />} />
        <Route path="orders" element={<FoodCourtOrderLookupPage />} />
        <Route path="orders/:fcOrderId" element={<FoodCourtOrderTrackingPage />} />
        <Route path="orders/:fcOrderId/bill" element={<FoodCourtBillPage />} />
      </Route>

      {/* Authenticated Shared Routes */}
      <Route
        element={
          <ProtectedRoute
            allowedRoles={['owner', 'manager', 'staff', 'food_court_manager', 'admin']}
          />
        }
      >
        <Route path="/change-password" element={<ChangePasswordPage />} />
      </Route>

      <Route element={<ProtectedRoute allowedRoles={['owner', 'manager', 'staff']} />}>
        <Route path="/stall/console" element={<StallConsolePage />} />
      </Route>

      <Route element={<ProtectedRoute allowedRoles={['owner', 'manager', 'staff']} />}>
        <Route element={<KitchenLayout />}>
          <Route path="/kitchen" element={<KitchenBoardPage />} />
        </Route>
      </Route>

      {/* Food Court Manager Portal */}
      <Route element={<ProtectedRoute allowedRoles={['food_court_manager', 'admin']} />}>
        <Route path="/foodcourt/manage" element={<FoodCourtManagerLayout />}>
          <Route index element={<FcManagerDashboardPage />} />
          <Route path="stalls" element={<FcManagerStallsPage />} />
          <Route path="orders" element={<FcManagerOrdersPage />} />
          <Route path="reports" element={<FcManagerReportsPage />} />
          <Route path="qr" element={<FcManagerQrPage />} />
          <Route path="settings" element={<FcManagerSettingsPage />} />
        </Route>
      </Route>

      {/* Manager Dashboard */}
      <Route element={<ProtectedRoute allowedRoles={['manager', 'owner']} />}>
        <Route path="/manager" element={<ManagerLayout />}>
          <Route index element={<ManagerShiftSummaryPage />} />
          <Route path="orders" element={<ManagerOrdersPage />} />
          <Route path="menu" element={<ManagerMenuPage />} />
          <Route path="discounts" element={<ManagerDiscountsPage />} />
          <Route path="qr" element={<ManagerQrPage />} />
          <Route path="staff" element={<ManagerStaffPage />} />
          <Route path="settings" element={<ManagerSettingsPage />} />
        </Route>
      </Route>

      {/* Owner Portal */}
      <Route element={<ProtectedRoute allowedRoles={['owner']} />}>
        <Route path="/owner" element={<OwnerLayout />}>
          <Route index element={<OwnerDashboardPage />} />
          <Route path="orders" element={<OwnerOrdersPage />} />
          <Route path="menu" element={<OwnerMenuPage />} />
          <Route path="discounts" element={<OwnerDiscountsPage />} />
          <Route path="qr" element={<OwnerQrPage />} />
          <Route path="staff" element={<OwnerStaffPage />} />
          <Route path="billing" element={<OwnerBillingPage />} />
          <Route path="settings" element={<OwnerSettingsPage />} />
        </Route>
      </Route>

      {/* Super Admin Console */}
      <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
        <Route path="/superadmin" element={<SuperAdminLayout />}>
          <Route index element={<SuperAdminDashboardPage />} />
          <Route path="cafes" element={<SuperAdminCafesPage />} />
          <Route path="food-courts" element={<SuperAdminFoodCourtsPage />} />
          <Route path="billing" element={<SuperAdminBillingPage />} />
          <Route path="security" element={<SuperAdminUsersSecurityPage />} />
          <Route path="system" element={<SuperAdminSystemPage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
