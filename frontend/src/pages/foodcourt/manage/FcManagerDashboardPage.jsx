import { useCallback, useEffect, useState } from 'react'
import {
  Banknote,
  RefreshCw,
  ShoppingBag,
  Store,
  Users,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Link } from 'react-router-dom'
import { foodCourtApi } from '../../../api'
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Skeleton,
  StatCard,
} from '../../../components'
import { useDocumentTitle } from '../../../hooks/useDocumentTitle'
import { usePolling } from '../../../hooks/usePolling'
import { parseApiError } from '../../../utils/apiErrors'
import { formatCurrency, formatTime } from '../../../utils/formatters'
import { ORDER_STATUS_META } from '../../../utils/orderHelpers'

export function FcManagerDashboardPage() {
  useDocumentTitle('Food Court Dashboard')

  const [report, setReport] = useState(null)
  const [recentOrders, setRecentOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadData = useCallback(async () => {
    try {
      const [repRes, ordRes] = await Promise.all([
        foodCourtApi.getReports({ days: 30 }),
        foodCourtApi.listManagedOrders({ limit: 15, offset: 0 }),
      ])
      setReport(repRes.report)
      setRecentOrders(ordRes.orders || [])
      setError('')
    } catch (err) {
      setError(parseApiError(err, 'Failed to load food court dashboard').message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadData()
    })
    return () => {
      active = false
    }
  }, [loadData])

  const { isRefreshing, lastUpdated, refreshNow } = usePolling(loadData, 10000, {
    enabled: true,
    immediate: false,
  })

  if (loading && !report) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-80 w-full rounded-2xl" />
      </div>
    )
  }

  if (error && !report) {
    return <ErrorState title="Dashboard unavailable" message={error} onRetry={refreshNow} />
  }

  const summary = report?.summary || {}
  const stalls = report?.stalls || []
  const dailyTrend = report?.daily_trend || []

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Food Court Overview</h1>
          <p className="text-sm text-[#6d472c] dark:text-[#d6c2b0]">
            Real-time cross-stall sales, order volume, and customer footfall.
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

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Today's Sales"
          value={formatCurrency(summary.today_revenue)}
          subtext={`30d Total: ${formatCurrency(summary.total_revenue)}`}
          icon={Banknote}
          tone="accent"
        />
        <StatCard
          label="Today's Orders"
          value={summary.today_orders ?? 0}
          subtext={`30d Orders: ${summary.total_orders ?? 0} • Combined: ${summary.combined_fc_orders ?? 0}`}
          icon={ShoppingBag}
          tone="success"
        />
        <StatCard
          label="Participating Stalls"
          value={summary.total_stalls ?? 0}
          subtext={`Avg Order: ${formatCurrency(summary.avg_order_value)}`}
          icon={Store}
        />
        <StatCard
          label="Unique Customers"
          value={summary.unique_customers ?? 0}
          subtext={`${summary.active_tables_served ?? 0} table(s) served`}
          icon={Users}
          tone="warning"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 space-y-4 shadow-xs">
          <div>
            <h2 className="text-lg font-bold">Per-Stall Revenue Comparison</h2>
            <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">
              Last 30 days non-cancelled revenue across stalls
            </p>
          </div>
          {stalls.length === 0 ? (
            <EmptyState title="No stalls assigned" description="Assign cafes in Stalls Directory." />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stalls} margin={{ top: 10, right: 12, left: 0, bottom: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5d5c1" opacity={0.5} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#845a3a' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#845a3a' }} />
                  <Tooltip
                    formatter={(val, name) =>
                      name === 'revenue'
                        ? [formatCurrency(val), 'Revenue']
                        : [val, 'Orders']
                    }
                  />
                  <Bar dataKey="revenue" name="revenue" fill="#9c4a11" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 space-y-4 shadow-xs">
          <div>
            <h2 className="text-lg font-bold">Daily Food Court Trend</h2>
            <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">
              Combined daily sales across all stalls
            </p>
          </div>
          {dailyTrend.length === 0 ? (
            <EmptyState title="No sales history yet" description="Orders will appear here." />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyTrend} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5d5c1" opacity={0.5} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#845a3a' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#845a3a' }} />
                  <Tooltip formatter={(val) => [formatCurrency(val), 'Revenue']} />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#9c4a11"
                    fill="#b85d19"
                    fillOpacity={0.25}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      <section className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 space-y-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Recent Orders Across All Stalls</h2>
          <Link
            to="/foodcourt/manage/orders"
            className="text-xs font-bold text-[#9c4a11] hover:underline dark:text-[#fdba74]"
          >
            View All Orders →
          </Link>
        </div>

        {recentOrders.length === 0 ? (
          <EmptyState title="No orders yet" description="Orders from any stall appear here live." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {recentOrders.map((order) => {
              const meta = ORDER_STATUS_META[order.status] || {
                label: order.status,
                tone: 'neutral',
              }
              return (
                <div
                  key={order.order_id}
                  className="rounded-xl border border-[#efe5d8] dark:border-[#362820] bg-[#fcf9f4] dark:bg-[#1a130e] p-3.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm">#{order.order_id}</span>
                      <Badge tone={meta.tone} dot>
                        {meta.label}
                      </Badge>
                    </div>
                    <p className="text-xs font-semibold text-[#9c4a11] dark:text-[#fdba74] truncate mt-0.5">
                      {order.cafe_name}
                    </p>
                    <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">
                      {order.table_no ? `Table ${order.table_no}` : 'Counter'} •{' '}
                      {formatTime(order.created_at)}
                    </p>
                  </div>
                  <span className="font-bold text-sm shrink-0">{formatCurrency(order.total)}</span>
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}

