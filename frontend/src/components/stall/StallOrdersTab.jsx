import { useCallback, useRef, useState } from 'react'
import { CheckCircle2, ChefHat, CreditCard, RefreshCw, Sparkles, Volume2, VolumeX, Wallet } from 'lucide-react'
import toast from 'react-hot-toast'
import { stallApi } from '../../api'
import { Badge, Button, ConfirmDialog, EmptyState, ErrorState, Skeleton } from '../index'
import { usePolling } from '../../hooks/usePolling'
import { parseApiError } from '../../utils/apiErrors'
import { formatCurrency, formatTime } from '../../utils/formatters'
import { playNewOrderChime } from '../../utils/sound'

function OrderColumnCard({ order, currency, busyId, onAdvance, onCancel, onSendToHandover }) {
  const isPaid = order.payment_status === 'paid'
  const isCounter = order.payment_mode === 'counter' || (!isPaid && order.payment_method === 'counter')

  return (
    <article className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-4 space-y-3 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            {order.token_label ? (
              <span className="inline-flex items-center rounded-xl bg-[#27160c] dark:bg-[#9c4a11] text-white px-2.5 py-1 text-base font-black tracking-wide">
                {order.token_label}
              </span>
            ) : (
              <span className="font-bold text-base">#{order.order_id}</span>
            )}
            {isPaid ? (
              <Badge tone="success">PAID</Badge>
            ) : (
              <Badge tone="warning">
                {isCounter ? `Collect ${formatCurrency(order.total, currency)}` : `Unpaid ${formatCurrency(order.total, currency)}`}
              </Badge>
            )}
          </div>
          <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">
            Order #{order.order_id} • {order.customer_name || 'Guest'} • {formatTime(order.created_at)}
          </p>
        </div>

        <span className="font-bold text-sm shrink-0">
          {formatCurrency(order.total, currency)}
        </span>
      </div>

      <ul className="space-y-1.5 border-t border-[#efe5d8] dark:border-[#362820] pt-2.5 text-sm">
        {(order.items || []).map((item) => (
          <li key={item.order_item_id} className="flex items-start justify-between gap-2">
            <div>
              <span className="font-bold">{item.quantity}×</span>{' '}
              <span className="font-semibold">{item.item_name_snapshot}</span>
              {item.variant_snapshot && (
                <span className="text-xs text-[#845a3a] dark:text-[#bc9e82]">
                  {' '}({item.variant_snapshot})
                </span>
              )}
              {item.notes && (
                <p className="text-xs italic text-[#9c4a11] dark:text-[#fdba74]">
                  Note: {item.notes}
                </p>
              )}
              {item.addons?.length > 0 && (
                <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">
                  + {item.addons.map((a) => a.name_snapshot).join(', ')}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>

      <div className="pt-2 flex flex-wrap gap-2">
        {order.status === 'pending' && (
          <>
            <Button
              size="lg"
              className="flex-1 min-h-[48px] text-sm font-bold"
              loading={busyId === order.order_id}
              onClick={() => onAdvance(order.order_id, 'preparing')}
            >
              Start Preparing
            </Button>
            <Button
              size="lg"
              variant="ghost"
              className="min-h-[48px] text-[#b91c1c]"
              disabled={busyId === order.order_id}
              onClick={() => onCancel(order)}
            >
              Cancel
            </Button>
          </>
        )}

        {order.status === 'preparing' && (
          <Button
            size="lg"
            variant="success"
            className="w-full min-h-[48px] text-sm font-bold"
            loading={busyId === order.order_id}
            onClick={() => onAdvance(order.order_id, 'ready')}
            leftIcon={<CheckCircle2 className="h-5 w-5" />}
          >
            Mark Ready &amp; Alert
          </Button>
        )}

        {order.status === 'ready' && (
          <Button
            size="lg"
            variant="secondary"
            className="w-full min-h-[48px] text-sm font-bold"
            onClick={() => onSendToHandover(order)}
          >
            Hand Over ({order.token_label || `#${order.order_id}`}) →
          </Button>
        )}
      </div>
    </article>
  )
}

export function StallOrdersTab({ stall, onOpenHandover }) {
  const [queue, setQueue] = useState({ pending: [], preparing: [], ready: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [cancelTarget, setCancelTarget] = useState(null)
  const [cancelling, setCancelling] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const seenIdsRef = useRef(null)

  const currency = stall?.currency || 'INR'

  const fetchQueue = useCallback(async () => {
    try {
      const data = await stallApi.getOrdersQueue()
      const next = {
        pending: data.pending || [],
        preparing: data.preparing || [],
        ready: data.ready || [],
      }
      setQueue(next)
      setError('')

      const allIds = [...next.pending, ...next.preparing, ...next.ready].map((o) => o.order_id)
      if (seenIdsRef.current === null) {
        seenIdsRef.current = new Set(allIds)
      } else {
        const freshPending = next.pending.filter((o) => !seenIdsRef.current.has(o.order_id))
        allIds.forEach((id) => seenIdsRef.current.add(id))
        if (freshPending.length > 0 && soundEnabled) {
          playNewOrderChime()
          toast(`New stall order: ${freshPending.map((o) => o.token_label || `#${o.order_id}`).join(', ')}`, {
            icon: '🔔',
          })
        }
      }
    } catch (err) {
      setError(parseApiError(err, 'Failed to load stall orders').message)
    } finally {
      setLoading(false)
    }
  }, [soundEnabled])

  const { isRefreshing, lastUpdated, refreshNow } = usePolling(fetchQueue, 5000, {
    enabled: true,
    immediate: true,
  })

  const handleAdvance = async (orderId, nextStatus) => {
    setBusyId(orderId)
    try {
      await stallApi.updateOrderStatus(orderId, { status: nextStatus })
      toast.success(nextStatus === 'ready' ? 'Order marked Ready — alert sent!' : `Moved to ${nextStatus}`)
      await fetchQueue()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to update status').message)
    } finally {
      setBusyId(null)
    }
  }

  const handleCancelConfirm = async () => {
    if (!cancelTarget) return
    setCancelling(true)
    try {
      await stallApi.cancelOrder(cancelTarget.order_id)
      toast.success('Order cancelled')
      setCancelTarget(null)
      await fetchQueue()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to cancel order').message)
    } finally {
      setCancelling(false)
    }
  }

  const columns = [
    { key: 'pending', title: 'New Orders', items: queue.pending, accent: 'text-[#b45309]' },
    { key: 'preparing', title: 'Preparing', items: queue.preparing, accent: 'text-[#0369a1]' },
    { key: 'ready', title: 'Ready for Pickup', items: queue.ready, accent: 'text-[#15803d]' },
  ]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] px-4 py-3">
        <div className="flex flex-wrap items-center gap-3 text-xs text-[#6d472c] dark:text-[#d6c2b0]">
          <span className="inline-flex items-center gap-1 font-semibold">
            {stall?.prioritise_paid_orders !== false ? (
              <>
                <CreditCard className="h-3.5 w-3.5 text-[#15803d]" />
                Paid orders sorted first
              </>
            ) : (
              <>
                <Wallet className="h-3.5 w-3.5" />
                FIFO order queue
              </>
            )}
          </span>
          {lastUpdated && <span>• Live 5s ({formatTime(lastUpdated.toISOString())})</span>}
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setSoundEnabled((v) => !v)}
            leftIcon={soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          >
            {soundEnabled ? 'Sound On' : 'Muted'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            loading={isRefreshing}
            onClick={refreshNow}
            leftIcon={<RefreshCw className="h-4 w-4" />}
          >
            Refresh
          </Button>
        </div>
      </div>

      {loading && columns.every((c) => c.items.length === 0) ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, idx) => (
            <Skeleton key={idx} className="h-80 w-full rounded-2xl" />
          ))}
        </div>
      ) : error && columns.every((c) => c.items.length === 0) ? (
        <ErrorState title="Could not load order queue" message={error} onRetry={refreshNow} />
      ) : columns.every((c) => c.items.length === 0) ? (
        <EmptyState
          icon={ChefHat}
          title="No active stall orders"
          description="New customer orders from your stall QR or food court menu will appear here automatically."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          {columns.map((col) => (
            <section
              key={col.key}
              className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-[#fcf9f4] dark:bg-[#19120d] p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between px-1">
                <h2 className={`font-black text-base ${col.accent}`}>{col.title}</h2>
                <Badge tone="neutral">{col.items.length}</Badge>
              </div>
              {col.items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#dbc2a3] dark:border-[#3d2d23] p-6 text-center text-xs text-[#845a3a] dark:text-[#bc9e82]">
                  <Sparkles className="h-4 w-4 mx-auto mb-1 opacity-70" />
                  None in {col.title}
                </div>
              ) : (
                <div className="space-y-3">
                  {col.items.map((order) => (
                    <OrderColumnCard
                      key={order.order_id}
                      order={order}
                      currency={currency}
                      busyId={busyId}
                      onAdvance={handleAdvance}
                      onCancel={setCancelTarget}
                      onSendToHandover={onOpenHandover}
                    />
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancelConfirm}
        loading={cancelling}
        title={cancelTarget ? `Cancel ${cancelTarget.token_label || `Order #${cancelTarget.order_id}`}?` : 'Cancel Order'}
        message="This will cancel the order and notify the customer tracking page."
        confirmLabel="Cancel Order"
      />
    </div>
  )
}
