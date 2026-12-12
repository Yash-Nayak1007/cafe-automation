import { useCallback, useEffect, useState } from 'react'
import { Outlet, useParams, useSearchParams } from 'react-router-dom'
import { customerApi } from '../../api'
import { ErrorState, Skeleton } from '../../components'
import { CustomerLayout } from '../../layouts/CustomerLayout'
import { useCartStore } from '../../store/cartStore'
import { parseApiError } from '../../utils/apiErrors'

export function CustomerRouteShell() {
  const { cafeId } = useParams()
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
      const res = await customerApi.getCafe(cafeId)
      setCafe(res.cafe)
    } catch (err) {
      const parsed = parseApiError(err, 'Cafe not found or unavailable')
      setError(parsed.message)
    } finally {
      setLoading(false)
    }
  }, [cafeId])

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
        <ErrorState title="Cafe unavailable" message={error} onRetry={loadCafe} />
      ) : (
        <Outlet context={{ cafe, setCafe }} />
      )}
    </CustomerLayout>
  )
}
