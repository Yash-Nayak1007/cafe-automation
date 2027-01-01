import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Bell,
  ChevronDown,
  Coffee,
  ExternalLink,
  Headphones,
  Info,
  KeyRound,
  LogOut,
  Menu,
  QrCode,
  Search,
  ShoppingCart,
  X,
} from 'lucide-react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { authApi, ownerApi } from '../api'
import { Badge, Button, Modal, ThemeToggle } from '../components'
import { ImpersonationBanner } from '../components/ImpersonationBanner'
import { useAuthStore } from '../store/authStore'
import { getLoginRouteForPortal } from '../utils/roleRouting'
import { StaffShellContext } from './StaffShellContext'

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'BB'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export function StaffSidebarShell({ title, navItems }) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [searchState, setSearchState] = useState({ path: '', query: '' })
  const [placeholderState, setPlaceholderState] = useState({
    path: '',
    text: 'Search anything...',
  })
  const [posCartState, setPosCartState] = useState({ path: '', count: null })

  const [announcements, setAnnouncements] = useState([])
  const [dismissedIds, setDismissedIds] = useState([])
  const [subWarning, setSubWarning] = useState(null)

  const searchInputRef = useRef(null)
  const notifContainerRef = useRef(null)
  const location = useLocation()
  const navigate = useNavigate()
  const { activePortal, token, user, cafe, foodCourt, isImpersonating, exitImpersonation, logout } =
    useAuthStore()

  const searchQuery = searchState.path === location.pathname ? searchState.query : ''
  const searchPlaceholder =
    placeholderState.path === location.pathname ? placeholderState.text : 'Search anything...'
  const posCartCount = posCartState.path === location.pathname ? posCartState.count : null

  const setSearchQuery = useCallback(
    (nextQuery) => {
      setSearchState({ path: location.pathname, query: nextQuery })
    },
    [location.pathname],
  )

  const setSearchPlaceholder = useCallback(
    (nextText) => {
      setPlaceholderState({ path: location.pathname, text: nextText || 'Search anything...' })
    },
    [location.pathname],
  )

  const setPosCartCount = useCallback(
    (count) => {
      setPosCartState({ path: location.pathname, count })
    },
    [location.pathname],
  )

  // Keyboard shortcut Cmd/Ctrl + K to focus global top search
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // Close notifications dropdown on outside click
  useEffect(() => {
    if (!notifOpen) return undefined
    const handleClickOutside = (e) => {
      if (notifContainerRef.current && !notifContainerRef.current.contains(e.target)) {
        setNotifOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [notifOpen])

  useEffect(() => {
    if (!token) return undefined
    let active = true
    Promise.resolve().then(async () => {
      try {
        const res = await authApi.getAnnouncements()
        if (active) setAnnouncements(res.announcements || [])
      } catch {
        // Ignore announcement fetch failures
      }
      if (user?.role === 'owner' || user?.role === 'manager') {
        try {
          const subRes = await ownerApi.getSubscription()
          if (active) setSubWarning(subRes || null)
        } catch {
          // Ignore subscription fetch errors
        }
      } else if (active) {
        setSubWarning(null)
      }
    })
    return () => {
      active = false
    }
  }, [token, user?.role, user?.cafe_id])

  const visibleAnnouncements = announcements.filter((a) => {
    if (dismissedIds.includes(a.announcement_id)) return false
    if (a.target_audience === 'all' || a.target_audience === 'staff') return true
    if (a.target_audience === 'cafes') return Boolean(user?.cafe_id)
    if (a.target_audience === 'food_courts') {
      return Boolean(user?.food_court_id) || user?.role === 'food_court_manager'
    }
    return true
  })

  const workspaceName =
    foodCourt?.name ||
    cafe?.name ||
    (user?.role === 'admin' ? 'Platform Admin' : 'Bite Byte Cafe')

  const firstName = (user?.name || 'Team').trim().split(/\s+/)[0]
  const notificationCount = visibleAnnouncements.length + (subWarning?.is_read_only ? 1 : 0)

  const handleLogout = () => {
    if (isImpersonating) {
      const hasSuperAdmin = exitImpersonation()
      navigate(hasSuperAdmin ? '/superadmin/cafes' : '/superadmin/login', { replace: true })
      return
    }
    const loginRoute = getLoginRouteForPortal(activePortal)
    logout(activePortal)
    navigate(loginRoute, { replace: true })
  }

  const shellContextValue = useMemo(
    () => ({
      searchQuery,
      setSearchQuery,
      searchPlaceholder,
      setSearchPlaceholder,
      posCartCount,
      setPosCartCount,
    }),
    [searchQuery, setSearchQuery, searchPlaceholder, setSearchPlaceholder, posCartCount, setPosCartCount],
  )

  const navContent = (
    <div className="flex h-full flex-col justify-between px-4 py-5 text-white select-none">
      <div className="space-y-6">
        {/* Bite Byte Brand Header */}
        <div className="flex items-center justify-between gap-2 px-1">
          <Link
            to={navItems[0]?.to || '/'}
            className="flex items-center gap-2.5 min-w-0"
            onClick={() => setSidebarOpen(false)}
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-white/18 border border-white/20 text-white shrink-0">
              <Coffee className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="font-bold text-lg tracking-tight leading-none text-white truncate">
                Bite Byte
              </p>
              <p className="mt-1 text-[11px] text-white/75 truncate">
                {workspaceName !== 'Bite Byte Cafe' ? workspaceName : 'bitebyte.in'}
              </p>
            </div>
          </Link>

          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden rounded-[10px] p-1.5 text-white/85 hover:bg-white/15 cursor-pointer"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Role-scoped Navigation */}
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
                  `flex items-center gap-3 rounded-[10px] px-3.5 py-2.5 text-sm transition-colors min-h-[42px] ${
                    isActive
                      ? 'bg-white text-[#2A9D9F] font-semibold shadow-xs'
                      : 'text-white/90 hover:bg-white/12 hover:text-white font-medium'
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

      {/* Bottom Help Box + User Profile */}
      <div className="space-y-3 pt-4">
        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          className="w-full flex items-center gap-3 rounded-[12px] bg-white/12 hover:bg-white/18 border border-white/15 px-3.5 py-3 text-left transition-colors cursor-pointer"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 shrink-0">
            <Headphones className="h-4 w-4 text-white" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white">Need Help?</p>
            <p className="text-[11px] text-white/75 truncate">Contact support</p>
          </div>
        </button>

        <div className="rounded-[12px] bg-white/12 border border-white/15 p-2.5 space-y-2">
          <button
            type="button"
            onClick={() => setProfileMenuOpen((v) => !v)}
            className="w-full flex items-center justify-between gap-2.5 text-left cursor-pointer"
            aria-expanded={profileMenuOpen}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#2A9D9F] text-xs font-bold shrink-0">
                {getInitials(user?.name || 'Bite Byte')}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">
                  {user?.name || 'Team Member'}
                </p>
                <p className="text-[11px] text-white/75 capitalize truncate">
                  {user?.platform_role || user?.role || 'staff'}
                </p>
              </div>
            </div>
            <ChevronDown
              className={`h-4 w-4 text-white/80 shrink-0 transition-transform ${
                profileMenuOpen ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {profileMenuOpen && (
            <div className="pt-2 border-t border-white/15 flex flex-col gap-1">
              <Link
                to="/change-password"
                onClick={() => setSidebarOpen(false)}
                className="inline-flex items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-xs font-medium text-white/95 hover:bg-white/15"
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                Change Password
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-xs font-medium text-white/95 hover:bg-white/15 text-left cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Logout
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )

  return (
    <StaffShellContext.Provider value={shellContextValue}>
      <div className="min-h-screen flex bg-[var(--surface-bg)] text-[var(--text-primary)]">
        {/* Desktop Teal Sidebar */}
        <aside className="no-print hidden lg:block w-60 xl:w-64 shrink-0 bg-[#2A9D9F] sticky top-0 h-screen overflow-y-auto shadow-sm">
          {navContent}
        </aside>

        {/* Mobile Drawer Sidebar */}
        {sidebarOpen && (
          <div
            className="no-print fixed inset-0 z-50 flex lg:hidden bg-slate-900/50 backdrop-blur-[1px]"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSidebarOpen(false)
            }}
          >
            <aside className="w-68 max-w-[85vw] h-full bg-[#2A9D9F] shadow-2xl overflow-y-auto">
              {navContent}
            </aside>
          </div>
        )}

        <div className="flex-1 flex flex-col min-w-0">
          {/* Top Bar */}
          <header className="no-print sticky top-0 z-30 border-b border-[var(--surface-border)] bg-[var(--surface-card)]/95 backdrop-blur-md px-4 sm:px-6 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  aria-label="Open navigation menu"
                  className="lg:hidden rounded-[10px] border border-[var(--surface-border)] p-2 text-[var(--text-primary)] hover:bg-[var(--surface-muted)] min-h-[38px] min-w-[38px] cursor-pointer"
                >
                  <Menu className="h-5 w-5" />
                </button>
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-bold text-[var(--text-primary)] truncate">
                    Welcome back, {firstName}!
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] truncate">
                    {cafe
                      ? `Here's what's happening at ${cafe.name} today • Tax ${cafe.tax_percent ?? 0}%`
                      : foodCourt
                        ? `Here's what's happening at ${foodCourt.name} today`
                        : title}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 sm:gap-2.5 flex-1 sm:flex-initial justify-end">
                {/* Global Search */}
                <div className="relative hidden md:flex items-center w-60 lg:w-72">
                  <Search
                    className="h-4 w-4 text-[var(--text-muted)] absolute left-3 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={searchPlaceholder}
                    aria-label="Search dashboard"
                    className="w-full rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-bg)] pl-9 pr-12 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--bb-primary)] focus:bg-[var(--surface-card)]"
                  />
                  <kbd className="pointer-events-none absolute right-2.5 rounded-md border border-[var(--surface-border)] bg-[var(--surface-card)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                    ⌘K
                  </kbd>
                </div>

                {/* Notifications */}
                <div ref={notifContainerRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setNotifOpen((v) => !v)}
                    aria-label="Notifications"
                    aria-expanded={notifOpen}
                    className="relative inline-flex items-center justify-center rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] min-h-[38px] min-w-[38px] cursor-pointer"
                  >
                    <Bell className="h-4 w-4" aria-hidden="true" />
                    {notificationCount > 0 && (
                      <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--bb-primary)] px-1 text-[10px] font-bold text-white">
                        {notificationCount}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] shadow-[var(--shadow-elevated)] p-3 space-y-2.5 z-50">
                      <div className="flex items-center justify-between border-b border-[var(--surface-border)] pb-2">
                        <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                          Notifications ({notificationCount})
                        </p>
                        <button
                          type="button"
                          onClick={() => setNotifOpen(false)}
                          className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          Close
                        </button>
                      </div>

                      {notificationCount === 0 ? (
                        <p className="py-4 text-center text-xs text-[var(--text-secondary)]">
                          No new alerts or announcements.
                        </p>
                      ) : (
                        <div className="space-y-2 max-h-64 overflow-y-auto">
                          {subWarning?.is_read_only && (
                            <div className="rounded-[10px] border border-[#fecaca] bg-[#fef2f2] p-2.5 text-xs text-[#991b1b]">
                              <p className="font-bold">Subscription Read-Only</p>
                              <p className="mt-0.5">
                                Status: {subWarning.subscription?.status || 'expired'}
                              </p>
                            </div>
                          )}
                          {visibleAnnouncements.map((ann) => (
                            <div
                              key={ann.announcement_id}
                              className="rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-bg)] p-2.5 text-xs"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p className="font-semibold text-[var(--text-primary)]">
                                  {ann.title}
                                </p>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDismissedIds((prev) => [...prev, ann.announcement_id])
                                  }
                                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                  aria-label="Dismiss notification"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <p className="mt-0.5 text-[var(--text-secondary)]">{ann.message}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {posCartCount !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      document
                        .getElementById('pos-current-sale')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                    }}
                    aria-label={`Current sale (${posCartCount} items)`}
                    className="relative inline-flex items-center justify-center rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] min-h-[38px] min-w-[38px] cursor-pointer"
                  >
                    <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                    {posCartCount > 0 && (
                      <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--bb-primary)] px-1 text-[10px] font-bold text-white">
                        {posCartCount}
                      </span>
                    )}
                  </button>
                )}

                {cafe?.cafe_id && (
                  <Link
                    to={cafe.outlet_type === 'stall' ? `/s/${cafe.cafe_id}` : `/c/${cafe.cafe_id}/menu`}
                    target="_blank"
                    rel="noreferrer"
                    className="hidden sm:inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-card)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-muted)] min-h-[38px]"
                  >
                    <QrCode className="h-3.5 w-3.5 text-[var(--bb-primary)]" aria-hidden="true" />
                    {cafe.outlet_type === 'stall' ? 'Stall QR' : 'QR Menu'}
                  </Link>
                )}

                {!cafe?.cafe_id && foodCourt?.food_court_id && (
                  <>
                    <Link
                      to={`/fc/${foodCourt.food_court_id}/display`}
                      target="_blank"
                      rel="noreferrer"
                      className="hidden sm:inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-card)] px-3 py-2 text-xs font-semibold text-[#16a34a] hover:bg-[var(--surface-muted)] min-h-[38px]"
                    >
                      Now Ready TV
                    </Link>
                    <Link
                      to={`/fc/${foodCourt.food_court_id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="hidden sm:inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-card)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-muted)] min-h-[38px]"
                    >
                      Food Court QR
                    </Link>
                  </>
                )}

                <ThemeToggle />
              </div>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-5">
            <ImpersonationBanner />

            {subWarning?.is_read_only && (
              <div className="no-print flex items-start gap-2.5 rounded-[var(--radius-card)] border border-[#fecaca] bg-[#fee2e2] dark:bg-[#3b1518] dark:border-[#7f1d1d] px-4 py-3 text-sm text-[#991b1b] dark:text-[#fca5a5]">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <p>
                  <strong>Subscription Read-Only Mode:</strong> Your cafe subscription is{' '}
                  <strong>{subWarning.subscription?.status || 'expired'}</strong>. Existing QR menu
                  ordering remains active, while menu/staff/discount edits are paused until renewal.
                </p>
              </div>
            )}

            {visibleAnnouncements.map((ann) => {
              const isCritical = ann.severity === 'critical'
              const isWarning = ann.severity === 'warning'
              return (
                <div
                  key={ann.announcement_id}
                  className={`no-print flex items-start justify-between gap-3 rounded-[var(--radius-card)] border px-4 py-3 text-sm ${
                    isCritical
                      ? 'border-[#fecaca] bg-[#fee2e2] text-[#991b1b] dark:bg-[#3b1518] dark:border-[#7f1d1d] dark:text-[#fca5a5]'
                      : isWarning
                        ? 'border-[#fde68a] bg-[#fef3c7] text-[#92400e] dark:bg-[#33240c] dark:border-[#78350f] dark:text-[#fcd34d]'
                        : 'border-[var(--bb-primary-border)] bg-[var(--bb-primary-soft)] text-[var(--bb-primary-active)] dark:text-[#6bd0d2]'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {isCritical || isWarning ? (
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    ) : (
                      <Info className="h-4 w-4 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <p className="font-bold">{ann.title}</p>
                      <p className="text-xs opacity-90">{ann.message}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Dismiss announcement"
                    onClick={() => setDismissedIds((prev) => [...prev, ann.announcement_id])}
                    className="rounded-[8px] p-1 hover:bg-black/10 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )
            })}

            <Outlet />
          </main>
        </div>
      </div>

      {/* Help & Account Modal */}
      <Modal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="Bite Byte Support"
        description="bitebyte.in — Cafe Operations & POS Suite"
        size="sm"
        footer={
          <Button variant="primary" onClick={() => setHelpOpen(false)}>
            Got it
          </Button>
        }
      >
        <div className="space-y-4 text-sm">
          <div className="rounded-[var(--radius-control)] border border-[var(--surface-border)] bg-[var(--surface-bg)] p-3.5 space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Active Workspace
            </p>
            <p className="font-bold text-[var(--text-primary)]">{workspaceName}</p>
            <p className="text-xs text-[var(--text-secondary)]">
              Signed in as {user?.email || 'staff'} ({user?.role})
            </p>
          </div>

          <div className="space-y-2 text-xs text-[var(--text-secondary)]">
            <p>
              Use the top search bar (<kbd className="font-mono font-semibold">⌘K</kbd>) to filter
              menu items on the POS register.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Link to="/change-password" onClick={() => setHelpOpen(false)}>
                <Button size="sm" variant="outline" leftIcon={<KeyRound className="h-3.5 w-3.5" />}>
                  Change Password
                </Button>
              </Link>
              {cafe?.cafe_id && (
                <Link
                  to={cafe.outlet_type === 'stall' ? `/s/${cafe.cafe_id}` : `/c/${cafe.cafe_id}/menu`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Button
                    size="sm"
                    variant="secondary"
                    rightIcon={<ExternalLink className="h-3.5 w-3.5" />}
                  >
                    Open Public Menu
                  </Button>
                </Link>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[var(--surface-border)]">
            <span className="text-xs text-[var(--text-secondary)]">Session Controls</span>
            <Badge tone="accent">{title}</Badge>
          </div>
        </div>
      </Modal>
    </StaffShellContext.Provider>
  )
}
