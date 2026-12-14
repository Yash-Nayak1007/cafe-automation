import { ArrowLeft, ChefHat, KeyRound, LogOut } from 'lucide-react'
import { Link, Outlet, useNavigate } from 'react-router-dom'
import { Badge, Button, ThemeToggle } from '../components'
import { ImpersonationBanner } from '../components/ImpersonationBanner'
import { useAuthStore } from '../store/authStore'
import { getHomeRouteForRole, getLoginRouteForPortal } from '../utils/roleRouting'

export function KitchenLayout() {
  const navigate = useNavigate()
  const { activePortal, user, cafe, logout, isImpersonating, exitImpersonation } = useAuthStore()

  const canReturnToPortal = user?.role === 'owner' || user?.role === 'manager'
  const portalRoute = getHomeRouteForRole(user?.role, cafe)

  const handleLogout = () => {
    if (isImpersonating) {
      const hasSuperAdmin = exitImpersonation()
      navigate(hasSuperAdmin ? '/superadmin/cafes' : '/superadmin/login', { replace: true })
      return
    }
    const targetLogin = getLoginRouteForPortal(activePortal)
    logout(activePortal)
    navigate(targetLogin, { replace: true })
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f6efe4] dark:bg-[#120d0a] text-[#27160c] dark:text-[#f6efe4]">
      <header className="sticky top-0 z-30 border-b border-[#dbc2a3] dark:border-[#3d2d23] bg-white dark:bg-[#1d1510] px-4 sm:px-6 py-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#9c4a11] text-white shrink-0">
              <ChefHat className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold truncate">
                  {cafe?.name || 'Kitchen Display'}
                </h1>
                <Badge tone="accent">Kitchen Live</Badge>
              </div>
              <p className="text-xs text-[#6d472c] dark:text-[#bc9e82] truncate">
                Signed in as {user?.name} ({user?.role})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canReturnToPortal && (
              <Link
                to={portalRoute}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#dbc2a3] dark:border-[#433227] px-3 py-2 text-xs font-semibold text-[#553520] dark:text-[#f6efe4] hover:bg-[#f6efe4] dark:hover:bg-[#2d2119] min-h-[40px]"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to {user.role === 'owner' ? 'Owner' : 'Manager'}
              </Link>
            )}
            <Link
              to="/change-password"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#dbc2a3] dark:border-[#433227] px-3 py-2 text-xs font-semibold text-[#553520] dark:text-[#f6efe4] hover:bg-[#f6efe4] dark:hover:bg-[#2d2119] min-h-[40px]"
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Password</span>
            </Link>
            <ThemeToggle />
            <Button
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              leftIcon={<LogOut className="h-4 w-4" />}
              className="text-[#b91c1c] dark:text-[#fca5a5]"
            >
              Logout
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 p-4 sm:p-6 space-y-4">
        <ImpersonationBanner />
        <Outlet />
      </main>
    </div>
  )
}
