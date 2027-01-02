import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, CreditCard, Receipt, RefreshCw, XCircle } from 'lucide-react'
import toast from 'react-hot-toast'
import { Link, useOutletContext, useParams } from 'react-router-dom'
import { customerApi } from '../../api'
import {
  Badge,
  Button,
  ConfirmDialog,
  ErrorState,
  Skeleton,
  Stepper,
} from '../../components'
import { OrderReadyAlertControls } from '../../components/customer/OrderReadyAlertControls'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { usePolling } from '../../hooks/usePolling'
import { paymentService } from '../../services/paymentService'
import { useCartStore } from '../../store/cartStore'
import { parseApiError } from '../../utils/apiErrors'
import { useOutletRouteContext } from '../../utils/customerPaths'
import { formatCurrency, formatDateTime, formatTime } from '../../utils/formatters'
import { triggerNativeReadyNotification } from '../../utils/notifications'
import {
  canCustomerCancelOrder,
  ORDER_STATUS_FLOW,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
} from '../../utils/orderHelpers'
import { startReadyBuzzer } from '../../utils/sound'

const TRACKING_STEPS = ORDER_STATUS_FLOW.map((status) => ({
  key: status,
  label: ORDER_STATUS_META[status].label,
}))

export function OrderTrackingPage() {
  const { orderId } = useParams()
  const { cafeId, basePath, isStallRoute } = useOutletRouteContext()
  const { cafe } = useOutletContext() || {}
  const outletBase = basePath || `/c/${cafeId}`
  const isStall = isStallRoute || cafe?.outlet_type === 'stall'
  const tableNo = useCartStore((s) => s.tableNo)
  useDocumentTitle(`Order #${orderId}`)

  const [order, setOrder] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [gatewayStatus, setGatewayStatus] = useState(null)
  const [payingOnline, setPayingOnline] = useState(false)
  const [switchingToCounter, setSwitchingToCounter] = useState(false)
  const [readyAlert, setReadyAlert] = useState(null)
  const prevStatusRef = useRef(null)

  useEffect(() => {
    if (!cafeId) return undefined
    let active = true
    paymentService.getGatewayStatus(cafeId).then((status) => {
      if (active) setGatewayStatus(status)
    })
    return () => {
      active = false
    }
  }, [cafeId])

  const isTerminal =
    order?.status === 'served' || order?.status === 'cancelled'

  const stallDisplayName = cafe?.name || `Stall #${cafeId}`

  const fetchOrder = useCallback(async () => {
    try {
      const res = await customerApi.getOrder(cafeId, orderId)
      const incoming = res.order
      setOrder(incoming)
      setError('')

      const prev = prevStatusRef.current
      prevStatusRef.current = incoming.status
      if (prev && prev !== 'ready' && incoming.status === 'ready') {
        const label = incoming.token_label || `#${incoming.order_id}`
        startReadyBuzzer()
        triggerNativeReadyNotification({
          title: 'Your Order is Ready!',
          body: `Order ${label} is ready at ${stallDisplayName}`,
          orderId: incoming.order_id,
        })
        setReadyAlert({
          tokenLabel: label,
          stallName: stallDisplayName,
          pickupCode: incoming.pickup_code || null,
        })
      }
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to load order')
      setError(parsed.message)
    } finally {
      setLoading(false)
    }
  }, [cafeId, orderId, stallDisplayName])

  const { isRefreshing, lastUpdated, refreshNow } = usePolling(fetchOrder, 5000, {
    enabled: !isTerminal,
    immediate: true,
  })

  const handleCancelOrder = async () => {
    setCancelling(true)
    try {
      const res = await customerApi.cancelOrder(cafeId, orderId)
      setOrder(res.order)
      setCancelOpen(false)
      toast.success('Order cancelled')
    } catch (err) {
      const parsed = parseApiError(err, 'Could not cancel order')
      toast.error(parsed.message)
      await fetchOrder()
    } finally {
      setCancelling(false)
    }
  }

  const handlePayOnline = async () => {
    if (!order) return
    setPayingOnline(true)
    const result = await paymentService.initiateRazorpayPayment({
      cafeId,
      order,
      cafe,
    })
    setPayingOnline(false)

    if (result.status === 'paid') {
      if (result.order) setOrder(result.order)
      else await fetchOrder()
      toast.success('Payment verified!')
    } else if (result.status === 'failed') {
      if (result.order) setOrder(result.order)
      toast.error(result.reason || 'Payment failed')
    } else if (result.status === 'cancelled_by_user') {
      toast('Payment cancelled')
    } else if (result.reason) {
      toast.error(result.reason)
    }
  }

  const handleSwitchToCounter = async () => {
    if (!order) return
    setSwitchingToCounter(true)
    try {
      const res = await customerApi.switchOrderToCounter(cafeId, order.order_id)
      setOrder(res.order)
      toast.success('Switched to Pay at Counter — order sent to kitchen!')
    } catch (err) {
      toast.error(parseApiError(err, 'Could not switch to Pay at Counter').message)
    } finally {
      setSwitchingToCounter(false)
    }
  }

  if (loading && !order) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-56 w-full rounded-2xl" />
      </div>
    )
  }

  if (error && !order) {
    return <ErrorState title="Order unavailable" message={error} onRetry={refreshNow} />
  }

  if (!order) return null

  const currency = cafe?.currency || 'INR'
  const statusMeta = ORDER_STATUS_META[order.status] || { label: order.status, tone: 'neutral' }
  const payMeta = PAYMENT_STATUS_META[order.payment_status] || {
    label: order.payment_status,
    tone: 'neutral',
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={`${outletBase}/menu${!isStall && tableNo ? `?table=${encodeURIComponent(tableNo)}` : ''}`}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--bb-primary)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Menu
        </Link>

        <div className="flex items-center gap-2">
          {!isTerminal && (
            <span className="text-xs text-[var(--text-secondary)]">
              {lastUpdated ? `Synced ${formatTime(lastUpdated.toISOString())}` : 'Live polling'}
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

      {/* Ready Buzzer & Push Notification Bar + Full-Screen Overlay */}
      {!isTerminal && (
        <OrderReadyAlertControls
          orderIds={[order.order_id]}
          readyAlert={readyAlert}
          onDismissReadyAlert={() => setReadyAlert(null)}
        />
      )}

      {/* Status Stepper Card */}
      <section className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 sm:p-6 space-y-6 shadow-[var(--shadow-card)]">
        {(order.token_label || order.pickup_code) && order.status !== 'cancelled' && (
          <div className="rounded-[var(--radius-card)] border border-[var(--bb-primary-border)] bg-[var(--bb-primary-soft)] p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 items-center text-center sm:text-left">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Your Order Token
              </p>
              <p className="mt-1 text-4xl sm:text-5xl font-black tracking-tight text-[var(--text-primary)]">
                {order.token_label || `#${order.order_id}`}
              </p>
            </div>
            {order.pickup_code && (
              <div className="sm:border-l sm:border-[var(--bb-primary-border)] sm:pl-5">
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  Counter Pickup Code
                </p>
                <p className="mt-1 text-3xl sm:text-4xl font-black tracking-widest text-[var(--bb-primary-active)]">
                  {order.pickup_code}
                </p>
                <p className="mt-0.5 text-xs font-medium text-[var(--text-secondary)]">
                  Show this code at the counter when collecting.
                </p>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold">Order #{order.order_id}</h1>
              <Badge tone={statusMeta.tone} dot>
                {statusMeta.label}
              </Badge>
              <Badge tone={payMeta.tone}>{payMeta.label}</Badge>
              {order.razorpay_payment_id && (
                <Badge tone="info">RZP: {order.razorpay_payment_id}</Badge>
              )}
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Placed {formatDateTime(order.created_at)}
              {order.table_no ? ` • Table ${order.table_no}` : ' • Counter / Takeaway'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {order.payment_status !== 'paid' &&
              order.status !== 'cancelled' &&
              gatewayStatus?.configured && (
                <Button
                  size="sm"
                  variant="success"
                  loading={payingOnline}
                  onClick={handlePayOnline}
                  leftIcon={<CreditCard className="h-4 w-4" />}
                >
                  {order.payment_status === 'failed'
                    ? 'Retry Online Payment'
                    : `Pay now online (${formatCurrency(order.total, currency)})`}
                </Button>
              )}
            <Link to={`${outletBase}/orders/${order.order_id}/bill`}>
              <Button variant="secondary" size="sm" leftIcon={<Receipt className="h-4 w-4" />}>
                View Bill / PDF
              </Button>
            </Link>
            {canCustomerCancelOrder(order.status) && (
              <Button
                variant="danger"
                size="sm"
                onClick={() => setCancelOpen(true)}
                leftIcon={<XCircle className="h-4 w-4" />}
              >
                Cancel Order
              </Button>
            )}
          </div>
        </div>

        {order.payment_mode === 'online' &&
          order.payment_status !== 'paid' &&
          order.status === 'pending' && (
            <div className="rounded-xl border border-[#fecaca] bg-[#fef2f2] dark:border-[#7f1d1d] dark:bg-[#3b1518] px-4 py-3 text-xs text-[#b91c1c] dark:text-[#fca5a5] flex flex-wrap items-center justify-between gap-3">
              <p>
                <strong>Waiting for online payment:</strong> This order will be sent to the kitchen
                after payment succeeds, or you can switch to Pay at Counter.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {gatewayStatus?.configured && (
                  <Button size="sm" variant="primary" loading={payingOnline} onClick={handlePayOnline}>
                    {order.payment_status === 'failed' ? 'Retry Payment' : 'Pay Now Online'}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  loading={switchingToCounter}
                  onClick={handleSwitchToCounter}
                >
                  Switch to Pay at Counter
                </Button>
              </div>
            </div>
          )}

        {order.payment_mode === 'counter' &&
          order.payment_status !== 'paid' &&
          order.status !== 'cancelled' && (
            <div className="rounded-xl border border-[#fcd34d] bg-[#fefce8] dark:border-[#78350f] dark:bg-[#2d210b] px-4 py-3 text-xs text-[#92400e] dark:text-[#fcd34d] flex flex-wrap items-center justify-between gap-3">
              <p>
                <strong>Pay at counter selected:</strong> Show token{' '}
                <strong>{order.token_label || `#${order.order_id}`}</strong> and pay{' '}
                <strong>{formatCurrency(order.total, currency)}</strong> at pickup — or pay online
                now to skip the counter queue.
              </p>
              {gatewayStatus?.configured && (
                <Button size="sm" variant="primary" loading={payingOnline} onClick={handlePayOnline}>
                  Pay now online
                </Button>
              )}
            </div>
          )}

        <Stepper
          steps={TRACKING_STEPS}
          currentStepKey={order.status}
          cancelled={order.status === 'cancelled'}
        />

        {canCustomerCancelOrder(order.status) && (
          <p className="text-xs text-[var(--text-secondary)]">
            You can cancel this order only while its status is still <strong>Pending</strong>.
          </p>
        )}
      </section>

      {/* Order Items & Totals */}
      <section className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 sm:p-6 space-y-4 shadow-[var(--shadow-card)]">
        <h2 className="text-lg font-bold">Order Items</h2>
        <ul className="divide-y divide-[var(--surface-border)]">
          {(order.items || []).map((item) => (
            <li
              key={item.order_item_id}
              className="py-3 flex items-start justify-between gap-4 text-sm"
            >
              <div className="space-y-0.5">
                <p className="font-semibold">
                  {item.quantity} × {item.item_name_snapshot}
                  {item.variant_snapshot ? ` (${item.variant_snapshot})` : ''}
                </p>
                {item.addons?.length > 0 && (
                  <p className="text-xs text-[var(--text-secondary)]">
                    Add-ons: {item.addons.map((a) => a.name_snapshot).join(', ')}
                  </p>
                )}
                {item.notes && (
                  <p className="text-xs italic text-[var(--bb-primary)]">
                    Note: “{item.notes}”
                  </p>
                )}
              </div>
              <span className="font-bold whitespace-nowrap tabular-nums">
                {formatCurrency(item.line_total, currency)}
              </span>
            </li>
          ))}
        </ul>

        <div className="border-t border-[var(--surface-border)] pt-3 space-y-1.5 text-sm">
          <div className="flex justify-between text-[var(--text-secondary)]">
            <span>Subtotal</span>
            <span className="tabular-nums">{formatCurrency(order.subtotal, currency)}</span>
          </div>
          {Number(order.discount_amount) > 0 && (
            <div className="flex justify-between text-[#16a34a] font-semibold">
              <span>Promo ({order.discount_code})</span>
              <span className="tabular-nums">-{formatCurrency(order.discount_amount, currency)}</span>
            </div>
          )}
          <div className="flex justify-between text-[var(--text-secondary)]">
            <span>Tax</span>
            <span className="tabular-nums">{formatCurrency(order.tax, currency)}</span>
          </div>
          <div className="flex justify-between border-t border-[var(--surface-border)] pt-2.5 text-base font-bold">
            <span>Total</span>
            <span className="tabular-nums">{formatCurrency(order.total, currency)}</span>
          </div>
        </div>
      </section>

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={handleCancelOrder}
        loading={cancelling}
        title={`Cancel Order #${order.order_id}?`}
        message="This will cancel your pending order before kitchen preparation starts. This action cannot be undone."
        confirmLabel="Yes, Cancel Order"
      />
    </div>
  )
}
