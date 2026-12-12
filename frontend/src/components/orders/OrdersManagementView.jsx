import { useCallback, useEffect, useMemo, useState } from 'react'
import { Pause, Play, RefreshCw, ShoppingBag } from 'lucide-react'
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Table,
} from '../index'
import { OrderDetailDrawer } from './OrderDetailDrawer'
import { useDebounce } from '../../hooks/useDebounce'
import { usePolling } from '../../hooks/usePolling'
import { useAuthStore } from '../../store/authStore'
import { parseApiError } from '../../utils/apiErrors'
import { formatCurrency, formatDateTime, formatTime } from '../../utils/formatters'
import { ORDER_STATUS_META, PAYMENT_STATUS_META } from '../../utils/orderHelpers'

export function OrdersManagementView({
  roleApi,
  title = 'Orders Management',
  subtitle = 'Filter, inspect, update status, and settle payments.',
  enableLiveToggle = false,
  defaultLive = false,
}) {
  const cafe = useAuthStore((s) => s.cafe)
  const currency = cafe?.currency || 'INR'

  const [orders, setOrders] = useState([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const limit = 20

  const [statusFilter, setStatusFilter] = useState('')
  const [paymentFilter, setPaymentFilter] = useState('')
  const [tableFilter, setTableFilter] = useState('')
  const [phoneFilter, setPhoneFilter] = useState('')

  const debouncedTable = useDebounce(tableFilter, 300)
  const debouncedPhone = useDebounce(phoneFilter, 300)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedOrder, setSelectedOrder] = useState(null)

  const activeSelectedOrder = useMemo(() => {
    if (!selectedOrder) return null
    return orders.find((o) => o.order_id === selectedOrder.order_id) || selectedOrder
  }, [orders, selectedOrder])

  const [liveFeed, setLiveFeed] = useState(defaultLive)

  const fetchOrders = useCallback(async () => {
    try {
      const params = { limit, offset }
      if (statusFilter) params.status = statusFilter
      if (paymentFilter) params.payment_status = paymentFilter
      if (debouncedTable.trim()) params.table_no = debouncedTable.trim()
      if (debouncedPhone.trim()) params.customer_phone = debouncedPhone.trim()

      const data = await roleApi.listOrders(params)
      const nextOrders = data.orders || []
      setOrders(nextOrders)
      setTotal(data.total || 0)
      setError('')
    } catch (err) {
      setError(parseApiError(err, 'Failed to load orders').message)
    } finally {
      setLoading(false)
    }
  }, [roleApi, offset, statusFilter, paymentFilter, debouncedTable, debouncedPhone])

  useEffect(() => {
    let active = true
    Promise.resolve()
      .then(() => {
        if (!active) return null
        setLoading(true)
        return fetchOrders()
      })
    return () => {
      active = false
    }
  }, [fetchOrders])

  const { isRefreshing, lastUpdated, refreshNow } = usePolling(fetchOrders, 8000, {
    enabled: liveFeed,
    immediate: false,
  })

  const handleOrderUpdated = (updatedOrder) => {
    setSelectedOrder(updatedOrder)
    fetchOrders()
  }

  const columns = [
    {
      key: 'order_id',
      header: 'Order',
      render: (row) => (
        <div>
          <p className="font-bold">#{row.order_id}</p>
          <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">
            {formatDateTime(row.created_at)}
          </p>
        </div>
      ),
    },
    {
      key: 'guest',
      header: 'Guest / Table',
      render: (row) => (
        <div>
          <p className="font-semibold">
            {row.table_no ? `Table ${row.table_no}` : 'Counter'}
          </p>
          <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">
            {row.customer_name || 'Guest'}
            {row.customer_phone ? ` • ${row.customer_phone}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'items',
      header: 'Items',
      render: (row) => (
        <span className="text-xs font-medium text-[#6d472c] dark:text-[#d6c2b0]">
          {row.items?.length || 0} line(s)
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => {
        const meta = ORDER_STATUS_META[row.status] || { label: row.status, tone: 'neutral' }
        return (
          <Badge tone={meta.tone} dot>
            {meta.label}
          </Badge>
        )
      },
    },
    {
      key: 'payment_status',
      header: 'Payment',
      render: (row) => {
        const meta = PAYMENT_STATUS_META[row.payment_status] || {
          label: row.payment_status,
          tone: 'neutral',
        }
        return (
          <div className="space-y-0.5">
            <Badge tone={meta.tone}>{meta.label}</Badge>
            {row.payment_method && (
              <p className="text-[11px] uppercase text-[#845a3a] dark:text-[#bc9e82]">
                {row.payment_method}
              </p>
            )}
          </div>
        )
      },
    },
    {
      key: 'total',
      header: 'Total',
      headerClassName: 'text-right',
      cellClassName: 'text-right font-bold whitespace-nowrap',
      render: (row) => formatCurrency(row.total, currency),
    },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          <p className="text-sm text-[#6d472c] dark:text-[#d6c2b0]">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {lastUpdated && liveFeed && (
            <span className="text-xs text-[#845a3a] dark:text-[#bc9e82]">
              Synced {formatTime(lastUpdated.toISOString())}
            </span>
          )}
          {enableLiveToggle && (
            <Button
              variant={liveFeed ? 'primary' : 'outline'}
              size="sm"
              onClick={() => setLiveFeed((v) => !v)}
              leftIcon={liveFeed ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            >
              {liveFeed ? 'Live Feed On (8s)' : 'Live Feed Off'}
            </Button>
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

      <section className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 shadow-xs">
        <Select
          label="Order Status"
          value={statusFilter}
          onChange={(e) => {
            setOffset(0)
            setStatusFilter(e.target.value)
          }}
        >
          <option value="">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="preparing">Preparing</option>
          <option value="ready">Ready</option>
          <option value="served">Served</option>
          <option value="cancelled">Cancelled</option>
        </Select>

        <Select
          label="Payment Status"
          value={paymentFilter}
          onChange={(e) => {
            setOffset(0)
            setPaymentFilter(e.target.value)
          }}
        >
          <option value="">All Payments</option>
          <option value="pending">Pending</option>
          <option value="paid">Paid</option>
          <option value="failed">Failed</option>
        </Select>

        <Input
          label="Table Number"
          placeholder="Exact table # (e.g. T5)"
          value={tableFilter}
          onChange={(e) => {
            setOffset(0)
            setTableFilter(e.target.value)
          }}
        />

        <Input
          label="Customer Phone"
          placeholder="Exact phone number"
          value={phoneFilter}
          onChange={(e) => {
            setOffset(0)
            setPhoneFilter(e.target.value)
          }}
        />
      </section>

      {error ? (
        <ErrorState title="Could not load orders" message={error} onRetry={refreshNow} />
      ) : (
        <Table
          columns={columns}
          rows={orders}
          rowKey={(row) => row.order_id}
          loading={loading}
          onRowClick={(row) => setSelectedOrder(row)}
          pagination={{
            total,
            limit,
            offset,
            onPageChange: setOffset,
          }}
          emptyState={
            <EmptyState
              icon={ShoppingBag}
              title="No orders found"
              description="Adjust your status, payment, table, or phone filters."
            />
          }
        />
      )}

      <OrderDetailDrawer
        open={Boolean(activeSelectedOrder)}
        onClose={() => setSelectedOrder(null)}
        order={activeSelectedOrder}
        roleApi={roleApi}
        currency={currency}
        onUpdated={handleOrderUpdated}
      />
    </div>
  )
}
