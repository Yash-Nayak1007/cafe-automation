import {
  ChefHat,
  CreditCard,
  LayoutDashboard,
  QrCode,
  Settings,
  ShoppingBag,
  Tag,
  Users,
  UtensilsCrossed,
} from 'lucide-react'
import { StaffSidebarShell } from './StaffSidebarShell'

const OWNER_NAV_ITEMS = [
  { to: '/owner', label: 'POS Dashboard', icon: LayoutDashboard, end: true },
  { to: '/owner/orders', label: 'Orders & Live Feed', icon: ShoppingBag },
  { to: '/kitchen', label: 'Kitchen Board', icon: ChefHat },
  { to: '/owner/menu', label: 'Menu & Add-ons', icon: UtensilsCrossed },
  { to: '/owner/discounts', label: 'Discounts', icon: Tag },
  { to: '/owner/qr', label: 'Table QR Codes', icon: QrCode },
  { to: '/owner/staff', label: 'Staff & Roles', icon: Users },
  { to: '/owner/billing', label: 'Billing & Plan', icon: CreditCard },
  { to: '/owner/settings', label: 'Cafe Settings', icon: Settings },
]

export function OwnerLayout() {
  return <StaffSidebarShell title="Owner Portal" navItems={OWNER_NAV_ITEMS} />
}
