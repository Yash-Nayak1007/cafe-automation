import { useState } from 'react'
import { Coffee, KeyRound, LogOut, Menu, X } from 'lucide-react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { Badge, Button, ThemeToggle } from '../components'
import { useAuthStore } from '../store/authStore'

export function StaffSidebarShell({ title, navItems }) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const navigate = useNavigate()
  const { user, cafe, logout } = useAuthStore()

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const navContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-2">
          <Link
            to={navItems[0]?.to || '/'}
            className="flex items-center gap-2.5 min-w-0"
            onClick={() => setSidebarOpen(false)}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#9c4a11] text-white shrink-0">
              <Coffee className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="font-bold text-sm text-[#27160c] dark:text-[#f6efe4] truncate">
                {cafe?.name || 'Cafe Portal'}
              </p>
              <p className="text-xs text-[#845a3a] dark:text-[#bc9e82] truncate">{title}</p>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden rounded-lg p-1.5 text-[#6d472c] dark:text-[#d6c2b0]"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1" aria-label="Portal navigation">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors min-h-[42px] ${
                    isActive
                      ? 'bg-[#9c4a11] text-white shadow-xs dark:bg-[#b85d19]'
                      : 'text-[#553520] hover:bg-[#f6efe4] dark:text-[#ebdcca] dark:hover:bg-[#2d2119]'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            )
          })}
        </nav>
      </div>

      <div className="space-y-3 pt-4 border-t border-[#e5d5c1] dark:border-[#433227]">
        <div className="rounded-xl bg-[#f6efe4] dark:bg-[#2d2119] p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-[#27160c] dark:text-[#f6efe4] truncate">
              {user?.name || 'Team Member'}
            </p>
            <Badge tone="accent">{user?.role || 'staff'}</Badge>
          </div>
          <p className="mt-0.5 text-xs text-[#6d472c] dark:text-[#d6c2b0] truncate">
            {user?.email}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/change-password"
            onClick={() => setSidebarOpen(false)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#dbc2a3] dark:border-[#433227] px-3 py-2 text-xs font-semibold text-[#553520] dark:text-[#f6efe4] hover:bg-[#f6efe4] dark:hover:bg-[#2d2119] min-h-[40px]"
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            Password
          </Link>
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
    </div>
  )

  return (
    <div className="min-h-screen flex bg-[#fcf9f4] dark:bg-[#16100c] text-[#27160c] dark:text-[#f6efe4]">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-68 shrink-0 border-r border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] sticky top-0 h-screen overflow-y-auto">
        {navContent}
      </aside>

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden bg-black/55 backdrop-blur-[1px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSidebarOpen(false)
          }}
        >
          <aside className="w-72 max-w-[85vw] h-full bg-white dark:bg-[#221913] border-r border-[#e5d5c1] dark:border-[#433227] shadow-2xl overflow-y-auto">
            {navContent}
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[#e5d5c1] dark:border-[#433227] bg-white/90 dark:bg-[#221913]/90 backdrop-blur-md px-4 sm:px-6 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden rounded-xl border border-[#dbc2a3] dark:border-[#433227] p-2 text-[#553520] dark:text-[#f6efe4] min-h-[40px] min-w-[40px] cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="text-sm font-bold truncate">{cafe?.name || title}</p>
              <p className="text-xs text-[#845a3a] dark:text-[#bc9e82] truncate">
                {cafe?.currency || 'INR'} • Tax {cafe?.tax_percent ?? 0}%
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {cafe?.cafe_id && (
              <Link
                to={`/c/${cafe.cafe_id}/menu`}
                target="_blank"
                rel="noreferrer"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-[#dbc2a3] dark:border-[#433227] px-3 py-2 text-xs font-semibold text-[#553520] dark:text-[#ebdcca] hover:bg-[#f6efe4] dark:hover:bg-[#2d2119] min-h-[40px]"
              >
                Public QR Menu
              </Link>
            )}
            <ThemeToggle />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
