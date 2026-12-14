/**
 * Portal identifiers and role/storage helpers for strict multi-portal isolation.
 */

export const PORTAL_CONFIG = {
  superadmin: {
    id: 'superadmin',
    label: 'Super Admin Console',
    storageKey: 'cafe_auth_superadmin',
    storageType: 'session',
    loginRoute: '/superadmin/login',
    homeRoute: '/superadmin',
    loginEndpoint: '/superadmin/login',
    allowedRoles: ['admin'],
  },
  owner: {
    id: 'owner',
    label: 'Owner Portal',
    storageKey: 'cafe_auth_owner',
    storageType: 'local',
    loginRoute: '/owner/login',
    homeRoute: '/owner',
    loginEndpoint: '/owner/login',
    allowedRoles: ['owner'],
  },
  manager: {
    id: 'manager',
    label: 'Manager Portal',
    storageKey: 'cafe_auth_manager',
    storageType: 'local',
    loginRoute: '/manager/login',
    homeRoute: '/manager',
    loginEndpoint: '/manager/login',
    allowedRoles: ['manager', 'owner'],
  },
  stall: {
    id: 'stall',
    label: 'Stall Console',
    storageKey: 'cafe_auth_stall',
    storageType: 'local',
    loginRoute: '/stall/login',
    homeRoute: '/stall/console',
    loginEndpoint: '/stall/login',
    allowedRoles: ['owner', 'manager', 'staff'],
    requireStall: true,
  },
  fc_manager: {
    id: 'fc_manager',
    label: 'Food Court Manager Portal',
    storageKey: 'cafe_auth_fc_manager',
    storageType: 'local',
    loginRoute: '/foodcourt/manage/login',
    homeRoute: '/foodcourt/manage',
    loginEndpoint: '/foodcourt/manage/login',
    allowedRoles: ['food_court_manager', 'admin'],
  },
  kitchen: {
    id: 'kitchen',
    label: 'Kitchen Display',
    storageKey: 'cafe_auth_kitchen',
    storageType: 'local',
    loginRoute: '/kitchen/login',
    homeRoute: '/kitchen',
    loginEndpoint: '/manager/login',
    allowedRoles: ['staff', 'manager', 'owner'],
  },
}

export const ALL_PORTAL_IDS = Object.keys(PORTAL_CONFIG)

export function isStallCafe(cafe) {
  if (!cafe) return false
  return cafe.outlet_type === 'stall' || Boolean(cafe.food_court_id)
}

/**
 * Determine portal key from URL pathname, or null on public/shared routes.
 */
export function getPortalForPath(pathname = '/') {
  if (!pathname) return null
  if (pathname === '/superadmin' || pathname.startsWith('/superadmin/')) return 'superadmin'
  if (pathname === '/owner' || pathname.startsWith('/owner/')) return 'owner'
  if (pathname === '/manager' || pathname.startsWith('/manager/')) return 'manager'
  if (pathname === '/stall' || pathname.startsWith('/stall/')) return 'stall'
  if (pathname === '/foodcourt/manage' || pathname.startsWith('/foodcourt/manage/')) {
    return 'fc_manager'
  }
  if (pathname === '/kitchen/login') return 'kitchen'
  if (pathname === '/kitchen' || pathname.startsWith('/kitchen/')) return 'kitchen'
  return null
}

export function getPortalConfig(portal) {
  return (portal && PORTAL_CONFIG[portal]) || null
}

export function getStorageKeyForPortal(portal) {
  return getPortalConfig(portal)?.storageKey || 'cafe_auth_owner'
}

export function isSessionStoragePortal(portal) {
  return getPortalConfig(portal)?.storageType === 'session'
}

export function getLoginRouteForPortal(portal) {
  return getPortalConfig(portal)?.loginRoute || '/login'
}

export function getLoginEndpointForPortal(portal) {
  return getPortalConfig(portal)?.loginEndpoint || '/auth/login'
}

export function isUserAllowedForPortal(portal, user, cafe = null) {
  const cfg = getPortalConfig(portal)
  if (!cfg || !user?.role) return false
  if (!cfg.allowedRoles.includes(user.role)) return false
  if (cfg.requireStall && !isStallCafe(cafe)) return false
  return true
}

/**
 * Map a freshly logged-in user/cafe to its primary portal ID.
 * Redirect-by-role uses this ONLY immediately after login.
 */
export function getPortalForRole(role, cafe = null) {
  const stall = isStallCafe(cafe)
  if (role === 'admin') return 'superadmin'
  if (role === 'food_court_manager') return 'fc_manager'
  if (stall && (role === 'owner' || role === 'manager' || role === 'staff')) return 'stall'
  if (role === 'owner') return 'owner'
  if (role === 'manager') return 'manager'
  if (role === 'staff') return 'kitchen'
  return 'owner'
}

/**
 * Determine default landing route immediately after login for a given user role.
 */
export function getHomeRouteForRole(role, cafe = null) {
  const stall = isStallCafe(cafe)
  switch (role) {
    case 'admin':
      return '/superadmin'
    case 'food_court_manager':
      return '/foodcourt/manage'
    case 'owner':
      return stall ? '/stall/console' : '/owner'
    case 'manager':
      return stall ? '/stall/console' : '/manager'
    case 'staff':
      return stall ? '/stall/console' : '/kitchen'
    default:
      return '/login'
  }
}

/**
 * Determine the backend API route prefix matching the logged-in user's role.
 */
export function getApiPrefixForRole(role, cafe = null) {
  if (role === 'admin') return '/superadmin'
  if (role === 'food_court_manager') return '/foodcourt/manage'
  if (isStallCafe(cafe)) return '/stall'
  if (role === 'owner') return '/owner'
  return '/manager'
}
