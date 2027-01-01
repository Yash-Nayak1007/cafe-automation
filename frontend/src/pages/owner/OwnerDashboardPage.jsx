import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  BarChart3,
  ChefHat,
  IndianRupee,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Link } from 'react-router-dom'
import { managerApi, ownerApi } from '../../api'
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Select,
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

const STATUS_COLORS = {
  pending: '#f59e0b',
  preparing: '#0284c7',
  ready: '#16a34a',
  served: '#2a9d9f',
  cancelled: '#dc2626',
}

export function OwnerDashboardPage() {
  useDocumentTitle('POS Dashboard')

  const cafe = useAuthStore((s) => s.cafe)
  const { searchQuery, setSearchQuery, setSearchPlaceholder } = useStaffShell()

  const [dashboard, setDashboard] = useState(null)
  const [topItemsData, setTopItemsData] = useState([])
  const [ordersForTrend, setOrdersForTrend] = useState([])
  const [liveQueue, setLiveQueue] = useState([])
  const [nowMs, setNowMs] = useState(() => Date.now())

  const [days, setDays] = useState('30')
  const [limit, setLimit] = useState('10')

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedOrder, setSelectedOrder] = useState(null)

  useEffect(() => {
    setSearchPlaceholder('Search menu items...')
  }, [setSearchPlaceholder])

  const fetchAllOrdersForTrend = useCallback(async () => {
    const first = await ownerApi.listOrders({ limit: 100, offset: 0 })
    let collected = first.orders || []
    const total = first.total || 0
    for (let nextOffset = 100; nextOffset < Math.min(total, 400); nextOffset += 100) {
      const page = await ownerApi.listOrders({ limit: 100, offset: nextOffset })
      collected = collected.concat(page.orders || [])
    }
    return collected
  }, [])

  const loadDashboard = useCallback(async () => {
    try {
      const [dashRes, topRes, trendOrders, queueRes] = await Promise.all([
        ownerApi.getDashboard(),
        ownerApi.getTopItems({ days: Number(days), limit: Number(limit) }),
        fetchAllOrdersForTrend(),
        managerApi.getOrdersQueue({ limit: 25 }),
      ])
      setDashboard(dashRes)
      setTopItemsData(topRes.top_items || [])
      setOrdersForTrend(trendOrders)
      setLiveQueue(queueRes.orders || [])
      setNowMs(Date.now())
      setError('')
    } catch (err) {
      setError(parseApiError(err, 'Failed to load owner dashboard').message)
    } finally {
      setLoading(false)
    }
  }, [days, limit, fetchAllOrdersForTrend])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadDashboard()
    })
    return () => {
      active = false
    }
  }, [loadDashboard])

  const { isRefreshing, lastUpdated, refreshNow } = usePolling(loadDashboard, 10000, {
    enabled: true,
    immediate: false,
  })

  const currency = dashboard?.revenue?.currency || cafe?.currency || 'INR'

  const nonCancelledCount = useMemo(() => {
    if (!dashboard?.orders) return 0
    return Math.max(0, (dashboard.orders.total || 0) - (dashboard.orders.cancelled || 0))
  }, [dashboard])

  const averageOrderValue = useMemo(() => {
    if (!dashboard?.revenue || nonCancelledCount === 0) return 0
    return Number(dashboard.revenue.total_revenue || 0) / nonCancelledCount
  }, [dashboard, nonCancelledCount])

  const statusChartData = useMemo(() => {
    const o = dashboard?.orders
    if (!o) return []
    return [
      { key: 'pending', name: 'Pending', count: o.pending || 0, color: STATUS_COLORS.pending },
      { key: 'preparing', name: 'Preparing', count: o.preparing || 0, color: STATUS_COLORS.preparing },
      { key: 'ready', name: 'Ready', count: o.ready || 0, color: STATUS_COLORS.ready },
      { key: 'served', name: 'Served', count: o.served || 0, color: STATUS_COLORS.served },
      { key: 'cancelled', name: 'Cancelled', count: o.cancelled || 0, color: STATUS_COLORS.cancelled },
    ]
  }, [dashboard])

  const revenueTrendData = useMemo(() => {
    const daysInt = Number(days) || 30
    const cutoffMs = nowMs - daysInt * 24 * 60 * 60 * 1000
    const grouped = new Map()

    for (const order of ordersForTrend) {
      if (order.status === 'cancelled' || !order.created_at) continue
      const dt = new Date(order.created_at)
      if (Number.isNaN(dt.getTime()) || dt.getTime() < cutoffMs) continue
      const key = dt.toISOString().slice(0, 10)
      const prev = grouped.get(key) || { date: key, revenue: 0, orders: 0 }
      prev.revenue = Number((prev.revenue + Number(order.total || 0)).toFixed(2))
      prev.orders += 1
      grouped.set(key, prev)
    }

    return Array.from(grouped.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((entry) => ({
        ...entry,
        label: new Date(`${entry.date}T00:00:00`).toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
        }),
      }))
  }, [ordersForTrend, days, nowMs])

  if (loading && !dashboard) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-[12px]" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Skeleton className="lg:col-span-5 h-96 w-full rounded-[12px]" />
          <Skeleton className="lg:col-span-7 h-96 w-full rounded-[12px]" />
        </div>
      </div>
    )
  }

  if (error && !dashboard) {
    return <ErrorState title="Dashboard unavailable" message={error} onRetry={refreshNow} />
  }

  return (
    <div className="space-y-6">
      {/* Stat Cards Row (Customers hidden: GET /owner/dashboard exposes no customer count API) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard
          label="Total Sales"
          value={formatCurrency(dashboard?.revenue?.total_revenue, currency)}
          subtext={`Today: ${formatCurrency(dashboard?.revenue?.today_revenue, currency)} • Paid: ${formatCurrency(dashboard?.revenue?.paid_revenue, currency)}`}
          icon={IndianRupee}
          tone="accent"
          trendTone="positive"
        />
        <StatCard
          label="Orders"
          value={dashboard?.orders?.total ?? 0}
          subtext={`Today: ${dashboard?.orders?.today_total ?? 0} • Active: ${dashboard?.orders?.active ?? 0} • Served: ${dashboard?.orders?.served ?? 0}`}
          icon={ShoppingBag}
          tone="accent"
        />
        <StatCard
          label="Avg. Order Value"
          value={formatCurrency(averageOrderValue, currency)}
          subtext={`Across ${nonCancelledCount} non-cancelled order(s)`}
          icon={TrendingUp}
          tone="accent"
        />
      </div>

      {/* Primary Two-Panel POS Register (Bite Byte layout) */}
      <PosRegisterPanel
        roleApi={ownerApi}
        cafe={cafe}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onOrderCompleted={refreshNow}
      />

      {/* Analytics & Live Feed Section Below POS */}
      <section className="space-y-5 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-[var(--bb-primary)]" aria-hidden="true" />
            <h3 className="text-lg font-bold text-[var(--text-primary)]">
              Analytics &amp; Live Order Feed
            </h3>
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

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <section className="lg:col-span-2 rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 space-y-4 shadow-[var(--shadow-card)]">
            <div>
              <h4 className="text-base font-bold text-[var(--text-primary)]">Revenue Trend</h4>
              <p className="text-xs text-[var(--text-secondary)]">
                Daily non-cancelled revenue computed from real cafe orders (last {days} days)
              </p>
            </div>

            {revenueTrendData.length === 0 ? (
              <EmptyState
                title="No revenue history in range"
                description="Placed non-cancelled orders will populate the daily revenue trend."
              />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={revenueTrendData}
                    margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="biteByteRevGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2A9D9F" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#2A9D9F" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E4E9EC" opacity={0.8} />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748B' }} />
                    <YAxis tick={{ fontSize: 12, fill: '#64748B' }} />
                    <Tooltip
                      formatter={(val) => [formatCurrency(val, currency), 'Revenue']}
                      contentStyle={{
                        borderRadius: '10px',
                        borderColor: '#E4E9EC',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      stroke="#2A9D9F"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#biteByteRevGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <section className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 space-y-4 shadow-[var(--shadow-card)]">
            <div>
              <h4 className="text-base font-bold text-[var(--text-primary)]">Orders by Status</h4>
              <p className="text-xs text-[var(--text-secondary)]">All-time status breakdown</p>
            </div>

            {(dashboard?.orders?.total || 0) === 0 ? (
              <EmptyState
                title="No orders yet"
                description="Status distribution appears once orders arrive."
              />
            ) : (
              <>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={statusChartData.filter((d) => d.count > 0)}
                        dataKey="count"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={78}
                        paddingAngle={3}
                      >
                        {statusChartData
                          .filter((d) => d.count > 0)
                          .map((entry) => (
                            <Cell key={entry.key} fill={entry.color} />
                          ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {statusChartData.map((s) => (
                    <div
                      key={s.key}
                      className="flex items-center justify-between gap-2 rounded-[8px] bg-[var(--surface-bg)] px-2.5 py-1.5"
                    >
                      <span className="flex items-center gap-1.5 font-medium">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: s.color }}
                        />
                        {s.name}
                      </span>
                      <span className="font-bold tabular-nums">{s.count}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <section className="lg:col-span-2 rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 space-y-4 shadow-[var(--shadow-card)]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-base font-bold text-[var(--text-primary)]">
                  Top Selling Items
                </h4>
                <p className="text-xs text-[var(--text-secondary)]">
                  Ranked by units sold (excluding cancelled orders)
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Select
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                  aria-label="Days window"
                >
                  <option value="7">Last 7 days</option>
                  <option value="30">Last 30 days</option>
                  <option value="90">Last 90 days</option>
                  <option value="365">Last 365 days</option>
                </Select>
                <Select
                  value={limit}
                  onChange={(e) => setLimit(e.target.value)}
                  aria-label="Top items limit"
                >
                  <option value="5">Top 5</option>
                  <option value="10">Top 10</option>
                  <option value="20">Top 20</option>
                </Select>
              </div>
            </div>

            {topItemsData.length === 0 ? (
              <EmptyState
                title="No item sales in this window"
                description="Complete orders to see best-selling menu items."
              />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={topItemsData}
                    margin={{ top: 10, right: 12, left: 0, bottom: 16 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E4E9EC" opacity={0.8} />
                    <XAxis
                      dataKey="item_name"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      interval={0}
                      angle={-12}
                      textAnchor="end"
                      height={50}
                    />
                    <YAxis tick={{ fontSize: 12, fill: '#64748B' }} />
                    <Tooltip
                      formatter={(val, name) =>
                        name === 'revenue'
                          ? [formatCurrency(val, currency), 'Revenue']
                          : [val, 'Units Sold']
                      }
                      contentStyle={{ borderRadius: '10px', borderColor: '#E4E9EC' }}
                    />
                    <Bar
                      dataKey="quantity_sold"
                      name="quantity_sold"
                      fill="#2A9D9F"
                      radius={[8, 8, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <section className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 space-y-4 shadow-[var(--shadow-card)] flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[var(--bb-primary)]" aria-hidden="true" />
                <h4 className="text-base font-bold text-[var(--text-primary)]">Live Order Feed</h4>
              </div>
              <Link
                to="/owner/orders"
                className="text-xs font-semibold text-[var(--bb-primary)] hover:underline"
              >
                All Orders →
              </Link>
            </div>

            {liveQueue.length === 0 ? (
              <EmptyState
                icon={ChefHat}
                title="No active tickets"
                description="Live queue updates every 10 seconds."
              />
            ) : (
              <div className="space-y-2.5 overflow-y-auto max-h-80 pr-1">
                {liveQueue.map((order) => {
                  const meta = ORDER_STATUS_META[order.status] || {
                    label: order.status,
                    tone: 'neutral',
                  }
                  return (
                    <button
                      key={order.order_id}
                      type="button"
                      onClick={() => setSelectedOrder(order)}
                      className="w-full text-left rounded-[10px] border border-[var(--surface-border)] hover:bg-[var(--surface-bg)] p-3 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm">#{order.order_id}</span>
                          <Badge tone={meta.tone} dot>
                            {meta.label}
                          </Badge>
                        </div>
                        <p className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                          {order.table_no ? `Table ${order.table_no}` : 'Counter'} •{' '}
                          {order.items?.length || 0} item(s) • {formatTime(order.created_at)}
                        </p>
                      </div>
                      <span className="font-bold text-sm shrink-0 tabular-nums">
                        {formatCurrency(order.total, currency)}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </section>
        </div>
      </section>

      <OrderDetailDrawer
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        order={selectedOrder}
        roleApi={ownerApi}
        currency={currency}
        onUpdated={(updated) => {
          setSelectedOrder(updated)
          loadDashboard()
        }}
      />
    </div>
  )
}
