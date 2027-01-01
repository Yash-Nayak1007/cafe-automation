import { useEffect } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { Skeleton } from '../components'
import { resolvePortalForPath, useAuthStore } from '../store/authStore'
import {
  getLoginRouteForPortal,
  getPortalForPath,
  isUserAllowedForPortal,
} from '../utils/roleRouting'

export function ProtectedRoute({ allowedRoles }) {
  const location = useLocation()
  const { activePortal, token, user, cafe, isHydrating, logout } = useAuthStore()

  const pathPortal = getPortalForPath(location.pathname)
  const effectivePortal = resolvePortalForPath(location.pathname) || activePortal
  const loginRoute = pathPortal ? getLoginRouteForPortal(pathPortal) : '/login'

  const roleMismatch =
    Boolean(token && user) &&
    ((allowedRoles && !allowedRoles.includes(user.role)) ||
      (pathPortal && !isUserAllowedForPortal(pathPortal, user, cafe)))

  useEffect(() => {
    if (roleMismatch && !isHydrating) {
      logout(effectivePortal)
    }
  }, [roleMismatch, isHydrating, logout, effectivePortal])

  if (isHydrating || (pathPortal && activePortal !== effectivePortal)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--surface-bg)] p-6">
        <div className="w-full max-w-md space-y-4 rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-6 shadow-[var(--shadow-card)]">
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-3/4" />
        </div>
      </div>
    )
  }

  if (!token || !user || roleMismatch) {
    // NEVER redirect to another portal's home on stale/mismatched role: always redirect to THIS portal's login.
    return <Navigate to={loginRoute} replace state={{ from: location }} />
  }

  return <Outlet />
}
