import { useCallback, useRef, useState } from 'react'
import { ArrowLeft, BellRing, CreditCard, Receipt, RefreshCw, Store, XCircle } from 'lucide-react'
import toast from 'react-hot-toast'
import { Link, useParams } from 'react-router-dom'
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
  const tableNo = useFoodCourtCartStore((s) => s.tableNo)
  useDocumentTitle(`Order #FC-${fcOrderId}`)

  const [fcOrder, setFcOrder] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [cancelTarget, setCancelTarget] = useState(null)
  const [cancelling, setCancelling] = useState(false)
  const [busySubOrderId, setBusySubOrderId] = useState(null)
  const [readyAlert, setReadyAlert] = useState(null)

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

  const handlePaySubOrder = async (sub) => {
    if (!sub) return
    setBusySubOrderId(sub.order_id)
    const result = await paymentService.initiateRazorpayPayment({
      cafeId: sub.cafe_id,
      order: sub,
      cafe: { name: sub.cafe_name || `Stall #${sub.cafe_id}` },
    })
    setBusySubOrderId(null)

    if (result.status === 'paid') {
      await fetchOrder()
      toast.success(`Payment verified for ${sub.cafe_name}! Sent to kitchen.`)
    } else if (result.status === 'failed') {
      await fetchOrder()
      toast.error(result.reason || 'Payment failed')
    } else if (result.status === 'cancelled_by_user') {
      toast('Payment cancelled')
    } else if (result.reason) {
      toast.error(result.reason)
    }
  }

  const handleSwitchSubToCounter = async (sub) => {
    if (!sub) return
    setBusySubOrderId(sub.order_id)
    try {
      const res = await foodCourtApi.switchStallOrderToCounter(
        foodCourtId,
        fcOrderId,
        sub.order_id,
      )
      setFcOrder(res.food_court_order)
      toast.success(`${sub.cafe_name} switched to Pay at Counter and sent to kitchen!`)
    } catch (err) {
      toast.error(parseApiError(err, 'Could not switch to Pay at Counter').message)
    } finally {
      setBusySubOrderId(null)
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
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--bb-primary)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Stalls &amp; Menu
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
      <section className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 sm:p-6 space-y-4 shadow-[var(--shadow-card)]">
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
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Placed {formatDateTime(fcOrder.created_at)}
              {fcOrder.table_no ? ` • Table ${fcOrder.table_no}` : ' • Counter / Takeaway'} •{' '}
              {fcOrder.sub_orders?.length || 0} stall(s)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link to={`/fc/${foodCourtId}/orders/${fcOrder.fc_order_id}/bill`}>
              <Button variant="secondary" size="sm" leftIcon={<Receipt className="h-4 w-4" />}>
                Combined Bill / PDF
              </Button>
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[var(--surface-border)] text-sm">
          <div>
            <p className="text-xs text-[var(--text-secondary)]">Subtotal</p>
            <p className="font-bold">{formatCurrency(fcOrder.subtotal, currency)}</p>
          </div>
          <div>
            <p className="text-xs text-[var(--text-secondary)]">Discounts</p>
            <p className="font-bold text-[#16a34a]">
              -{formatCurrency(fcOrder.discount_amount, currency)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--text-secondary)]">Tax</p>
            <p className="font-bold">{formatCurrency(fcOrder.tax, currency)}</p>
          </div>
          <div>
            <p className="text-xs text-[var(--text-secondary)]">Grand Total</p>
            <p className="font-bold text-base text-[var(--bb-primary)]">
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
          const subPayMeta = PAYMENT_STATUS_META[sub.payment_status] || {
            label: sub.payment_status,
            tone: 'neutral',
          }
          const subCurrency = sub.currency || currency
          const waitingOnlinePay =
            sub.payment_mode === 'online' &&
            sub.payment_status !== 'paid' &&
            sub.status !== 'cancelled'

          return (
            <section
              key={sub.order_id}
              className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 sm:p-6 space-y-5 shadow-[var(--shadow-card)]"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[var(--bb-primary-soft)] text-[var(--bb-primary)]">
                    <Store className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold">{sub.cafe_name}</h2>
                      <Badge tone={subStatus.tone} dot>
                        {subStatus.label}
                      </Badge>
                      <Badge tone={subPayMeta.tone}>{subPayMeta.label}</Badge>
                      {sub.razorpay_payment_id && (
                        <Badge tone="info">RZP: {sub.razorpay_payment_id}</Badge>
                      )}
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Token:{' '}
                      <strong className="font-black text-[var(--text-primary)]">
                        {sub.token_label || `#${sub.order_id}`}
                      </strong>
                      {sub.pickup_code ? (
                        <>
                          {' '}• Pickup Code:{' '}
                          <strong className="font-black tracking-wider text-[var(--bb-primary)]">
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

              {waitingOnlinePay && (
                <div className="rounded-xl border border-[#fecaca] bg-[#fef2f2] dark:border-[#7f1d1d] dark:bg-[#3b1518] px-4 py-3 text-xs text-[#b91c1c] dark:text-[#fca5a5] flex flex-wrap items-center justify-between gap-3">
                  <p>
                    <strong>Waiting for online payment:</strong> This stall&apos;s order has not
                    been sent to the kitchen yet. Complete payment or switch to Pay at Counter.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {sub.online_payment_available && (
                      <Button
                        size="sm"
                        variant="primary"
                        loading={busySubOrderId === sub.order_id}
                        onClick={() => handlePaySubOrder(sub)}
                        leftIcon={<CreditCard className="h-3.5 w-3.5" />}
                      >
                        {sub.payment_status === 'failed'
                          ? `Retry (${formatCurrency(sub.total, subCurrency)})`
                          : `Pay ${formatCurrency(sub.total, subCurrency)} Online`}
                      </Button>
                    )}
                    {sub.status === 'pending' && (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={busySubOrderId === sub.order_id}
                        onClick={() => handleSwitchSubToCounter(sub)}
                      >
                        Switch to Pay at Counter
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {sub.payment_mode === 'counter' &&
                sub.payment_status !== 'paid' &&
                sub.status !== 'cancelled' &&
                sub.online_payment_available && (
                  <div className="rounded-xl border border-[#fcd34d] bg-[#fefce8] dark:border-[#78350f] dark:bg-[#2d210b] px-4 py-2.5 text-xs text-[#92400e] dark:text-[#fcd34d] flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Pay at counter selected ({formatCurrency(sub.total, subCurrency)}).
                    </span>
                    <Button
                      size="sm"
                      variant="primary"
                      loading={busySubOrderId === sub.order_id}
                      onClick={() => handlePaySubOrder(sub)}
                    >
                      Pay Online Instead
                    </Button>
                  </div>
                )}

              <Stepper
                steps={TRACKING_STEPS}
                currentStepKey={sub.status}
                cancelled={sub.status === 'cancelled'}
              />

              <ul className="divide-y divide-[var(--surface-border)]">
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

