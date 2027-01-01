import { useCallback, useEffect, useState } from 'react'
import { Download, RefreshCw, TrendingUp } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import toast from 'react-hot-toast'
import { foodCourtApi } from '../../../api'
import {
  Button,
  EmptyState,
  ErrorState,
  Input,
  Skeleton,
  StatCard,
  Table,
} from '../../../components'
import { useDocumentTitle } from '../../../hooks/useDocumentTitle'
import { parseApiError } from '../../../utils/apiErrors'
import { formatCurrency } from '../../../utils/formatters'

export function FcManagerReportsPage() {
  useDocumentTitle('Food Court Reports')

  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [days, setDays] = useState(30)

  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)

  const loadReports = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = { days }
      if (dateFrom) params.date_from = dateFrom
      if (dateTo) params.date_to = dateTo
      const res = await foodCourtApi.getReports(params)
      setReport(res.report)
    } catch (err) {
      setError(parseApiError(err, 'Failed to load reports').message)
    } finally {
      setLoading(false)
    }
  }, [dateFrom, dateTo, days])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadReports()
    })
    return () => {
      active = false
    }
  }, [loadReports])

  const handleExportCsv = async () => {
    setExporting(true)
    try {
      const params = { days }
      if (dateFrom) params.date_from = dateFrom
      if (dateTo) params.date_to = dateTo
      const blob = await foodCourtApi.exportReportsCsv(params)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `food-court-report-${dateFrom || `${days}d`}.csv`
      link.click()
      URL.revokeObjectURL(url)
      toast.success('CSV report downloaded')
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to export CSV').message)
    } finally {
      setExporting(false)
    }
  }

  const columns = [
    { key: 'name', header: 'Stall', render: (r) => <span className="font-bold">{r.name}</span> },
    { key: 'cuisine', header: 'Cuisine', render: (r) => r.cuisine || '—' },
    { key: 'total_orders', header: 'Orders' },
    { key: 'cancelled_orders', header: 'Cancelled' },
    { key: 'revenue', header: 'Revenue', render: (r) => formatCurrency(r.revenue) },
    { key: 'paid_revenue', header: 'Paid', render: (r) => formatCurrency(r.paid_revenue) },
    { key: 'tax_collected', header: 'Tax', render: (r) => formatCurrency(r.tax_collected) },
    {
      key: 'avg_order_value',
      header: 'Avg Order',
      render: (r) => formatCurrency(r.avg_order_value),
    },
  ]

  const summary = report?.summary || {}
  const stalls = report?.stalls || []
  const peakHours = report?.peak_hours || []

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Food Court Reports</h1>
          <p className="text-sm text-[var(--text-muted)]">
            Stall-wise sales, peak hour throughput, customer footfall, and CSV export.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={loadReports}
            leftIcon={<RefreshCw className="h-4 w-4" />}
          >
            Refresh
          </Button>
          <Button
            size="sm"
            loading={exporting}
            onClick={handleExportCsv}
            leftIcon={<Download className="h-4 w-4" />}
          >
            Export CSV
          </Button>
        </div>
      </div>

      <section className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-4 flex flex-wrap items-end gap-3 shadow-[var(--shadow-card)]">
        <Input
          label="From Date"
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
        />
        <Input
          label="To Date"
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
        />
        <div className="flex items-center gap-1.5 pb-1">
          {[7, 30, 90].map((d) => (
            <Button
              key={d}
              variant={!dateFrom && !dateTo && days === d ? 'primary' : 'outline'}
              size="sm"
              onClick={() => {
                setDateFrom('')
                setDateTo('')
                setDays(d)
              }}
            >
              {d}d
            </Button>
          ))}
        </div>
      </section>

      {loading && !report ? (
        <Skeleton className="h-72 w-full rounded-2xl" />
      ) : error ? (
        <ErrorState title="Could not load reports" message={error} onRetry={loadReports} />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Total Revenue" value={formatCurrency(summary.total_revenue)} tone="accent" />
            <StatCard label="Paid Revenue" value={formatCurrency(summary.paid_revenue)} tone="success" />
            <StatCard label="Non-Cancelled Orders" value={summary.non_cancelled_orders ?? 0} />
            <StatCard label="Footfall (Unique Guests)" value={summary.unique_customers ?? 0} tone="warning" />
          </div>

          <section className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 space-y-4 shadow-[var(--shadow-card)]">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-[var(--bb-primary)]" />
              <h2 className="text-lg font-bold">Peak Hours Distribution</h2>
            </div>
            {peakHours.every((h) => h.orders === 0) ? (
              <EmptyState title="No hourly data in range" description="Orders will plot hourly traffic." />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={peakHours} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4e9ec" opacity={0.7} />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 12, fill: '#64748b' }} />
                    <Tooltip />
                    <Bar dataKey="orders" name="Orders" fill="#2a9d9f" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <Table
            columns={columns}
            rows={stalls}
            rowKey={(r) => r.cafe_id}
            emptyState={<EmptyState title="No stall sales found" />}
          />
        </>
      )}
    </div>
  )
}

