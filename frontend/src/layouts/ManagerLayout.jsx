import {
  ChefHat,
  ClipboardList,
  LayoutDashboard,
  QrCode,
  Settings,
  ShoppingBag,
  Tag,
  Users,
  UtensilsCrossed,
} from 'lucide-react'
import { StaffSidebarShell } from './StaffSidebarShell'

const MANAGER_NAV_ITEMS = [
  { to: '/manager', label: 'Shift Summary', icon: LayoutDashboard, end: true },
  { to: '/manager/orders', label: 'Orders', icon: ShoppingBag },
  { to: '/kitchen', label: 'Kitchen Board', icon: ChefHat },
  { to: '/manager/menu', label: 'Menu & Add-ons', icon: UtensilsCrossed },
  { to: '/manager/discounts', label: 'Discounts', icon: Tag },
  { to: '/manager/qr', label: 'Table QR Codes', icon: QrCode },
  { to: '/manager/staff', label: 'Staff Roster', icon: Users },
  { to: '/manager/settings', label: 'Cafe & Account', icon: Settings },
]

export function ManagerLayout() {
  return <StaffSidebarShell title="Manager Portal" navItems={MANAGER_NAV_ITEMS} />
}

export { ClipboardList }
