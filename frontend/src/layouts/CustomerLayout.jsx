import { ArrowRight, Coffee, QrCode, Receipt, Search, ShieldCheck, Store } from 'lucide-react'
import { Link, Outlet, useLocation, useSearchParams } from 'react-router-dom'
import { Badge, ThemeToggle } from '../components'
import { useCartStore } from '../store/cartStore'
import { useOutletRouteContext } from '../utils/customerPaths'

export function CustomerLayout({ cafe, children }) {
  const { cafeId, isStallRoute, basePath } = useOutletRouteContext()
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const storedTableNo = useCartStore((s) => s.tableNo)
  const isStall = isStallRoute || cafe?.outlet_type === 'stall'
  const tableNo = isStall ? '' : searchParams.get('table') || storedTableNo

  const menuLink = cafeId
    ? `${basePath}/menu${tableNo ? `?table=${encodeURIComponent(tableNo)}` : ''}`
    : '/'
  const lookupLink = cafeId ? `${basePath}/orders` : null
  const foodCourtUrl = cafe?.food_court_id ? `/fc/${cafe.food_court_id}` : null

  return (
    <div className="min-h-screen flex flex-col bg-[var(--surface-bg)] text-[var(--text-primary)]">
      <header className="no-print sticky top-0 z-30 border-b border-[var(--surface-border)] bg-[var(--surface-card)]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
          <Link to={menuLink} className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[var(--bb-primary)] text-white shrink-0 shadow-xs">
              <Coffee className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="font-bold text-base leading-tight truncate">
                  {cafe?.name || 'Bite Byte'}
                </p>
                {cafeId && isStall && (
                  <Badge tone="accent" className="shrink-0">
                    Food Court Stall
                  </Badge>
                )}
                {cafeId && !isStall && tableNo && (
                  <Badge tone="accent" className="shrink-0">
                    Table {tableNo}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-[var(--text-secondary)] truncate">
                {isStall && cafe?.food_court?.name
                  ? `${cafe.food_court.name}${cafe.cuisine ? ` • ${cafe.cuisine}` : ''}`
                  : cafe?.address || 'Freshly prepared via Bite Byte'}
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isStall && foodCourtUrl && (
              <Link
                to={foodCourtUrl}
                className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--bb-primary-border)] bg-[var(--bb-primary-soft)] px-2.5 py-2 text-xs font-semibold text-[var(--bb-primary-active)] hover:bg-[#d5eeee] min-h-[38px]"
              >
                <Store className="h-3.5 w-3.5 text-[var(--bb-primary)]" aria-hidden="true" />
                <span className="hidden md:inline">Explore other stalls</span>
                <ArrowRight className="h-3.5 w-3.5 md:hidden" aria-hidden="true" />
              </Link>
            )}
            <Link
              to="/scan"
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] px-2.5 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] min-h-[38px]"
              title="Scan QR Code"
            >
              <QrCode className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Scan QR</span>
            </Link>
            {cafeId && (
              <>
                <Link
                  to={menuLink}
                  className={`inline-flex items-center gap-1.5 rounded-[var(--radius-control)] px-3 py-2 text-xs font-semibold min-h-[38px] ${
                    location.pathname.endsWith('/menu')
                      ? 'bg-[var(--bb-primary-soft)] text-[var(--bb-primary-active)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Coffee className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Menu</span>
                </Link>
                {lookupLink && (
                  <Link
                    to={lookupLink}
                    className={`inline-flex items-center gap-1.5 rounded-[var(--radius-control)] px-3 py-2 text-xs font-semibold min-h-[38px] ${
                      location.pathname.includes('/orders')
                        ? 'bg-[var(--bb-primary-soft)] text-[var(--bb-primary-active)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {location.pathname.includes('/bill') ? (
                      <Receipt className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Search className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span className="hidden sm:inline">My Orders</span>
                  </Link>
                )}
              </>
            )}

            {!cafeId && (
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--surface-border-strong)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-muted)] min-h-[38px]"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Staff Login
              </Link>
            )}

            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-4xl px-4 py-5 pb-28">
        {children ?? <Outlet />}
      </main>
    </div>
  )
}
