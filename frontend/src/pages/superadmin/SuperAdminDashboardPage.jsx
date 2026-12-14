import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  Banknote,
  Building2,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { superAdminApi } from '../../api'
import { Badge, Button, EmptyState, ErrorState, Skeleton, StatCard, Table } from '../../components'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { parseApiError } from '../../utils/apiErrors'
import { formatCurrency } from '../../utils/formatters'

export function SuperAdminDashboardPage() {
  useDocumentTitle('Platform Analytics')

  const [analytics, setAnalytics] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadAnalytics = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await superAdminApi.getAnalytics()
      setAnalytics(res.analytics)
    } catch (err) {
      setError(parseApiError(err, 'Failed to load platform analytics').message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadAnalytics()
    })
    return () => {
      active = false
    }
  }, [loadAnalytics])

  if (loading && !analytics) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    )
  }

  if (error && !analytics) {
    return <ErrorState title="Analytics unavailable" message={error} onRetry={loadAnalytics} />
  }

  const cafes = analytics?.cafes || {}
  const subs = analytics?.subscriptions || {}
  const gmv = analytics?.gmv || {}
  const revenueByPlan = analytics?.revenue_by_plan || []
  const topCafes = analytics?.top_cafes || []

  const topCafeColumns = [
    {
      key: 'name',
      header: 'Cafe',
      render: (r) => (
        <div>
          <p className="font-bold">{r.name}</p>
          <p className="text-xs font-mono text-[#845a3a] dark:text-[#bc9e82]">/{r.slug}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <Badge tone={r.status === 'active' ? 'success' : r.status === 'suspended' ? 'warning' : 'danger'}>
          {r.status}
        </Badge>
      ),
    },
    { key: 'orders', header: 'Orders' },
    { key: 'gmv', header: 'GMV', render: (r) => formatCurrency(r.gmv) },
    { key: 'commission', header: 'Commission', render: (r) => formatCurrency(r.commission) },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Platform Analytics</h1>
          <p className="text-sm text-[#6d472c] dark:text-[#d6c2b0]">
            MRR, SaaS subscriptions, GMV, trial conversion, and commission metrics across all tenants.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={loadAnalytics}
          leftIcon={<RefreshCw className="h-4 w-4" />}
        >
          Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Monthly Recurring Revenue"
          value={formatCurrency(analytics?.mrr)}
          subtext={`ARR: ${formatCurrency(analytics?.arr)} • Collected: ${formatCurrency(analytics?.subscription_revenue_collected)}`}
          icon={Banknote}
          tone="accent"
        />
        <StatCard
          label="Platform GMV"
          value={formatCurrency(gmv.total_gmv)}
          subtext={`${gmv.total_orders ?? 0} total orders • Commission: ${formatCurrency(gmv.commission_earned)}`}
          icon={ShoppingBag}
          tone="success"
        />
        <StatCard
          label="Cafes (Active / Total)"
          value={`${cafes.active ?? 0} / ${cafes.total ?? 0}`}
          subtext={`${cafes.suspended ?? 0} suspended • ${cafes.pending_approval ?? 0} pending`}
          icon={Building2}
        />
        <StatCard
          label="Trial Conversion Rate"
          value={`${subs.trial_conversion_rate ?? 0}%`}
          subtext={`${subs.active ?? 0} active • ${subs.trial ?? 0} trial • ${subs.churned ?? 0} churned`}
          icon={TrendingUp}
          tone="warning"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 space-y-4 shadow-xs">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-[#9c4a11]" />
            <h2 className="text-lg font-bold">MRR by Subscription Plan</h2>
          </div>
          {revenueByPlan.length === 0 ? (
            <EmptyState title="No plans configured" />
          ) : (
            <div className="h-68 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={revenueByPlan} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5d5c1" opacity={0.5} />
                  <XAxis dataKey="plan_name" tick={{ fontSize: 12, fill: '#845a3a' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#845a3a' }} />
                  <Tooltip formatter={(val) => [formatCurrency(val), 'MRR']} />
                  <Bar dataKey="mrr" fill="#9c4a11" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 space-y-4 shadow-xs">
          <h2 className="text-lg font-bold">Subscription Lifecycle Summary</h2>
          <div className="grid grid-cols-2 gap-3 text-sm">
            {[
              { label: 'Active Paid', value: subs.active ?? 0, tone: 'success' },
              { label: 'In Trial', value: subs.trial ?? 0, tone: 'info' },
              { label: 'Past Due (Grace)', value: subs.past_due ?? 0, tone: 'warning' },
              { label: 'Churned / Expired', value: subs.churned ?? 0, tone: 'danger' },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-[#efe5d8] dark:border-[#362820] bg-[#fcf9f4] dark:bg-[#1a130e] p-4 flex items-center justify-between"
              >
                <span className="font-semibold">{item.label}</span>
                <Badge tone={item.tone}>{item.value}</Badge>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">Top Performing Cafes</h2>
        <Table
          columns={topCafeColumns}
          rows={topCafes}
          rowKey={(r) => r.cafe_id}
          emptyState={<EmptyState title="No cafes with orders yet" />}
        />
      </section>
    </div>
  )
}

