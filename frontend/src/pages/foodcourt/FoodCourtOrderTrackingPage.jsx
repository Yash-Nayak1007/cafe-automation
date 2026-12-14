import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, BellRing, CreditCard, Receipt, RefreshCw, Store, XCircle } from 'lucide-react'
import toast from 'react-hot-toast'
import { Link, useOutletContext, useParams } from 'react-router-dom'
import { foodCourtApi } from '../../api'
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
import { useFoodCourtCartStore } from '../../store/foodCourtCartStore'
import { parseApiError } from '../../utils/apiErrors'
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

export function FoodCourtOrderTrackingPage() {
  const { foodCourtId, fcOrderId } = useParams()
  const { foodCourt } = useOutletContext() || {}
  const tableNo = useFoodCourtCartStore((s) => s.tableNo)
  useDocumentTitle(`Order #FC-${fcOrderId}`)

  const [fcOrder, setFcOrder] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [cancelTarget, setCancelTarget] = useState(null)
  const [cancelling, setCancelling] = useState(false)
  const [gatewayStatus, setGatewayStatus] = useState(null)
  const [payingOnline, setPayingOnline] = useState(false)
  const [readyAlert, setReadyAlert] = useState(null)

  useEffect(() => {
    let active = true
    paymentService.getGatewayStatus().then((status) => {
      if (active) setGatewayStatus(status)
    })
    return () => {
      active = false
    }
  }, [])

  const seenReadyOrderIdsRef = useRef(null)

  const isTerminal =
    fcOrder?.status === 'served' || fcOrder?.status === 'cancelled'

  const fetchOrder = useCallback(async () => {
    try {
      const res = await foodCourtApi.getOrder(foodCourtId, fcOrderId)
      const incoming = res.food_court_order
      setFcOrder(incoming)
      setError('')

      const currentReady = (incoming.sub_orders || []).filter((s) => s.status === 'ready')
      if (seenReadyOrderIdsRef.current === null) {
        seenReadyOrderIdsRef.current = new Set(currentReady.map((s) => s.order_id))
      } else {
        const newlyReady = currentReady.filter(
          (s) => !seenReadyOrderIdsRef.current.has(s.order_id),
        )
        if (newlyReady.length > 0) {
          newlyReady.forEach((s) => seenReadyOrderIdsRef.current.add(s.order_id))
          const first = newlyReady[0]
          const tokenLabel = first.token_label || `#${first.order_id}`
          const stallName = first.cafe_name || `Stall #${first.cafe_id}`
          startReadyBuzzer()
          triggerNativeReadyNotification({
            title: 'Your Order is Ready!',
            body: `Order ${tokenLabel} is ready at ${stallName}`,
            orderId: first.order_id,
          })
          setReadyAlert({
            tokenLabel,
            stallName,
            pickupCode: first.pickup_code || null,
          })
          toast.success(
            `Pickup Ready at ${newlyReady.map((s) => `${s.cafe_name} (${s.token_label || `#${s.order_id}`})`).join(', ')}!`,
            { duration: 6000 },
          )
        }
      }
    } catch (err) {
      setError(parseApiError(err, 'Unable to load food court order').message)
    } finally {
      setLoading(false)
    }
  }, [foodCourtId, fcOrderId])

  const { isRefreshing, lastUpdated, refreshNow } = usePolling(fetchOrder, 5000, {
    enabled: !isTerminal,
    immediate: true,
  })

  const handleCancelSubOrder = async () => {
    if (!cancelTarget) return
    setCancelling(true)
    try {
      const res = await foodCourtApi.cancelStallOrder(
        foodCourtId,
        fcOrderId,
        cancelTarget.order_id,
      )
      setFcOrder(res.food_court_order)
      setCancelTarget(null)
      toast.success(`Cancelled ${cancelTarget.cafe_name} order`)
    } catch (err) {
      toast.error(parseApiError(err, 'Could not cancel stall order').message)
      await fetchOrder()
    } finally {
      setCancelling(false)
    }
  }

  const handlePayOnline = async () => {
    if (!fcOrder) return
    setPayingOnline(true)
    const result = await paymentService.initiateFoodCourtRazorpayPayment({
      foodCourtId,
      fcOrder,
      foodCourt,
    })
    setPayingOnline(false)

    if (result.status === 'paid') {
      if (result.foodCourtOrder) setFcOrder(result.foodCourtOrder)
      else await fetchOrder()
      toast.success('Single combined payment verified across all stalls!')
    } else if (result.status === 'failed') {
      if (result.foodCourtOrder) setFcOrder(result.foodCourtOrder)
      toast.error(result.reason || 'Payment failed')
    } else if (result.status === 'cancelled_by_user') {
      toast('Payment cancelled')
    } else if (result.reason) {
      toast.error(result.reason)
    }
  }

  if (loading && !fcOrder) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-56 w-full rounded-2xl" />
      </div>
    )
  }

  if (error && !fcOrder) {
    return <ErrorState title="Order unavailable" message={error} onRetry={refreshNow} />
  }

  if (!fcOrder) return null

  const currency = fcOrder.sub_orders?.[0]?.currency || 'INR'
  const statusMeta = ORDER_STATUS_META[fcOrder.status] || {
    label: fcOrder.status,
    tone: 'neutral',
  }
  const payMeta = PAYMENT_STATUS_META[fcOrder.payment_status] || {
    label: fcOrder.payment_status,
    tone: 'neutral',
  }
  const readyStalls = (fcOrder.sub_orders || []).filter((s) => s.status === 'ready')

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={`/fc/${foodCourtId}${tableNo ? `?table=${encodeURIComponent(tableNo)}` : ''}`}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#6d472c] hover:text-[#9c4a11] dark:text-[#d6c2b0]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Stalls & Menu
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

      {/* Buzzer + Push Controls & Full-Screen Overlay */}
      {!isTerminal && (
        <OrderReadyAlertControls
          orderIds={(fcOrder.sub_orders || [])
            .filter((s) => !['served', 'cancelled'].includes(s.status))
            .map((s) => s.order_id)}
          readyAlert={readyAlert}
          onDismissReadyAlert={() => setReadyAlert(null)}
        />
      )}

      {/* Ready Pickup Banner */}
      {readyStalls.length > 0 && (
        <div
          role="status"
          className="rounded-2xl border-2 border-[#16a34a] bg-[#dcfce7] dark:border-[#166534] dark:bg-[#143522] p-4 flex items-start gap-3 text-[#166534] dark:text-[#86efac]"
        >
          <BellRing className="h-5 w-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-sm">Order Ready for Collection!</p>
            <p className="text-xs mt-0.5">
              Collect from counter:{' '}
              <strong>
                {readyStalls
                  .map((s) => `${s.cafe_name} (${s.token_label || `#${s.order_id}`})`)
                  .join(' • ')}
              </strong>
            </p>
          </div>
        </div>
      )}

      {/* Parent Order Summary */}
      <section className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 sm:p-6 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold">Order #FC-{fcOrder.fc_order_id}</h1>
              <Badge tone={statusMeta.tone} dot>
                {statusMeta.label}
              </Badge>
              <Badge tone={payMeta.tone}>{payMeta.label}</Badge>
              {fcOrder.razorpay_payment_id && (
                <Badge tone="info">RZP: {fcOrder.razorpay_payment_id}</Badge>
              )}
            </div>
            <p className="mt-1 text-xs text-[#6d472c] dark:text-[#d6c2b0]">
              Placed {formatDateTime(fcOrder.created_at)}
              {fcOrder.table_no ? ` • Table ${fcOrder.table_no}` : ' • Counter / Takeaway'} •{' '}
              {fcOrder.sub_orders?.length || 0} stall(s)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {fcOrder.payment_status !== 'paid' &&
              fcOrder.status !== 'cancelled' &&
              gatewayStatus?.configured && (
                <Button
                  size="sm"
                  variant="success"
                  loading={payingOnline}
                  onClick={handlePayOnline}
                  leftIcon={<CreditCard className="h-4 w-4" />}
                >
                  {fcOrder.payment_status === 'failed'
                    ? 'Retry Online Payment'
                    : `Pay now online (${formatCurrency(fcOrder.total, currency)})`}
                </Button>
              )}
            <Link to={`/fc/${foodCourtId}/orders/${fcOrder.fc_order_id}/bill`}>
              <Button variant="secondary" size="sm" leftIcon={<Receipt className="h-4 w-4" />}>
                Combined Bill / PDF
              </Button>
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#efe5d8] dark:border-[#362820] text-sm">
          <div>
            <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">Subtotal</p>
            <p className="font-bold">{formatCurrency(fcOrder.subtotal, currency)}</p>
          </div>
          <div>
            <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">Discounts</p>
            <p className="font-bold text-[#15803d]">
              -{formatCurrency(fcOrder.discount_amount, currency)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">Tax</p>
            <p className="font-bold">{formatCurrency(fcOrder.tax, currency)}</p>
          </div>
          <div>
            <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">Grand Total</p>
            <p className="font-bold text-base text-[#9c4a11] dark:text-[#fdba74]">
              {formatCurrency(fcOrder.total, currency)}
            </p>
          </div>
        </div>
      </section>

      {/* Per-Stall Sub-Orders & Steppers */}
      <div className="space-y-4">
        {(fcOrder.sub_orders || []).map((sub) => {
          const subStatus = ORDER_STATUS_META[sub.status] || {
            label: sub.status,
            tone: 'neutral',
          }
          const subCurrency = sub.currency || currency

          return (
            <section
              key={sub.order_id}
              className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 sm:p-6 space-y-5 shadow-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f6efe4] dark:bg-[#2d2119] text-[#9c4a11]">
                    <Store className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold">{sub.cafe_name}</h2>
                      <Badge tone={subStatus.tone} dot>
                        {subStatus.label}
                      </Badge>
                    </div>
                    <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">
                      Token:{' '}
                      <strong className="font-black text-[#27160c] dark:text-[#f6efe4]">
                        {sub.token_label || `#${sub.order_id}`}
                      </strong>
                      {sub.pickup_code ? (
                        <>
                          {' '}• Pickup Code:{' '}
                          <strong className="font-black tracking-wider text-[#9c4a11] dark:text-[#fdba74]">
                            {sub.pickup_code}
                          </strong>{' '}
                          (Show at counter)
                        </>
                      ) : null}
                      {sub.cuisine ? ` • ${sub.cuisine}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-bold text-base">
                    {formatCurrency(sub.total, subCurrency)}
                  </span>
                  {canCustomerCancelOrder(sub.status) && (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => setCancelTarget(sub)}
                      leftIcon={<XCircle className="h-4 w-4" />}
                    >
                      Cancel Stall
                    </Button>
                  )}
                </div>
              </div>

              <Stepper
                steps={TRACKING_STEPS}
                currentStepKey={sub.status}
                cancelled={sub.status === 'cancelled'}
              />

              <ul className="divide-y divide-[#efe5d8] dark:divide-[#362820]">
                {(sub.items || []).map((item) => (
                  <li
                    key={item.order_item_id}
                    className="py-2.5 flex items-start justify-between gap-4 text-sm"
                  >
                    <div>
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
                      {formatCurrency(item.line_total, subCurrency)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancelSubOrder}
        loading={cancelling}
        title={cancelTarget ? `Cancel ${cancelTarget.cafe_name} (#${cancelTarget.order_id})?` : 'Cancel'}
        message="You can cancel an individual stall order only while it is still pending. Other stalls in your order will continue preparing."
        confirmLabel="Yes, Cancel Stall Order"
      />
    </div>
  )
}

