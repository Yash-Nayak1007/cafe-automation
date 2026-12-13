/**
 * Determine default landing route after login for a given user role.
 */
export function getHomeRouteForRole(role) {
  switch (role) {
    case 'admin':
      return '/superadmin'
    case 'food_court_manager':
      return '/foodcourt/manage'
    case 'owner':
      return '/owner'
    case 'manager':
      return '/manager'
    case 'staff':
      return '/kitchen'
    default:
      return '/login'
  }
}

/**
 * Determine the backend API route prefix matching the logged-in user's role.
 * Staff accounts share /manager endpoints permitted for staff.
 */
export function getApiPrefixForRole(role) {
  if (role === 'owner') return '/owner'
  if (role === 'admin') return '/superadmin'
  if (role === 'food_court_manager') return '/foodcourt/manage'
  return '/manager'
}
