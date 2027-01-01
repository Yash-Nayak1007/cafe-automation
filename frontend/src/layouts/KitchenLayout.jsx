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
    <div className="min-h-screen flex flex-col bg-[var(--surface-bg)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-30 border-b border-[var(--surface-border)] bg-[var(--surface-card)] px-4 sm:px-6 py-3 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 items-center justify-center rounded-[10px] bg-[var(--bb-primary)] text-white shrink-0">
              <ChefHat className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold truncate">
                  {cafe?.name || 'Kitchen Display'}
                </h1>
                <Badge tone="accent">Kitchen Live</Badge>
              </div>
              <p className="text-xs text-[var(--text-muted)] truncate">
                Signed in as {user?.name} ({user?.role})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canReturnToPortal && (
              <Link
                to={portalRoute}
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-card)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-bg)] min-h-[40px] transition-colors"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to {user.role === 'owner' ? 'Owner' : 'Manager'}
              </Link>
            )}
            <Link
              to="/change-password"
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-card)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-bg)] min-h-[40px] transition-colors"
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
