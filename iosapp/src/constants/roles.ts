import type { Cafe, StaffRole, User } from '@/types/api';

export type AppPortal = 'kitchen' | 'stall' | 'manager' | 'owner';

export interface PortalMeta {
  id: AppPortal;
  title: string;
  badge: string;
  subtitle: string;
  homeHref: '/(kitchen)' | '/(stall)' | '/(manager)' | '/(owner)';
}

export const PORTAL_META: Record<AppPortal, PortalMeta> = {
  kitchen: {
    id: 'kitchen',
    title: 'Kitchen Display',
    badge: 'Kitchen Staff',
    subtitle: 'Live prep tickets, status updates & out-of-stock toggles',
    homeHref: '/(kitchen)',
  },
  stall: {
    id: 'stall',
    title: 'Stall Console',
    badge: 'Food Court Stall',
    subtitle: 'Orders queue, counter payment & pickup token verification',
    homeHref: '/(stall)',
  },
  manager: {
    id: 'manager',
    title: 'Manager Portal',
    badge: 'Cafe Manager',
    subtitle: 'Shift overview, live orders & full menu management',
    homeHref: '/(manager)',
  },
  owner: {
    id: 'owner',
    title: 'Owner Portal',
    badge: 'Cafe Owner',
    subtitle: 'Reports, team management & remote cafe monitoring',
    homeHref: '/(owner)',
  },
};

export function isStallCafe(cafe?: Cafe | null): boolean {
  if (!cafe) return false;
  return cafe.outlet_type === 'stall' || cafe.food_court_id !== null;
}

export function isSupportedStaffRole(role?: string | null): role is StaffRole {
  return role === 'owner' || role === 'manager' || role === 'staff';
}

/**
 * Resolve the single BiteByte v1 screen group for a signed-in user + cafe.
 * Returns null for unsupported roles (platform admin, food_court_manager).
 */
export function resolvePortalForUser(
  user?: User | null,
  cafe?: Cafe | null,
): AppPortal | null {
  if (!user || !isSupportedStaffRole(user.role)) {
    return null;
  }
  if (isStallCafe(cafe)) {
    return 'stall';
  }
  if (user.role === 'staff') return 'kitchen';
  if (user.role === 'manager') return 'manager';
  return 'owner';
}

export function getHomeHrefForPortal(portal: AppPortal): PortalMeta['homeHref'] {
  return PORTAL_META[portal].homeHref;
}

export function getApiPrefixForUser(
  user?: User | null,
  cafe?: Cafe | null,
): '/stall' | '/owner' | '/manager' {
  if (isStallCafe(cafe)) return '/stall';
  if (user?.role === 'owner') return '/owner';
  return '/manager';
}
