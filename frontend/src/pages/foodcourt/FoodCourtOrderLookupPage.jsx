import { useEffect, useState } from 'react'
import { ArrowRight, Receipt, Search, ShoppingBag } from 'lucide-react'
import { Link, useOutletContext, useParams } from 'react-router-dom'
import { foodCourtApi } from '../../api'
import { Badge, Button, EmptyState, ErrorState, Input, Skeleton } from '../../components'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { loadRecentFcOrderIds, useFoodCourtCartStore } from '../../store/foodCourtCartStore'
import { parseApiError } from '../../utils/apiErrors'
import { formatCurrency, formatDateTime } from '../../utils/formatters'
import { ORDER_STATUS_META, PAYMENT_STATUS_META } from '../../utils/orderHelpers'

export function FoodCourtOrderLookupPage() {
  const { foodCourtId } = useParams()
  const { foodCourt } = useOutletContext() || {}
  const tableNo = useFoodCourtCartStore((s) => s.tableNo)
  useDocumentTitle(foodCourt?.name ? `Orders — ${foodCourt.name}` : 'Find Food Court Orders')

  const [phone, setPhone] = useState('')
  const [table, setTable] = useState(tableNo || '')
  const [orders, setOrders] = useState([])
  const [recentOrders, setRecentOrders] = useState([])
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const ids = loadRecentFcOrderIds(foodCourtId)
    if (ids.length === 0) return undefined
    let active = true
    Promise.all(
      ids.slice(0, 5).map((id) =>
        foodCourtApi
          .getOrder(foodCourtId, id)
          .then((res) => res.food_court_order)
          .catch(() => null),
      ),
    ).then((results) => {
      if (active) setRecentOrders(results.filter(Boolean))
    })
    return () => {
      active = false
    }
  }, [foodCourtId])

  const handleLookup = async (e) => {
    e?.preventDefault()
    if (!phone.trim() && !table.trim()) {
      setError('Enter a phone number or table number to look up orders.')
      return
    }
    setLoading(true)
    setError('')
    setSearched(true)
    try {
      const params = { limit: 20 }
      if (phone.trim()) params.customer_phone = phone.trim()
      if (table.trim()) params.table_no = table.trim()
      const data = await foodCourtApi.lookupOrders(foodCourtId, params)
      setOrders(data.orders || [])
    } catch (err) {
      setError(parseApiError(err, 'Failed to look up orders').message)
      setOrders([])
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 sm:p-6 shadow-[var(--shadow-card)] space-y-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold">Track Your Food Court Order</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Look up combined orders at {foodCourt?.name} using your phone or table number.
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
            placeholder="e.g. 5"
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
          <Skeleton className="h-24 w-full rounded-2xl" />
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
                <FcOrderRow key={order.fc_order_id} foodCourtId={foodCourtId} order={order} />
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
              <FcOrderRow key={order.fc_order_id} foodCourtId={foodCourtId} order={order} />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

function FcOrderRow({ foodCourtId, order }) {
  const statusMeta = ORDER_STATUS_META[order.status] || { label: order.status, tone: 'neutral' }
  const payMeta = PAYMENT_STATUS_META[order.payment_status] || {
    label: order.payment_status,
    tone: 'neutral',
  }
  const currency = order.sub_orders?.[0]?.currency || 'INR'

  return (
    <div className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[var(--shadow-card)]">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-base">#FC-{order.fc_order_id}</span>
          <Badge tone={statusMeta.tone} dot>
            {statusMeta.label}
          </Badge>
          <Badge tone={payMeta.tone}>{payMeta.label}</Badge>
        </div>
        <p className="text-xs text-[var(--text-secondary)]">
          {order.table_no ? `Table ${order.table_no} • ` : ''}
          {order.sub_orders?.length || 0} stall(s) • {formatDateTime(order.created_at)}
        </p>
      </div>

      <div className="flex items-center justify-between sm:justify-end gap-3">
        <span className="font-bold text-base">{formatCurrency(order.total, currency)}</span>
        <Link to={`/fc/${foodCourtId}/orders/${order.fc_order_id}/bill`}>
          <Button variant="outline" size="sm" leftIcon={<Receipt className="h-4 w-4" />}>
            Bill
          </Button>
        </Link>
        <Link to={`/fc/${foodCourtId}/orders/${order.fc_order_id}`}>
          <Button size="sm" rightIcon={<ArrowRight className="h-4 w-4" />}>
            Track
          </Button>
        </Link>
      </div>
    </div>
  )
}

