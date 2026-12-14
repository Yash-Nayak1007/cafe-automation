import { useCallback, useEffect, useState } from 'react'
import { Link, Outlet, useParams, useSearchParams } from 'react-router-dom'
import { foodCourtApi } from '../../api'
import { Button, ErrorState, Skeleton } from '../../components'
import { FoodCourtLayout } from '../../layouts/FoodCourtLayout'
import { useFoodCourtCartStore } from '../../store/foodCourtCartStore'
import { parseApiError } from '../../utils/apiErrors'

export function FoodCourtRouteShell() {
  const { foodCourtId } = useParams()
  const [searchParams] = useSearchParams()
  const tableParam = searchParams.get('table') || searchParams.get('table_no')
  const initFoodCourtContext = useFoodCourtCartStore((s) => s.initFoodCourtContext)

  const [foodCourt, setFoodCourt] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (foodCourtId) {
      initFoodCourtContext(foodCourtId, tableParam)
    }
  }, [foodCourtId, tableParam, initFoodCourtContext])

  const loadFoodCourt = useCallback(async () => {
    if (!foodCourtId) {
      setFoodCourt(null)
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      const params = tableParam ? { table: tableParam } : {}
      const res = await foodCourtApi.getFoodCourt(foodCourtId, params)
      setFoodCourt(res.food_court)
    } catch (err) {
      setError(
        parseApiError(err, 'This food court could not be found or is currently inactive.')
          .message,
      )
    } finally {
      setLoading(false)
    }
  }, [foodCourtId, tableParam])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadFoodCourt()
    })
    return () => {
      active = false
    }
  }, [loadFoodCourt])

  return (
    <FoodCourtLayout foodCourt={foodCourt}>
      {loading ? (
        <div className="space-y-4 py-4">
          <Skeleton className="h-14 w-2/3 rounded-xl" />
          <Skeleton className="h-44 w-full rounded-2xl" />
        </div>
      ) : error ? (
        <div className="space-y-4">
          <ErrorState title="Food court unavailable" message={error} onRetry={loadFoodCourt} />
          <div className="flex justify-center gap-3">
            <Link to="/scan">
              <Button variant="secondary">Scan Another QR</Button>
            </Link>
            <Link to="/">
              <Button variant="outline">Browse Directory</Button>
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {foodCourt?.table_valid === false && (
            <div
              role="status"
              className="rounded-xl border border-[#fcd34d] bg-[#fefce8] dark:border-[#78350f] dark:bg-[#2d210b] px-4 py-3 text-xs font-medium text-[#92400e] dark:text-[#fcd34d]"
            >
              {foodCourt.table_message ||
                'This table QR code is currently disabled. Please confirm your table number at checkout.'}
            </div>
          )}
          <Outlet context={{ foodCourt, setFoodCourt }} />
        </div>
      )}
    </FoodCourtLayout>
  )
}

