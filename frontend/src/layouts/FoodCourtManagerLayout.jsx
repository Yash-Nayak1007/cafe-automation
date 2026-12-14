import {
  BarChart3,
  LayoutDashboard,
  QrCode,
  Settings,
  ShoppingBag,
  Store,
} from 'lucide-react'
import { StaffSidebarShell } from './StaffSidebarShell'

const FC_MANAGER_NAV_ITEMS = [
  { to: '/foodcourt/manage', label: 'Food Court Overview', icon: LayoutDashboard, end: true },
  { to: '/foodcourt/manage/stalls', label: 'Stalls Directory', icon: Store },
  { to: '/foodcourt/manage/orders', label: 'Live All-Stall Orders', icon: ShoppingBag },
  { to: '/foodcourt/manage/reports', label: 'Reports & CSV', icon: BarChart3 },
  { to: '/foodcourt/manage/qr', label: 'Table QR Codes', icon: QrCode },
  { to: '/foodcourt/manage/settings', label: 'Profile Settings', icon: Settings },
]

export function FoodCourtManagerLayout() {
  return <StaffSidebarShell title="Food Court Portal" navItems={FC_MANAGER_NAV_ITEMS} />
}

