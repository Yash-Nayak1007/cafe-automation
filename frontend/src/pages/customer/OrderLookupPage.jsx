import { useEffect, useState } from 'react'
import { ArrowRight, Receipt, Search, ShoppingBag } from 'lucide-react'
import { Link, useOutletContext } from 'react-router-dom'
import { customerApi } from '../../api'
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Input,
  Skeleton,
} from '../../components'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { loadRecentOrderIds, useCartStore } from '../../store/cartStore'
import { parseApiError } from '../../utils/apiErrors'
import { useOutletRouteContext } from '../../utils/customerPaths'
import { formatCurrency, formatDateTime } from '../../utils/formatters'
import { ORDER_STATUS_META, PAYMENT_STATUS_META } from '../../utils/orderHelpers'

export function OrderLookupPage() {
  const { cafeId, basePath } = useOutletRouteContext()
  const { cafe } = useOutletContext() || {}
  const outletBase = basePath || `/c/${cafeId}`
  const tableNo = useCartStore((s) => s.tableNo)
  useDocumentTitle(cafe?.name ? `Track Orders — ${cafe.name}` : 'Find My Orders')

  const [phone, setPhone] = useState('')
  const [table, setTable] = useState(tableNo || '')
  const [orders, setOrders] = useState([])
  const [recentOrders, setRecentOrders] = useState([])
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState(false)
  const [error, setError] = useState('')

  const currency = cafe?.currency || 'INR'

  useEffect(() => {
    const ids = loadRecentOrderIds(cafeId)
    if (ids.length === 0) return undefined
    let active = true
    Promise.all(
      ids.slice(0, 5).map((id) =>
        customerApi
          .getOrder(cafeId, id)
          .then((res) => res.order)
          .catch(() => null),
      ),
    ).then((results) => {
      if (active) {
        setRecentOrders(results.filter(Boolean))
      }
    })
    return () => {
      active = false
    }
  }, [cafeId])

  const handleLookup = async (e) => {
    e?.preventDefault()
    if (!phone.trim() && !table.trim()) {
      setError('Enter either a phone number or table number to look up orders.')
      return
    }
    setLoading(true)
    setError('')
    setSearched(true)
    try {
      const params = { limit: 20 }
      if (phone.trim()) params.customer_phone = phone.trim()
      if (table.trim()) params.table_no = table.trim()
      const data = await customerApi.lookupOrders(cafeId, params)
      setOrders(data.orders || [])
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to look up orders')
      setError(parsed.message)
      setOrders([])
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 sm:p-6 shadow-[var(--shadow-card)] space-y-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold">Track Your Order</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Look up orders at {cafe?.name} using your phone number or table number.
          </p>
        </div>

        <form onSubmit={handleLookup} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <Input
            label="Phone Number"
            type="tel"
            placeholder="e.g. 9998887776"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <Input
            label="Table Number"
            placeholder="e.g. T5"
            value={table}
            onChange={(e) => setTable(e.target.value)}
          />
          <Button
            type="submit"
            size="lg"
            loading={loading}
            leftIcon={<Search className="h-4 w-4" />}
          >
            Find Orders
          </Button>
        </form>
      </section>

      {error && <ErrorState title="Lookup Error" message={error} onRetry={handleLookup} />}

      {loading && (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full rounded-[12px]" />
          <Skeleton className="h-24 w-full rounded-[12px]" />
        </div>
      )}

      {!loading && searched && !error && (
        <section className="space-y-3">
          <h2 className="text-base font-bold">Search Results ({orders.length})</h2>
          {orders.length === 0 ? (
            <EmptyState
              icon={ShoppingBag}
              title="No matching orders found"
              description="Check the phone number or table number you entered at checkout."
            />
          ) : (
            <div className="space-y-3">
              {orders.map((order) => (
                <OrderSummaryRow
                  key={order.order_id}
                  outletBase={outletBase}
                  order={order}
                  currency={currency}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {recentOrders.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-bold">Recent Orders on This Device</h2>
          <div className="space-y-3">
            {recentOrders.map((order) => (
              <OrderSummaryRow
                key={order.order_id}
                outletBase={outletBase}
                order={order}
                currency={currency}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

function OrderSummaryRow({ outletBase, order, currency }) {
  const statusMeta = ORDER_STATUS_META[order.status] || { label: order.status, tone: 'neutral' }
  const payMeta = PAYMENT_STATUS_META[order.payment_status] || {
    label: order.payment_status,
    tone: 'neutral',
  }

  return (
    <div className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[var(--shadow-card)]">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          {order.token_label && (
            <span className="rounded-[8px] bg-[var(--bb-primary)] text-white px-2.5 py-0.5 text-xs font-extrabold">
              {order.token_label}
            </span>
          )}
          <span className="font-bold text-base">Order #{order.order_id}</span>
          <Badge tone={statusMeta.tone} dot>
            {statusMeta.label}
          </Badge>
          <Badge tone={payMeta.tone}>{payMeta.label}</Badge>
        </div>
        <p className="text-xs text-[var(--text-secondary)]">
          {order.table_no ? `Table ${order.table_no} • ` : ''}
          {formatDateTime(order.created_at)} • {order.items?.length || 0} item(s)
        </p>
      </div>

      <div className="flex items-center justify-between sm:justify-end gap-3">
        <span className="font-bold text-base tabular-nums">{formatCurrency(order.total, currency)}</span>
        <Link to={`${outletBase}/orders/${order.order_id}/bill`}>
          <Button variant="outline" size="sm" leftIcon={<Receipt className="h-4 w-4" />}>
            Bill
          </Button>
        </Link>
        <Link to={`${outletBase}/orders/${order.order_id}`}>
          <Button size="sm" rightIcon={<ArrowRight className="h-4 w-4" />}>
            Track
          </Button>
        </Link>
      </div>
    </div>
  )
}
