import { useCallback, useRef, useState } from 'react'
import { BellRing, RefreshCw, Store, Volume2, VolumeX } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { foodCourtApi } from '../../api'
import { Badge, Button, ErrorState, Skeleton } from '../../components'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { usePolling } from '../../hooks/usePolling'
import { parseApiError } from '../../utils/apiErrors'
import { formatTime } from '../../utils/formatters'
import { playNewOrderChime, primeAlertAudio } from '../../utils/sound'

export function FoodCourtDisplayPage() {
  const { foodCourtId } = useParams()
  const [board, setBoard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [soundEnabled, setSoundEnabled] = useState(true)
  const seenReadyIdsRef = useRef(null)

  useDocumentTitle(board?.food_court?.name ? `Now Ready — ${board.food_court.name}` : 'Now Ready Board')

  const fetchBoard = useCallback(async () => {
    try {
      const data = await foodCourtApi.getReadyDisplay(foodCourtId)
      setBoard(data)
      setError('')

      const ids = (data.ready_orders || []).map((o) => o.order_id)
      if (seenReadyIdsRef.current === null) {
        seenReadyIdsRef.current = new Set(ids)
      } else {
        const added = ids.filter((id) => !seenReadyIdsRef.current.has(id))
        ids.forEach((id) => seenReadyIdsRef.current.add(id))
        if (added.length > 0 && soundEnabled) {
          playNewOrderChime()
        }
      }
    } catch (err) {
      setError(parseApiError(err, 'Failed to load Now Ready display').message)
    } finally {
      setLoading(false)
    }
  }, [foodCourtId, soundEnabled])

  const { isRefreshing, lastUpdated, refreshNow } = usePolling(fetchBoard, 5000, {
    enabled: Boolean(foodCourtId),
    immediate: true,
  })

  if (loading && !board) {
    return (
      <div className="min-h-screen bg-[#0f1416] p-6 space-y-6">
        <Skeleton className="h-16 w-1/3 rounded-[12px]" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-44 w-full rounded-[12px]" />
          ))}
        </div>
      </div>
    )
  }

  if (error && !board) {
    return (
      <div className="min-h-screen bg-[#0f1416] text-slate-100 p-6 flex items-center justify-center">
        <ErrorState title="Display unavailable" message={error} onRetry={refreshNow} />
      </div>
    )
  }

  const stalls = board?.stalls || []

  return (
    <div className="min-h-screen bg-[#0f1416] text-slate-100 flex flex-col">
      <header className="border-b border-[#283439] bg-[#161d20] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-[12px] bg-[#2A9D9F] text-white">
            <BellRing className="h-7 w-7" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              Now Ready for Pickup
            </h1>
            <p className="text-sm text-slate-300">
              Bite Byte • {board?.food_court?.name || 'Food Court'} • Collect at your stall counter
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {lastUpdated && (
            <span className="text-xs text-slate-400">
              Synced {formatTime(lastUpdated.toISOString())}
            </span>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              primeAlertAudio()
              setSoundEnabled((v) => !v)
            }}
            leftIcon={soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          >
            {soundEnabled ? 'Chime On' : 'Muted'}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            loading={isRefreshing}
            onClick={refreshNow}
            leftIcon={<RefreshCw className="h-4 w-4" />}
          >
            Refresh
          </Button>
        </div>
      </header>

      <main className="flex-1 p-5 sm:p-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 auto-rows-min">
        {stalls.map((stall) => (
          <section
            key={stall.cafe_id}
            className="rounded-[12px] border border-[#283439] bg-[#161d20] p-5 space-y-4 shadow-lg"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#283439] pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#2A9D9F] text-white shrink-0">
                  <Store className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-bold text-lg truncate">{stall.name}</h2>
                  <p className="text-xs text-slate-400">Counter {stall.token_prefix || 'A'}</p>
                </div>
              </div>
              <Badge tone={stall.ready_tokens?.length ? 'success' : 'neutral'}>
                {stall.ready_tokens?.length || 0} Ready
              </Badge>
            </div>

            {stall.ready_tokens?.length > 0 ? (
              <div className="flex flex-wrap gap-2.5">
                {stall.ready_tokens.map((tok) => (
                  <span
                    key={tok.order_id}
                    className="inline-flex items-center justify-center rounded-[10px] bg-[#16a34a] text-white px-4 py-2 text-2xl sm:text-3xl font-black tracking-wide shadow-md"
                  >
                    {tok.token_label}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-400 py-4 text-center">
                No orders ready right now
              </p>
            )}
          </section>
        ))}
      </main>
    </div>
  )
}
