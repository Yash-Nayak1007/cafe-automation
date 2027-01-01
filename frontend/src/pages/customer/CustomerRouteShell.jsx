import { useCallback, useEffect, useState } from 'react'
import { Link, Outlet, useSearchParams } from 'react-router-dom'
import { customerApi } from '../../api'
import { Button, ErrorState, Skeleton } from '../../components'
import { CustomerLayout } from '../../layouts/CustomerLayout'
import { useCartStore } from '../../store/cartStore'
import { parseApiError } from '../../utils/apiErrors'
import { useOutletRouteContext } from '../../utils/customerPaths'

export function CustomerRouteShell() {
  const { cafeId, isStallRoute, basePath } = useOutletRouteContext()
  const [searchParams] = useSearchParams()
  const tableParam = searchParams.get('table') || searchParams.get('table_no')
  const initCafeContext = useCartStore((s) => s.initCafeContext)

  const [cafe, setCafe] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (cafeId) {
      initCafeContext(cafeId, tableParam)
    }
  }, [cafeId, tableParam, initCafeContext])

  const loadCafe = useCallback(async () => {
    if (!cafeId) {
      setCafe(null)
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      const params = tableParam ? { table: tableParam } : {}
      const res = await customerApi.getCafe(cafeId, params)
      setCafe(res.cafe)
    } catch (err) {
      const parsed = parseApiError(
        err,
        'This cafe could not be found, is inactive, or is temporarily unavailable.',
      )
      setError(parsed.message)
    } finally {
      setLoading(false)
    }
  }, [cafeId, tableParam])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadCafe()
    })
    return () => {
      active = false
    }
  }, [loadCafe])

  return (
    <CustomerLayout cafe={cafe}>
      {loading ? (
        <div className="space-y-4 py-4">
          <Skeleton className="h-12 w-2/3 rounded-xl" />
          <Skeleton className="h-44 w-full rounded-2xl" />
        </div>
      ) : error ? (
        <div className="space-y-4">
          <ErrorState title="Cafe unavailable" message={error} onRetry={loadCafe} />
          <div className="flex justify-center gap-3">
            <Link to="/scan">
              <Button variant="secondary">Scan Another QR</Button>
            </Link>
            <Link to="/">
              <Button variant="outline">Browse Active Cafes</Button>
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {cafe?.table_valid === false && (
            <div
              role="status"
              className="rounded-xl border border-[#fcd34d] bg-[#fefce8] dark:border-[#78350f] dark:bg-[#2d210b] px-4 py-3 text-xs font-medium text-[#92400e] dark:text-[#fcd34d]"
            >
              {cafe.table_message || 'This table QR code is currently disabled. Please verify your table number at checkout.'}
            </div>
          )}
          {cafe?.outlet_type === 'stall' && cafe?.food_court_id && (
            <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--surface-border)] bg-[var(--surface-card)] px-3.5 py-2 text-xs shadow-[var(--shadow-card)]">
              <span className="text-[var(--text-secondary)]">
                Ordering directly from <strong className="text-[var(--text-primary)]">{cafe.name}</strong>
                {cafe.food_court?.name ? ` (${cafe.food_court.name})` : ''}
              </span>
              <Link
                to={`/fc/${cafe.food_court_id}`}
                className="font-bold text-[var(--bb-primary)] hover:underline"
              >
                Explore other stalls →
              </Link>
            </div>
          )}
          <Outlet context={{ cafe, setCafe, basePath, isStallRoute }} />
        </div>
      )}
    </CustomerLayout>
  )
}
