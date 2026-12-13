import { useCallback, useEffect, useState } from 'react'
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
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { usePolling } from '../../hooks/usePolling'
import { paymentService } from '../../services/paymentService'
import { useCartStore } from '../../store/cartStore'
import { parseApiError } from '../../utils/apiErrors'
import { formatCurrency, formatDateTime, formatTime } from '../../utils/formatters'
import {
  canCustomerCancelOrder,
  ORDER_STATUS_FLOW,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
} from '../../utils/orderHelpers'

const TRACKING_STEPS = ORDER_STATUS_FLOW.map((status) => ({
  key: status,
  label: ORDER_STATUS_META[status].label,
}))

export function OrderTrackingPage() {
  const { cafeId, orderId } = useParams()
  const { cafe } = useOutletContext() || {}
  const tableNo = useCartStore((s) => s.tableNo)
  useDocumentTitle(`Order #${orderId}`)

  const [order, setOrder] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [gatewayStatus, setGatewayStatus] = useState(null)
  const [payingOnline, setPayingOnline] = useState(false)

  useEffect(() => {
    let active = true
    paymentService.getGatewayStatus().then((status) => {
      if (active) setGatewayStatus(status)
    })
    return () => {
      active = false
    }
  }, [])

  const isTerminal =
    order?.status === 'served' || order?.status === 'cancelled'

  const fetchOrder = useCallback(async () => {
    try {
      const res = await customerApi.getOrder(cafeId, orderId)
      setOrder(res.order)
      setError('')
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to load order')
      setError(parsed.message)
    } finally {
      setLoading(false)
    }
  }, [cafeId, orderId])

  const { isRefreshing, lastUpdated, refreshNow } = usePolling(fetchOrder, 7000, {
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
          to={`/c/${cafeId}/menu${tableNo ? `?table=${encodeURIComponent(tableNo)}` : ''}`}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#6d472c] hover:text-[#9c4a11] dark:text-[#d6c2b0]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Menu
        </Link>

        <div className="flex items-center gap-2">
          {!isTerminal && (
            <span className="text-xs text-[#845a3a] dark:text-[#bc9e82]">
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

      {/* Status Stepper Card */}
      <section className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 sm:p-6 space-y-6 shadow-xs">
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
            <p className="mt-1 text-xs text-[#6d472c] dark:text-[#d6c2b0]">
              Placed {formatDateTime(order.created_at)}
              {order.table_no ? ` • Table ${order.table_no}` : ' • Counter / Takeaway'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {order.payment_status !== 'paid' &&
              order.status !== 'cancelled' &&
              gatewayStatus?.live_checkout_ready && (
                <Button
                  size="sm"
                  loading={payingOnline}
                  onClick={handlePayOnline}
                  leftIcon={<CreditCard className="h-4 w-4" />}
                >
                  {order.payment_status === 'failed'
                    ? 'Retry Online Payment'
                    : `Pay Now (${formatCurrency(order.total, currency)})`}
                </Button>
              )}
            <Link to={`/c/${cafeId}/orders/${order.order_id}/bill`}>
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

        <Stepper
          steps={TRACKING_STEPS}
          currentStepKey={order.status}
          cancelled={order.status === 'cancelled'}
        />

        {canCustomerCancelOrder(order.status) && (
          <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">
            You can cancel this order only while its status is still <strong>Pending</strong>.
          </p>
        )}
      </section>

      {/* Order Items & Totals */}
      <section className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 sm:p-6 space-y-4 shadow-xs">
        <h2 className="text-lg font-bold">Order Items</h2>
        <ul className="divide-y divide-[#efe5d8] dark:divide-[#362820]">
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
                  <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">
                    Add-ons: {item.addons.map((a) => a.name_snapshot).join(', ')}
                  </p>
                )}
                {item.notes && (
                  <p className="text-xs italic text-[#845a3a] dark:text-[#bc9e82]">
                    Note: “{item.notes}”
                  </p>
                )}
              </div>
              <span className="font-bold whitespace-nowrap">
                {formatCurrency(item.line_total, currency)}
              </span>
            </li>
          ))}
        </ul>

        <div className="border-t border-[#e5d5c1] dark:border-[#433227] pt-3 space-y-1.5 text-sm">
          <div className="flex justify-between text-[#6d472c] dark:text-[#d6c2b0]">
            <span>Subtotal</span>
            <span>{formatCurrency(order.subtotal, currency)}</span>
          </div>
          {Number(order.discount_amount) > 0 && (
            <div className="flex justify-between text-[#15803d] dark:text-[#86efac] font-semibold">
              <span>Promo ({order.discount_code})</span>
              <span>-{formatCurrency(order.discount_amount, currency)}</span>
            </div>
          )}
          <div className="flex justify-between text-[#6d472c] dark:text-[#d6c2b0]">
            <span>Tax</span>
            <span>{formatCurrency(order.tax, currency)}</span>
          </div>
          <div className="flex justify-between border-t border-[#e5d5c1] dark:border-[#433227] pt-2.5 text-base font-bold">
            <span>Total</span>
            <span>{formatCurrency(order.total, currency)}</span>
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
