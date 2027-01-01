import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChefHat,
  PackageX,
  Pause,
  Play,
  RefreshCw,
  Volume2,
  VolumeX,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { managerApi, ownerApi } from '../../api'
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Skeleton,
} from '../../components'
import { KitchenTicketCard } from '../../components/kitchen/KitchenTicketCard'
import { QuickStockDrawer } from '../../components/kitchen/QuickStockDrawer'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { usePolling } from '../../hooks/usePolling'
import { useAuthStore } from '../../store/authStore'
import { parseApiError } from '../../utils/apiErrors'
import { formatTime } from '../../utils/formatters'
import { playNewOrderChime } from '../../utils/sound'

export function KitchenBoardPage() {
  useDocumentTitle('Kitchen Display')
  const role = useAuthStore((s) => s.user?.role)
  const roleApi = role === 'owner' ? ownerApi : managerApi

  const [orders, setOrders] = useState([])
  const [statusFilter, setStatusFilter] = useState('') // '' | 'pending' | 'preparing' | 'ready'
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const [newOrderIds, setNewOrderIds] = useState([])
  const seenOrderIdsRef = useRef(null)

  const [busyOrderId, setBusyOrderId] = useState(null)
  const [cancelTarget, setCancelTarget] = useState(null)
  const [cancelling, setCancelling] = useState(false)
  const [stockDrawerOpen, setStockDrawerOpen] = useState(false)

  // Tick elapsed timer every 15s
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15000)
    return () => clearInterval(timer)
  }, [])

  const fetchQueue = useCallback(async () => {
    try {
      const params = { limit: 100 }
      if (statusFilter) params.status = statusFilter
      const data = await managerApi.getOrdersQueue(params)
      const incoming = data.orders || []
      setOrders(incoming)
      setError('')

      const incomingIds = incoming.map((o) => o.order_id)
      if (seenOrderIdsRef.current === null) {
        seenOrderIdsRef.current = new Set(incomingIds)
      } else {
        const newlyAdded = incomingIds.filter((id) => !seenOrderIdsRef.current.has(id))
        if (newlyAdded.length > 0) {
          newlyAdded.forEach((id) => seenOrderIdsRef.current.add(id))
          setNewOrderIds((prev) => [...new Set([...prev, ...newlyAdded])])
          if (soundEnabled) {
            playNewOrderChime()
          }
          toast(`New kitchen order: #${newlyAdded.join(', #')}`, {
            icon: '🔔',
          })
          setTimeout(() => {
            setNewOrderIds((prev) => prev.filter((id) => !newlyAdded.includes(id)))
          }, 12000)
        }
      }
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to load kitchen queue')
      setError(parsed.message)
    } finally {
      setLoading(false)
    }
  }, [statusFilter, soundEnabled])

  const { isRefreshing, lastUpdated, refreshNow } = usePolling(fetchQueue, 6000, {
    enabled: autoRefresh,
    immediate: true,
  })

  const handleAdvanceStatus = async (orderId, nextStatus) => {
    setBusyOrderId(orderId)
    try {
      await roleApi.updateOrderStatus(orderId, { status: nextStatus })
      toast.success(`Order #${orderId} moved to ${nextStatus}`)
      await fetchQueue()
    } catch (err) {
      toast.error(parseApiError(err, 'Could not update order status').message)
    } finally {
      setBusyOrderId(null)
    }
  }

  const handleCancelOrder = async () => {
    if (!cancelTarget) return
    setCancelling(true)
    try {
      await roleApi.cancelOrder(cancelTarget.order_id)
      toast.success(`Order #${cancelTarget.order_id} cancelled`)
      setCancelTarget(null)
      await fetchQueue()
    } catch (err) {
      toast.error(parseApiError(err, 'Could not cancel order').message)
    } finally {
      setCancelling(false)
    }
  }

  const counts = useMemo(
    () => ({
      all: orders.length,
      pending: orders.filter((o) => o.status === 'pending').length,
      preparing: orders.filter((o) => o.status === 'preparing').length,
      ready: orders.filter((o) => o.status === 'ready').length,
    }),
    [orders],
  )

  return (
    <div className="space-y-5">
      {/* Control Toolbar */}
      <section className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-4 flex flex-wrap items-center justify-between gap-3 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: '', label: `All Active (${counts.all})` },
            { id: 'pending', label: `Pending (${counts.pending})` },
            { id: 'preparing', label: `Preparing (${counts.preparing})` },
            { id: 'ready', label: `Ready (${counts.ready})` },
          ].map((tab) => (
            <button
              key={tab.id || 'all'}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-[10px] px-3.5 py-2 text-xs sm:text-sm font-semibold min-h-[42px] cursor-pointer transition-colors ${
                statusFilter === tab.id
                  ? 'bg-[var(--bb-primary)] text-white shadow-xs'
                  : 'bg-[var(--surface-bg)] text-[var(--text-secondary)] border border-[var(--surface-border)] hover:bg-[var(--bb-primary-soft)] hover:text-[var(--bb-primary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {lastUpdated && (
            <span className="text-xs font-medium text-[var(--text-muted)] mr-1">
              Updated {formatTime(lastUpdated.toISOString())}
            </span>
          )}

          <Button
            variant="secondary"
            size="sm"
            onClick={() => setStockDrawerOpen(true)}
            leftIcon={<PackageX className="h-4 w-4" />}
          >
            86 / Stock Toggles
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setSoundEnabled((s) => !s)}
            leftIcon={soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          >
            {soundEnabled ? 'Sound On' : 'Muted'}
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setAutoRefresh((a) => !a)}
            leftIcon={autoRefresh ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          >
            {autoRefresh ? 'Live 6s' : 'Paused'}
          </Button>

          <Button
            variant="outline"
            size="sm"
            loading={isRefreshing}
            onClick={refreshNow}
            leftIcon={<RefreshCw className="h-4 w-4" />}
          >
            Sync
          </Button>
        </div>
      </section>

      {/* Kitchen Queue Grid */}
      {loading && orders.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <Skeleton key={idx} className="h-72 w-full rounded-[12px]" />
          ))}
        </div>
      ) : error && orders.length === 0 ? (
        <ErrorState title="Kitchen queue unavailable" message={error} onRetry={refreshNow} />
      ) : orders.length === 0 ? (
        <EmptyState
          icon={ChefHat}
          title="No active kitchen tickets"
          description="Incoming customer orders will appear here automatically in FIFO order."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
          {orders.map((order) => (
            <KitchenTicketCard
              key={order.order_id}
              order={order}
              nowMs={nowMs}
              isNew={newOrderIds.includes(order.order_id)}
              busy={busyOrderId === order.order_id}
              onAdvanceStatus={handleAdvanceStatus}
              onCancelOrder={setCancelTarget}
            />
          ))}
        </div>
      )}

      <QuickStockDrawer
        open={stockDrawerOpen}
        onClose={() => setStockDrawerOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancelOrder}
        loading={cancelling}
        title={cancelTarget ? `Cancel Order #${cancelTarget.order_id}?` : 'Cancel Order'}
        message="This will mark the order as cancelled and remove it from the active kitchen queue."
        confirmLabel="Cancel Order"
      />
    </div>
  )
}
