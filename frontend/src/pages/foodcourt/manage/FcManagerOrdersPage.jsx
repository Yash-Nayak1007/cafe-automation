import { useCallback, useEffect, useState } from 'react'
import { Pause, Play, RefreshCw, ShoppingBag } from 'lucide-react'
import toast from 'react-hot-toast'
import { foodCourtApi } from '../../../api'
import {
  Badge,
  Button,
  Drawer,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Table,
} from '../../../components'
import { useDebounce } from '../../../hooks/useDebounce'
import { useDocumentTitle } from '../../../hooks/useDocumentTitle'
import { usePolling } from '../../../hooks/usePolling'
import { parseApiError } from '../../../utils/apiErrors'
import { formatCurrency, formatDateTime, formatTime } from '../../../utils/formatters'
import { ORDER_STATUS_META, PAYMENT_STATUS_META } from '../../../utils/orderHelpers'

export function FcManagerOrdersPage() {
  useDocumentTitle('Food Court Orders')

  const [viewMode, setViewMode] = useState('stalls') // 'stalls' | 'combined'
  const [stalls, setStalls] = useState([])

  const [orders, setOrders] = useState([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const limit = 20

  const [stallFilter, setStallFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [paymentFilter, setPaymentFilter] = useState('')
  const [tableFilter, setTableFilter] = useState('')
  const debouncedTable = useDebounce(tableFilter, 300)

  const [liveFeed, setLiveFeed] = useState(true)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedOrder, setSelectedOrder] = useState(null)
  const [settling, setSettling] = useState(false)

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (!active) return
      foodCourtApi
        .listStalls()
        .then((res) => {
          if (active) setStalls(res.stalls || [])
        })
        .catch(() => {})
    })
    return () => {
      active = false
    }
  }, [])

  const fetchOrders = useCallback(async () => {
    try {
      const params = { limit, offset }
      if (statusFilter) params.status = statusFilter
      if (paymentFilter) params.payment_status = paymentFilter
      if (debouncedTable.trim()) params.table_no = debouncedTable.trim()
      if (viewMode === 'stalls' && stallFilter) params.cafe_id = stallFilter

      const data =
        viewMode === 'combined'
          ? await foodCourtApi.listManagedFcOrders(params)
          : await foodCourtApi.listManagedOrders(params)
      setOrders(data.orders || [])
      setTotal(data.total || 0)
      setError('')
    } catch (err) {
      setError(parseApiError(err, 'Failed to load orders').message)
    } finally {
      setLoading(false)
    }
  }, [viewMode, offset, stallFilter, statusFilter, paymentFilter, debouncedTable])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (!active) return
      setLoading(true)
      fetchOrders()
    })
    return () => {
      active = false
    }
  }, [fetchOrders])

  const { isRefreshing, lastUpdated, refreshNow } = usePolling(fetchOrders, 8000, {
    enabled: liveFeed,
    immediate: false,
  })

  const handleMarkFcPaid = async (fcOrderId) => {
    setSettling(true)
    try {
      const res = await foodCourtApi.updateFcOrderPayment(fcOrderId, {
        payment_status: 'paid',
        payment_method: 'counter',
      })
      toast.success(`Combined order #FC-${fcOrderId} marked paid`)
      setSelectedOrder(res.food_court_order)
      await fetchOrders()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to update payment').message)
    } finally {
      setSettling(false)
    }
  }

  const stallColumns = [
    {
      key: 'order_id',
      header: 'Order',
      render: (row) => (
        <div>
          <p className="font-bold">
            #{row.order_id}
            {row.fc_order_id ? (
              <span className="ml-1.5 text-xs font-mono text-[#9c4a11]">
                (#FC-{row.fc_order_id})
              </span>
            ) : null}
          </p>
          <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">
            {formatDateTime(row.created_at)}
          </p>
        </div>
      ),
    },
    {
      key: 'cafe_name',
      header: 'Stall',
      render: (row) => <span className="font-semibold">{row.cafe_name}</span>,
    },
    {
      key: 'guest',
      header: 'Table / Guest',
      render: (row) => (
        <div>
          <p className="font-semibold">{row.table_no ? `Table ${row.table_no}` : 'Counter'}</p>
          <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">
            {row.customer_name || 'Guest'}
            {row.customer_phone ? ` • ${row.customer_phone}` : ''}
          </p>
        </div>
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
        return <Badge tone={meta.tone}>{meta.label}</Badge>
      },
    },
    {
      key: 'total',
      header: 'Total',
      headerClassName: 'text-right',
      cellClassName: 'text-right font-bold',
      render: (row) => formatCurrency(row.total),
    },
  ]

  const combinedColumns = [
    {
      key: 'fc_order_id',
      header: 'Combined Order',
      render: (row) => (
        <div>
          <p className="font-bold">#FC-{row.fc_order_id}</p>
          <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">
            {formatDateTime(row.created_at)}
          </p>
        </div>
      ),
    },
    {
      key: 'stalls',
      header: 'Stalls',
      render: (row) => (
        <span className="text-xs font-medium">
          {(row.sub_orders || []).map((s) => s.cafe_name).join(', ')}
        </span>
      ),
    },
    {
      key: 'guest',
      header: 'Table / Guest',
      render: (row) => (
        <div>
          <p className="font-semibold">{row.table_no ? `Table ${row.table_no}` : 'Counter'}</p>
          <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">
            {row.customer_name || 'Guest'}
            {row.customer_phone ? ` • ${row.customer_phone}` : ''}
          </p>
        </div>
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
        return <Badge tone={meta.tone}>{meta.label}</Badge>
      },
    },
    {
      key: 'total',
      header: 'Total',
      headerClassName: 'text-right',
      cellClassName: 'text-right font-bold',
      render: (row) => formatCurrency(row.total),
    },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Live All-Stall Order Feed</h1>
          <p className="text-sm text-[#6d472c] dark:text-[#d6c2b0]">
            Monitor every kitchen order across stalls or settle combined food court bills.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {lastUpdated && liveFeed && (
            <span className="text-xs text-[#845a3a] dark:text-[#bc9e82]">
              Synced {formatTime(lastUpdated.toISOString())}
            </span>
          )}
          <Button
            variant={liveFeed ? 'primary' : 'outline'}
            size="sm"
            onClick={() => setLiveFeed((v) => !v)}
            leftIcon={liveFeed ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          >
            {liveFeed ? 'Live 8s' : 'Paused'}
          </Button>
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

      <div className="flex items-center gap-2">
        <Button
          variant={viewMode === 'stalls' ? 'primary' : 'outline'}
          size="sm"
          onClick={() => {
            setOffset(0)
            setViewMode('stalls')
          }}
        >
          Stall Orders Feed
        </Button>
        <Button
          variant={viewMode === 'combined' ? 'primary' : 'outline'}
          size="sm"
          onClick={() => {
            setOffset(0)
            setViewMode('combined')
          }}
        >
          Combined FC Orders
        </Button>
      </div>

      <section className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 shadow-xs">
        {viewMode === 'stalls' && (
          <Select
            label="Stall"
            value={stallFilter}
            onChange={(e) => {
              setOffset(0)
              setStallFilter(e.target.value)
            }}
          >
            <option value="">All Stalls</option>
            {stalls.map((s) => (
              <option key={s.cafe_id} value={s.cafe_id}>
                {s.name}
              </option>
            ))}
          </Select>
        )}

        <Select
          label="Status"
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
          label="Payment"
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
          label="Table #"
          placeholder="e.g. 5"
          value={tableFilter}
          onChange={(e) => {
            setOffset(0)
            setTableFilter(e.target.value)
          }}
        />
      </section>

      {error ? (
        <ErrorState title="Could not load orders" message={error} onRetry={refreshNow} />
      ) : (
        <Table
          columns={viewMode === 'combined' ? combinedColumns : stallColumns}
          rows={orders}
          rowKey={(r) => (viewMode === 'combined' ? r.fc_order_id : r.order_id)}
          loading={loading}
          onRowClick={(r) => setSelectedOrder(r)}
          pagination={{ total, limit, offset, onPageChange: setOffset }}
          emptyState={
            <EmptyState
              icon={ShoppingBag}
              title="No matching orders"
              description="Orders placed across any food court stall will appear here."
            />
          }
        />
      )}

      <Drawer
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        title={
          selectedOrder
            ? selectedOrder.fc_order_id && !selectedOrder.order_id
              ? `Combined Order #FC-${selectedOrder.fc_order_id}`
              : `Stall Order #${selectedOrder.order_id}`
            : ''
        }
        subtitle={selectedOrder ? formatDateTime(selectedOrder.created_at) : ''}
        width="lg"
        footer={
          selectedOrder &&
          !selectedOrder.order_id &&
          selectedOrder.payment_status !== 'paid' && (
            <Button
              loading={settling}
              onClick={() => handleMarkFcPaid(selectedOrder.fc_order_id)}
            >
              Mark Combined Order Paid (Counter)
            </Button>
          )
        }
      >
        {selectedOrder && (
          <div className="space-y-4 text-sm">
            {selectedOrder.razorpay_payment_id && (
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="info">RZP: {selectedOrder.razorpay_payment_id}</Badge>
              </div>
            )}
            {selectedOrder.sub_orders ? (
              selectedOrder.sub_orders.map((sub) => (
                <div
                  key={sub.order_id}
                  className="rounded-xl border border-[#e5d5c1] dark:border-[#433227] p-4 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <p className="font-bold">
                      {sub.cafe_name} (#{sub.order_id})
                    </p>
                    <Badge tone={ORDER_STATUS_META[sub.status]?.tone || 'neutral'}>
                      {sub.status}
                    </Badge>
                  </div>
                  <ul className="space-y-1 text-xs">
                    {(sub.items || []).map((i) => (
                      <li key={i.order_item_id} className="flex justify-between">
                        <span>
                          {i.quantity} × {i.item_name_snapshot}
                        </span>
                        <span className="font-semibold">{formatCurrency(i.line_total)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            ) : (
              <div className="space-y-3">
                <p className="font-bold">Stall: {selectedOrder.cafe_name}</p>
                <ul className="divide-y divide-[#efe5d8] dark:divide-[#362820]">
                  {(selectedOrder.items || []).map((i) => (
                    <li key={i.order_item_id} className="py-2 flex justify-between">
                      <span>
                        {i.quantity} × {i.item_name_snapshot}
                        {i.variant_snapshot ? ` (${i.variant_snapshot})` : ''}
                      </span>
                      <span className="font-bold">{formatCurrency(i.line_total)}</span>
                    </li>
                  ))}
                </ul>
                <div className="pt-2 border-t border-[#e5d5c1] flex justify-between font-bold text-base">
                  <span>Total</span>
                  <span>{formatCurrency(selectedOrder.total)}</span>
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  )
}

