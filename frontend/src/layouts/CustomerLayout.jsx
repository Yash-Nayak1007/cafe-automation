import { Coffee, Receipt, Search, ShieldCheck } from 'lucide-react'
import { Link, Outlet, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { ThemeToggle } from '../components'
import { useCartStore } from '../store/cartStore'

export function CustomerLayout({ cafe }) {
  const { cafeId } = useParams()
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const storedTableNo = useCartStore((s) => s.tableNo)
  const tableNo = searchParams.get('table') || storedTableNo

  const menuLink = cafeId
    ? `/c/${cafeId}/menu${tableNo ? `?table=${encodeURIComponent(tableNo)}` : ''}`
    : '/'
  const lookupLink = cafeId ? `/c/${cafeId}/orders` : null

  return (
    <div className="min-h-screen flex flex-col bg-[#fcf9f4] dark:bg-[#16100c] text-[#27160c] dark:text-[#f6efe4]">
      <header className="no-print sticky top-0 z-30 border-b border-[#e5d5c1] dark:border-[#433227] bg-white/90 dark:bg-[#221913]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
          <Link to={menuLink} className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#9c4a11] text-white shrink-0 shadow-xs">
              <Coffee className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="font-bold text-base leading-tight truncate">
                {cafe?.name || 'Cafe Automation'}
              </p>
              {cafeId && tableNo ? (
                <p className="text-xs font-semibold text-[#9c4a11] dark:text-[#fdba74]">
                  Table {tableNo}
                </p>
              ) : (
                <p className="text-xs text-[#845a3a] dark:text-[#bc9e82] truncate">
                  {cafe?.address || 'Freshly brewed to order'}
                </p>
              )}
            </div>
          </Link>

          <div className="flex items-center gap-2 shrink-0">
            {cafeId && (
              <>
                <Link
                  to={menuLink}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold min-h-[38px] ${
                    location.pathname.endsWith('/menu')
                      ? 'bg-[#f6efe4] text-[#7c390d] dark:bg-[#2d2119] dark:text-[#fdba74]'
                      : 'text-[#6d472c] hover:bg-[#f6efe4] dark:text-[#d6c2b0] dark:hover:bg-[#2d2119]'
                  }`}
                >
                  <Coffee className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Menu</span>
                </Link>
                {lookupLink && (
                  <Link
                    to={lookupLink}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold min-h-[38px] ${
                      location.pathname.includes('/orders')
                        ? 'bg-[#f6efe4] text-[#7c390d] dark:bg-[#2d2119] dark:text-[#fdba74]'
                        : 'text-[#6d472c] hover:bg-[#f6efe4] dark:text-[#d6c2b0] dark:hover:bg-[#2d2119]'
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
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#dbc2a3] dark:border-[#433227] px-3 py-2 text-xs font-semibold text-[#553520] dark:text-[#f6efe4] hover:bg-[#f6efe4] dark:hover:bg-[#2d2119] min-h-[38px]"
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
        <Outlet />
      </main>
    </div>
  )
}
