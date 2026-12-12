import { useCallback, useState } from 'react'
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  ClipboardList,
  RefreshCw,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import { managerApi } from '../../api'
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Skeleton,
  StatCard,
} from '../../components'
import { OrderDetailDrawer } from '../../components/orders/OrderDetailDrawer'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { usePolling } from '../../hooks/usePolling'
import { useAuthStore } from '../../store/authStore'
import { parseApiError } from '../../utils/apiErrors'
import { formatCurrency, formatTime } from '../../utils/formatters'
import { ORDER_STATUS_META } from '../../utils/orderHelpers'

export function ManagerShiftSummaryPage() {
  useDocumentTitle('Shift Summary')
  const cafe = useAuthStore((s) => s.cafe)
  const currency = cafe?.currency || 'INR'

  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedOrder, setSelectedOrder] = useState(null)

  const loadSummary = useCallback(async () => {
    try {
      const data = await managerApi.getShiftSummary()
      setSummary(data)
      setError('')
    } catch (err) {
      setError(parseApiError(err, 'Failed to load shift summary').message)
    } finally {
      setLoading(false)
    }
  }, [])

  const { isRefreshing, lastUpdated, refreshNow } = usePolling(loadSummary, 10000, {
    enabled: true,
    immediate: true,
  })

  const openOrderDrawer = async (orderId) => {
    try {
      const res = await managerApi.getOrder(orderId)
      setSelectedOrder(res.order)
    } catch (err) {
      toast.error(parseApiError(err, 'Could not load order details').message)
    }
  }

  const handleRestockItem = async (itemId) => {
    try {
      await managerApi.toggleMenuItemAvailability(itemId, { is_available: true })
      toast.success('Item marked in stock')
      await loadSummary()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to restock item').message)
    }
  }

  const handleRestockAddon = async (addonId) => {
    try {
      await managerApi.toggleAddonAvailability(addonId, { is_available: true })
      toast.success('Add-on marked in stock')
      await loadSummary()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to restock add-on').message)
    }
  }

  if (loading && !summary) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    )
  }

  if (error && !summary) {
    return <ErrorState title="Shift summary unavailable" message={error} onRetry={refreshNow} />
  }

  const openTickets = summary?.open_tickets || { total: 0, pending: 0, preparing: 0, ready: 0, orders: [] }
  const unpaid = summary?.unpaid_bills || { count: 0, total_amount: 0, orders: [] }
  const today = summary?.today || { completed_count: 0, cancelled_count: 0, revenue: 0 }
  const outOfStock = summary?.out_of_stock || { items_count: 0, addons_count: 0, items: [], addons: [] }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Shift Summary</h1>
          <p className="text-sm text-[#6d472c] dark:text-[#d6c2b0]">
            Real-time floor overview for open tickets, unpaid bills, and stock alerts.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {lastUpdated && (
            <span className="text-xs text-[#845a3a] dark:text-[#bc9e82]">
              Synced {formatTime(lastUpdated.toISOString())}
            </span>
          )}
          <Button
            variant="outline"
            size="sm"
            loading={isRefreshing}
            onClick={refreshNow}
            leftIcon={<RefreshCw className="h-4 w-4" />}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Open Tickets"
          value={openTickets.total}
          subtext={`${openTickets.pending} pending • ${openTickets.preparing} prep • ${openTickets.ready} ready`}
          icon={ClipboardList}
          tone="accent"
        />
        <StatCard
          label="Unpaid Bills"
          value={formatCurrency(unpaid.total_amount, currency)}
          subtext={`${unpaid.count} unsettled order(s)`}
          icon={Banknote}
          tone="warning"
        />
        <StatCard
          label="Today's Revenue"
          value={formatCurrency(today.revenue, currency)}
          subtext={`${today.completed_count} served • ${today.cancelled_count} cancelled`}
          icon={CheckCircle2}
          tone="success"
        />
        <StatCard
          label="Out of Stock"
          value={outOfStock.items_count + outOfStock.addons_count}
          subtext={`${outOfStock.items_count} item(s) • ${outOfStock.addons_count} add-on(s)`}
          icon={AlertTriangle}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Open Tickets */}
        <section className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Open Tickets ({openTickets.total})</h2>
            <Link to="/kitchen" className="text-xs font-bold text-[#9c4a11] hover:underline dark:text-[#fdba74]">
              Open Kitchen Board →
            </Link>
          </div>

          {openTickets.orders.length === 0 ? (
            <EmptyState title="All caught up" description="No open kitchen tickets right now." />
          ) : (
            <div className="space-y-2.5">
              {openTickets.orders.map((order) => {
                const meta = ORDER_STATUS_META[order.status] || {
                  label: order.status,
                  tone: 'neutral',
                }
                return (
                  <button
                    key={order.order_id}
                    type="button"
                    onClick={() => openOrderDrawer(order.order_id)}
                    className="w-full text-left rounded-xl border border-[#efe5d8] dark:border-[#362820] hover:bg-[#fcf9f4] dark:hover:bg-[#2a1f18] p-3 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm">Order #{order.order_id}</span>
                        <Badge tone={meta.tone} dot>
                          {meta.label}
                        </Badge>
                      </div>
                      <p className="text-xs text-[#845a3a] dark:text-[#bc9e82] mt-0.5">
                        {order.table_no ? `Table ${order.table_no}` : 'Counter'} •{' '}
                        {order.customer_name || 'Guest'} • {formatTime(order.created_at)}
                      </p>
                    </div>
                    <span className="font-bold text-sm">
                      {formatCurrency(order.total, currency)}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </section>

        {/* Unpaid Bills */}
        <section className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Unpaid Bills ({unpaid.count})</h2>
            <Link to="/manager/orders" className="text-xs font-bold text-[#9c4a11] hover:underline dark:text-[#fdba74]">
              All Orders →
            </Link>
          </div>

          {unpaid.orders.length === 0 ? (
            <EmptyState title="No unpaid bills" description="All active orders have been settled." />
          ) : (
            <div className="space-y-2.5">
              {unpaid.orders.map((order) => (
                <button
                  key={order.order_id}
                  type="button"
                  onClick={() => openOrderDrawer(order.order_id)}
                  className="w-full text-left rounded-xl border border-[#efe5d8] dark:border-[#362820] hover:bg-[#fcf9f4] dark:hover:bg-[#2a1f18] p-3 flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm">Order #{order.order_id}</span>
                      <Badge tone="warning">{order.payment_status}</Badge>
                    </div>
                    <p className="text-xs text-[#845a3a] dark:text-[#bc9e82] mt-0.5">
                      {order.table_no ? `Table ${order.table_no}` : 'Counter'} •{' '}
                      {order.customer_phone || order.customer_name || 'Guest'}
                    </p>
                  </div>
                  <span className="font-bold text-sm text-[#9c4a11] dark:text-[#fdba74]">
                    {formatCurrency(order.total, currency)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Out of Stock Alerts */}
      {(outOfStock.items.length > 0 || outOfStock.addons.length > 0) && (
        <section className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 space-y-4 shadow-xs">
          <h2 className="text-lg font-bold">Out-of-Stock Items & Add-ons</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {outOfStock.items.map((item) => (
              <div
                key={`oos-item-${item.item_id}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#fca5a5] dark:border-[#7f1d1d] bg-[#fef2f2] dark:bg-[#2c1215] px-3.5 py-2.5"
              >
                <div>
                  <p className="text-sm font-bold">{item.name}</p>
                  <p className="text-xs text-[#991b1b] dark:text-[#fca5a5]">Menu Item</p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => handleRestockItem(item.item_id)}>
                  Mark In Stock
                </Button>
              </div>
            ))}
            {outOfStock.addons.map((addon) => (
              <div
                key={`oos-addon-${addon.addon_id}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#fcd34d] dark:border-[#78350f] bg-[#fefce8] dark:bg-[#2d210b] px-3.5 py-2.5"
              >
                <div>
                  <p className="text-sm font-bold">{addon.name}</p>
                  <p className="text-xs text-[#92400e] dark:text-[#fcd34d]">Add-on</p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => handleRestockAddon(addon.addon_id)}>
                  Mark In Stock
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}

      <OrderDetailDrawer
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        order={selectedOrder}
        roleApi={managerApi}
        currency={currency}
        onUpdated={(updated) => {
          setSelectedOrder(updated)
          loadSummary()
        }}
      />
    </div>
  )
}
