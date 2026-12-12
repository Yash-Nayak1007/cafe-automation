import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { Skeleton } from '../components'
import { useAuthStore } from '../store/authStore'
import { getHomeRouteForRole } from '../utils/roleRouting'

export function ProtectedRoute({ allowedRoles }) {
  const location = useLocation()
  const { token, user, isHydrating } = useAuthStore()

  if (isHydrating) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#fcf9f4] dark:bg-[#16100c] p-6">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-6">
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-3/4" />
        </div>
      </div>
    )
  }

  if (!token || !user) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={getHomeRouteForRole(user.role)} replace />
  }

  return <Outlet />
}
