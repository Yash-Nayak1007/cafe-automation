import { useState } from 'react'
import {
  BarChart3,
  ChefHat,
  CreditCard,
  KeyRound,
  LogOut,
  QrCode,
  ShieldCheck,
  Store,
  Users,
  UtensilsCrossed,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { Link, useNavigate } from 'react-router-dom'
import { stallApi } from '../../api'
import { Badge, Button, ThemeToggle } from '../../components'
import { ImpersonationBanner } from '../../components/ImpersonationBanner'
import { StallHandoverTab } from '../../components/stall/StallHandoverTab'
import { StallMenuTab } from '../../components/stall/StallMenuTab'
import { StallOrdersTab } from '../../components/stall/StallOrdersTab'
import { StallStaffTab } from '../../components/stall/StallStaffTab'
import { StallTodayTab } from '../../components/stall/StallTodayTab'
import { OwnerBillingPage } from '../owner/OwnerBillingPage'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { useAuthStore } from '../../store/authStore'
import { parseApiError } from '../../utils/apiErrors'
import { getLoginRouteForPortal } from '../../utils/roleRouting'

export function StallConsolePage() {
  const navigate = useNavigate()
  const {
    activePortal,
    user,
    cafe,
    updateCafe,
    logout,
    isImpersonating,
    exitImpersonation,
  } = useAuthStore()

  useDocumentTitle(cafe?.name ? `${cafe.name} — Stall Console` : 'Stall Console')

  const isOwner = user?.role === 'owner'
  const canEditMenu = user?.role === 'owner' || user?.role === 'manager'

  const [activeTab, setActiveTab] = useState('orders')
  const [handoverToken, setHandoverToken] = useState('')
  const [togglingOpen, setTogglingOpen] = useState(false)

  const tabs = [
    { id: 'orders', label: 'Orders', icon: ChefHat },
    { id: 'handover', label: 'Handover', icon: ShieldCheck },
    { id: 'menu', label: 'Menu', icon: UtensilsCrossed },
    { id: 'today', label: 'Today', icon: BarChart3 },
    ...(isOwner
      ? [
          { id: 'staff', label: 'Staff', icon: Users },
          { id: 'billing', label: 'Billing', icon: CreditCard },
        ]
      : []),
  ]

  const handleToggleOpen = async () => {
    if (!canEditMenu || !cafe) return
    setTogglingOpen(true)
    try {
      const res = await stallApi.updateCafe({ is_open: !cafe.is_open })
      updateCafe(res.cafe)
      toast.success(res.cafe.is_open ? 'Stall is now Open' : 'Stall marked Closed')
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to update stall status').message)
    } finally {
      setTogglingOpen(false)
    }
  }

  const handleLogout = () => {
    if (isImpersonating) {
      const hasSuperAdmin = exitImpersonation()
      navigate(hasSuperAdmin ? '/superadmin/cafes' : '/superadmin/login', { replace: true })
      return
    }
    const targetLogin = getLoginRouteForPortal(activePortal || 'stall')
    logout(activePortal || 'stall')
    navigate(targetLogin, { replace: true })
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--surface-bg)] text-[var(--text-primary)]">
      <header className="no-print sticky top-0 z-30 border-b border-[var(--surface-border)] bg-[var(--surface-card)]/95 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {cafe?.logo_url ? (
                <img
                  src={cafe.logo_url}
                  alt={cafe.name}
                  className="h-11 w-11 rounded-[10px] object-cover border border-[var(--surface-border)] shrink-0"
                />
              ) : (
                <div className="flex h-11 w-11 items-center justify-center rounded-[10px] bg-[var(--bb-primary)] text-white shrink-0">
                  <Store className="h-6 w-6" aria-hidden="true" />
                </div>
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-base sm:text-lg font-bold truncate">
                    {cafe?.name || 'Stall Console'}
                  </h1>
                  <Badge tone="accent">Prefix {cafe?.token_prefix || 'A'}</Badge>
                  <Badge tone={cafe?.is_open !== false ? 'success' : 'danger'} dot>
                    {cafe?.is_open !== false ? 'Open' : 'Closed'}
                  </Badge>
                </div>
                <p className="text-xs text-[var(--text-muted)] truncate">
                  {user?.name} ({user?.role}) • Single-Page Stall Console
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canEditMenu && cafe && (
                <Button
                  size="sm"
                  variant={cafe.is_open !== false ? 'outline' : 'success'}
                  loading={togglingOpen}
                  onClick={handleToggleOpen}
                >
                  {cafe.is_open !== false ? 'Close Stall' : 'Open Stall'}
                </Button>
              )}
              {cafe?.cafe_id && (
                <Link
                  to={`/s/${cafe.cafe_id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-card)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-bg)] min-h-[38px] transition-colors"
                >
                  <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Stall Page</span>
                </Link>
              )}
              <Link
                to="/change-password"
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-card)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-bg)] min-h-[38px] transition-colors"
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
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

          <nav className="flex flex-wrap gap-2" aria-label="Stall Console Tabs">
            {tabs.map((tab) => {
              const Icon = tab.icon
              const isActive = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 rounded-[10px] px-4 py-2.5 text-sm font-semibold min-h-[44px] cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-[var(--bb-primary)] text-white shadow-xs'
                      : 'bg-[var(--surface-card)] text-[var(--text-secondary)] hover:bg-[var(--bb-primary-soft)] hover:text-[var(--bb-primary)] border border-[var(--surface-border)]'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {tab.label}
                </button>
              )
            })}
          </nav>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 py-5 space-y-4">
        <ImpersonationBanner />

        {activeTab === 'orders' && (
          <StallOrdersTab
            stall={cafe}
            onOpenHandover={(order) => {
              setHandoverToken(order?.token_label || `#${order?.order_id}`)
              setActiveTab('handover')
            }}
          />
        )}

        {activeTab === 'handover' && (
          <StallHandoverTab
            key={handoverToken || 'handover'}
            stall={cafe}
            initialTokenLabel={handoverToken}
            onCompleted={() => setActiveTab('orders')}
          />
        )}

        {activeTab === 'menu' && <StallMenuTab stall={cafe} canEditMenu={canEditMenu} />}

        {activeTab === 'today' && (
          <StallTodayTab
            key={`${cafe?.cafe_id}-${cafe?.token_prefix}-${cafe?.online_incentive_type}`}
            stall={cafe}
            isOwner={isOwner}
            onStallUpdated={updateCafe}
          />
        )}

        {activeTab === 'staff' && isOwner && <StallStaffTab />}

        {activeTab === 'billing' && isOwner && <OwnerBillingPage embedded />}
      </main>
    </div>
  )
}
