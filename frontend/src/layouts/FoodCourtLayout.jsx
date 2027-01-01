import { QrCode, Receipt, Search, Store, UtensilsCrossed } from 'lucide-react'
import { Link, Outlet, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { Badge, ThemeToggle } from '../components'
import { useFoodCourtCartStore } from '../store/foodCourtCartStore'

export function FoodCourtLayout({ foodCourt, children }) {
  const { foodCourtId } = useParams()
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const storedTableNo = useFoodCourtCartStore((s) => s.tableNo)
  const tableNo = searchParams.get('table') || storedTableNo

  const menuLink = foodCourtId
    ? `/fc/${foodCourtId}${tableNo ? `?table=${encodeURIComponent(tableNo)}` : ''}`
    : '/'
  const lookupLink = foodCourtId ? `/fc/${foodCourtId}/orders` : null

  return (
    <div className="min-h-screen flex flex-col bg-[var(--surface-bg)] text-[var(--text-primary)]">
      <header className="no-print sticky top-0 z-30 border-b border-[var(--surface-border)] bg-[var(--surface-card)]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link to={menuLink} className="flex items-center gap-2.5 min-w-0">
            {foodCourt?.logo_url ? (
              <img
                src={foodCourt.logo_url}
                alt={foodCourt.name}
                className="h-10 w-10 rounded-[10px] object-cover border border-[var(--surface-border)] shrink-0"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[var(--bb-primary)] text-white shrink-0 shadow-xs">
                <Store className="h-5 w-5" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="font-bold text-base leading-tight truncate">
                  {foodCourt?.name || 'Bite Byte Food Court'}
                </p>
                {foodCourtId && tableNo && (
                  <Badge tone="accent" className="shrink-0">
                    Table {tableNo}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-[var(--text-secondary)] truncate">
                {foodCourt?.address || 'Order across multiple stalls in one cart'}
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Link
              to="/scan"
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] px-2.5 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] min-h-[38px]"
              title="Scan QR Code"
            >
              <QrCode className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Scan QR</span>
            </Link>
            {foodCourtId && (
              <>
                <Link
                  to={menuLink}
                  className={`inline-flex items-center gap-1.5 rounded-[var(--radius-control)] px-3 py-2 text-xs font-semibold min-h-[38px] ${
                    location.pathname === `/fc/${foodCourtId}`
                      ? 'bg-[var(--bb-primary-soft)] text-[var(--bb-primary-active)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Stalls &amp; Menu</span>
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
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-5xl px-4 py-5 pb-28">
        {children ?? <Outlet />}
      </main>
    </div>
  )
}
