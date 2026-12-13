import {
  BarChart3,
  Building2,
  CreditCard,
  Settings,
  Shield,
  Store,
  UtensilsCrossed,
} from 'lucide-react'
import { useAuthStore } from '../store/authStore'
import { StaffSidebarShell } from './StaffSidebarShell'

const ALL_SUPER_ADMIN_NAV = [
  {
    to: '/superadmin',
    label: 'Platform Analytics',
    icon: BarChart3,
    end: true,
    roles: ['super_admin', 'billing_admin', 'support_admin'],
  },
  {
    to: '/superadmin/cafes',
    label: 'Cafes & Tenants',
    icon: Store,
    roles: ['super_admin', 'billing_admin', 'support_admin'],
  },
  {
    to: '/superadmin/food-courts',
    label: 'Food Courts',
    icon: UtensilsCrossed,
    roles: ['super_admin', 'support_admin'],
  },
  {
    to: '/superadmin/billing',
    label: 'Plans & Billing',
    icon: CreditCard,
    roles: ['super_admin', 'billing_admin'],
  },
  {
    to: '/superadmin/security',
    label: 'Users & Audit Logs',
    icon: Shield,
    roles: ['super_admin', 'support_admin'],
  },
  {
    to: '/superadmin/system',
    label: 'System & Support',
    icon: Settings,
    roles: ['super_admin', 'support_admin'],
  },
]

export function SuperAdminLayout() {
  const platformRole = useAuthStore((s) => s.user?.platform_role || 'super_admin')
  const visibleNavItems = ALL_SUPER_ADMIN_NAV.filter((item) => item.roles.includes(platformRole))
  return <StaffSidebarShell title="Super Admin Console" navItems={visibleNavItems} />
}

export { Building2 }

