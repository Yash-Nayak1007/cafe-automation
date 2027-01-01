import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  Banknote,
  ClipboardList,
  IndianRupee,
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
import { PosRegisterPanel } from '../../components/pos/PosRegisterPanel'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { usePolling } from '../../hooks/usePolling'
import { useStaffShell } from '../../layouts/StaffShellContext'
import { useAuthStore } from '../../store/authStore'
import { parseApiError } from '../../utils/apiErrors'
import { formatCurrency, formatTime } from '../../utils/formatters'
import { ORDER_STATUS_META } from '../../utils/orderHelpers'

export function ManagerShiftSummaryPage() {
  useDocumentTitle('POS & Shift Dashboard')
  const cafe = useAuthStore((s) => s.cafe)
  const currency = cafe?.currency || 'INR'
  const { searchQuery, setSearchQuery, setSearchPlaceholder } = useStaffShell()

  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedOrder, setSelectedOrder] = useState(null)

  useEffect(() => {
    setSearchPlaceholder('Search menu items...')
  }, [setSearchPlaceholder])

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
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-[12px]" />
          ))}
        </div>
        <Skeleton className="h-96 w-full rounded-[12px]" />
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
      {/* KPI Cards from GET /manager/shift-summary (Customers & Avg. Order Value hidden: no API on shift-summary) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Today's Sales"
          value={formatCurrency(today.revenue, currency)}
          subtext={`${today.completed_count} served • ${today.cancelled_count} cancelled`}
          icon={IndianRupee}
          tone="accent"
          trendTone="positive"
        />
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
          label="Out of Stock"
          value={outOfStock.items_count + outOfStock.addons_count}
          subtext={`${outOfStock.items_count} item(s) • ${outOfStock.addons_count} add-on(s)`}
          icon={AlertTriangle}
          tone="default"
        />
      </div>

      {/* Primary Two-Panel POS Register */}
      <PosRegisterPanel
        roleApi={managerApi}
        cafe={cafe}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onOrderCompleted={refreshNow}
      />

      {/* Shift Floor Overview */}
      <section className="space-y-4 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-[var(--text-primary)]">Shift Floor Overview</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Open kitchen tickets, unpaid counter bills, and quick stock recovery.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {lastUpdated && (
              <span className="text-xs text-[var(--text-secondary)]">
                Synced {formatTime(lastUpdated.toISOString())}
              </span>
            )}
            <Button
              variant="outline"
              size="sm"
              loading={isRefreshing}
              onClick={refreshNow}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              Refresh
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Open Tickets */}
          <section className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 space-y-4 shadow-[var(--shadow-card)]">
            <div className="flex items-center justify-between">
              <h4 className="text-base font-bold">Open Tickets ({openTickets.total})</h4>
              <Link
                to="/kitchen"
                className="text-xs font-semibold text-[var(--bb-primary)] hover:underline"
              >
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
                      className="w-full text-left rounded-[10px] border border-[var(--surface-border)] hover:bg-[var(--surface-bg)] p-3 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm">Order #{order.order_id}</span>
                          <Badge tone={meta.tone} dot>
                            {meta.label}
                          </Badge>
                        </div>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                          {order.table_no ? `Table ${order.table_no}` : 'Counter'} •{' '}
                          {order.customer_name || 'Guest'} • {formatTime(order.created_at)}
                        </p>
                      </div>
                      <span className="font-bold text-sm tabular-nums">
                        {formatCurrency(order.total, currency)}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </section>

          {/* Unpaid Bills */}
          <section className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 space-y-4 shadow-[var(--shadow-card)]">
            <div className="flex items-center justify-between">
              <h4 className="text-base font-bold">Unpaid Bills ({unpaid.count})</h4>
              <Link
                to="/manager/orders"
                className="text-xs font-semibold text-[var(--bb-primary)] hover:underline"
              >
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
                    className="w-full text-left rounded-[10px] border border-[var(--surface-border)] hover:bg-[var(--surface-bg)] p-3 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm">Order #{order.order_id}</span>
                        <Badge tone="warning">{order.payment_status}</Badge>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        {order.table_no ? `Table ${order.table_no}` : 'Counter'} •{' '}
                        {order.customer_phone || order.customer_name || 'Guest'}
                      </p>
                    </div>
                    <span className="font-bold text-sm text-[var(--bb-primary)] tabular-nums">
                      {formatCurrency(order.total, currency)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>

        {(outOfStock.items.length > 0 || outOfStock.addons.length > 0) && (
          <section className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 space-y-4 shadow-[var(--shadow-card)]">
            <h4 className="text-base font-bold">Out-of-Stock Items &amp; Add-ons</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {outOfStock.items.map((item) => (
                <div
                  key={`oos-item-${item.item_id}`}
                  className="flex items-center justify-between gap-3 rounded-[10px] border border-[#fecaca] dark:border-[#7f1d1d] bg-[#fef2f2] dark:bg-[#2c1215] px-3.5 py-2.5"
                >
                  <div>
                    <p className="text-sm font-bold">{item.name}</p>
                    <p className="text-xs text-[#b91c1c] dark:text-[#fca5a5]">Menu Item</p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => handleRestockItem(item.item_id)}>
                    Mark In Stock
                  </Button>
                </div>
              ))}
              {outOfStock.addons.map((addon) => (
                <div
                  key={`oos-addon-${addon.addon_id}`}
                  className="flex items-center justify-between gap-3 rounded-[10px] border border-[#fde68a] dark:border-[#78350f] bg-[#fefce8] dark:bg-[#2d210b] px-3.5 py-2.5"
                >
                  <div>
                    <p className="text-sm font-bold">{addon.name}</p>
                    <p className="text-xs text-[#b45309] dark:text-[#fcd34d]">Add-on</p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => handleRestockAddon(addon.addon_id)}>
                    Mark In Stock
                  </Button>
                </div>
              ))}
            </div>
          </section>
        )}
      </section>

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
