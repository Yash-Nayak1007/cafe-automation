import {
  BarChart3,
  ChefHat,
  QrCode,
  Settings,
  ShoppingBag,
  Tag,
  Users,
  UtensilsCrossed,
} from 'lucide-react'
import { StaffSidebarShell } from './StaffSidebarShell'

const OWNER_NAV_ITEMS = [
  { to: '/owner', label: 'Owner Dashboard', icon: BarChart3, end: true },
  { to: '/owner/orders', label: 'Orders & Live Feed', icon: ShoppingBag },
  { to: '/kitchen', label: 'Kitchen Board', icon: ChefHat },
  { to: '/owner/menu', label: 'Menu & Add-ons', icon: UtensilsCrossed },
  { to: '/owner/discounts', label: 'Discounts', icon: Tag },
  { to: '/owner/qr', label: 'Table QR Codes', icon: QrCode },
  { to: '/owner/staff', label: 'Staff & Roles', icon: Users },
  { to: '/owner/settings', label: 'Cafe Settings', icon: Settings },
]

export function OwnerLayout() {
  return <StaffSidebarShell title="Owner Portal" navItems={OWNER_NAV_ITEMS} />
}
