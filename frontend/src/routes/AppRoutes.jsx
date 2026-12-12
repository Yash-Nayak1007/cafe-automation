import { Link, Navigate, Route, Routes } from 'react-router-dom'
import { Button } from '../components'
import { KitchenLayout } from '../layouts/KitchenLayout'
import { ManagerLayout } from '../layouts/ManagerLayout'
import { OwnerLayout } from '../layouts/OwnerLayout'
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
import { KitchenBoardPage } from '../pages/kitchen/KitchenBoardPage'
import { ManagerDiscountsPage } from '../pages/manager/ManagerDiscountsPage'
import { ManagerMenuPage } from '../pages/manager/ManagerMenuPage'
import { ManagerOrdersPage } from '../pages/manager/ManagerOrdersPage'
import { ManagerSettingsPage } from '../pages/manager/ManagerSettingsPage'
import { ManagerShiftSummaryPage } from '../pages/manager/ManagerShiftSummaryPage'
import { ManagerStaffPage } from '../pages/manager/ManagerStaffPage'
import { OwnerDashboardPage } from '../pages/owner/OwnerDashboardPage'
import { OwnerDiscountsPage } from '../pages/owner/OwnerDiscountsPage'
import { OwnerMenuPage } from '../pages/owner/OwnerMenuPage'
import { OwnerOrdersPage } from '../pages/owner/OwnerOrdersPage'
import { OwnerSettingsPage } from '../pages/owner/OwnerSettingsPage'
import { OwnerStaffPage } from '../pages/owner/OwnerStaffPage'
import { ProtectedRoute } from './ProtectedRoute'

function NotFoundPage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#fcf9f4] dark:bg-[#16100c] text-[#27160c] dark:text-[#f6efe4] p-6 text-center space-y-4">
      <p className="text-5xl font-black text-[#9c4a11]">404</p>
      <h1 className="text-2xl font-bold">Page not found</h1>
      <p className="text-sm text-[#6d472c] dark:text-[#d6c2b0] max-w-md">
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
      <Route path="/login" element={<LoginPage />} />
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

      {/* Authenticated Shared Routes */}
      <Route element={<ProtectedRoute allowedRoles={['owner', 'manager', 'staff']} />}>
        <Route path="/change-password" element={<ChangePasswordPage />} />
        <Route element={<KitchenLayout />}>
          <Route path="/kitchen" element={<KitchenBoardPage />} />
        </Route>
      </Route>

      {/* Manager Dashboard */}
      <Route element={<ProtectedRoute allowedRoles={['manager', 'owner']} />}>
        <Route path="/manager" element={<ManagerLayout />}>
          <Route index element={<ManagerShiftSummaryPage />} />
          <Route path="orders" element={<ManagerOrdersPage />} />
          <Route path="menu" element={<ManagerMenuPage />} />
          <Route path="discounts" element={<ManagerDiscountsPage />} />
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
          <Route path="staff" element={<OwnerStaffPage />} />
          <Route path="settings" element={<OwnerSettingsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
