import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Store,
  Wallet,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { foodCourtApi } from '../../api'
import { Badge, Button, EmptyState, ErrorState, Input, Skeleton } from '../../components'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { paymentService } from '../../services/paymentService'
import {
  buildFcQuotePayload,
  saveRecentFcOrderId,
  useFoodCourtCartStore,
} from '../../store/foodCourtCartStore'
import { parseApiError } from '../../utils/apiErrors'
import { formatCurrency } from '../../utils/formatters'
import { PAYMENT_STATUS_META } from '../../utils/orderHelpers'

export function FoodCourtCheckoutPage() {
  const { foodCourtId } = useParams()
  const { foodCourt } = useOutletContext() || {}
  const navigate = useNavigate()
  useDocumentTitle(foodCourt?.name ? `Checkout — ${foodCourt.name}` : 'Food Court Checkout')

  const {
    items,
    tableNo,
    discountCodes,
    stallNotes,
    setTableNo,
    clearCart,
  } = useFoodCourtCartStore()

  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [tableInput, setTableInput] = useState(tableNo || '')
  const [paymentChoice, setPaymentChoice] = useState('razorpay')

  const [quote, setQuote] = useState(null)
  const [quoteLoading, setQuoteLoading] = useState(false)
  const [quoteError, setQuoteError] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})

  const [placedOrder, setPlacedOrder] = useState(null)
  const [stallGatewayStates, setStallGatewayStates] = useState({})
  const [busyStallOrderId, setBusyStallOrderId] = useState(null)

  const stallMetaById = useMemo(() => {
    const map = new Map()
    for (const s of foodCourt?.stalls || []) {
      map.set(Number(s.cafe_id), s)
    }
    for (const sq of quote?.stalls || []) {
      const existing = map.get(Number(sq.cafe_id)) || {}
      map.set(Number(sq.cafe_id), { ...existing, ...sq })
    }
    return map
  }, [foodCourt, quote])

  const cartStallIds = useMemo(
    () => Array.from(new Set(items.map((i) => Number(i.cafe_id)))),
    [items],
  )

  const onlineCapableStallIds = useMemo(
    () =>
      cartStallIds.filter((cid) => Boolean(stallMetaById.get(cid)?.online_payment_available)),
    [cartStallIds, stallMetaById],
  )

  const anyOnlineAvailable = onlineCapableStallIds.length > 0
  const effectivePaymentChoice = anyOnlineAvailable ? paymentChoice : 'counter'

  const buildStallsPayloadWithModes = useCallback(() => {
    const baseStalls = buildFcQuotePayload(items, discountCodes, stallNotes)
    return baseStalls.map((s) => {
      const onlineCapable = Boolean(stallMetaById.get(Number(s.cafe_id))?.online_payment_available)
      return {
        ...s,
        payment_mode:
          effectivePaymentChoice === 'razorpay' && onlineCapable ? 'online' : 'counter',
      }
    })
  }, [items, discountCodes, stallNotes, stallMetaById, effectivePaymentChoice])

  const loadQuote = useCallback(async () => {
    if (!foodCourtId || items.length === 0) return
    setQuoteLoading(true)
    setQuoteError('')
    try {
      const stalls = buildStallsPayloadWithModes()
      const allOnline = stalls.every((s) => s.payment_mode === 'online')
      const res = await foodCourtApi.quoteOrder(foodCourtId, {
        stalls,
        payment_mode: allOnline ? 'online' : 'counter',
      })
      setQuote(res.quote)
    } catch (err) {
      setQuoteError(parseApiError(err, 'Failed to get food court quote').message)
      setQuote(null)
    } finally {
      setQuoteLoading(false)
    }
  }, [foodCourtId, items.length, buildStallsPayloadWithModes])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadQuote()
    })
    return () => {
      active = false
    }
  }, [loadQuote])

  const currency = quote?.currency || 'INR'

  const refreshPlacedOrder = async (fcOrderId) => {
    const res = await foodCourtApi.getOrder(foodCourtId, fcOrderId)
    setPlacedOrder(res.food_court_order)
    return res.food_court_order
  }

  const handlePayStallOrder = async (subOrder) => {
    if (!subOrder) return
    setBusyStallOrderId(subOrder.order_id)
    const result = await paymentService.initiateRazorpayPayment({
      cafeId: subOrder.cafe_id,
      order: subOrder,
      cafe: { name: subOrder.cafe_name || `Stall #${subOrder.cafe_id}` },
    })
    setStallGatewayStates((prev) => ({ ...prev, [subOrder.order_id]: result }))
    setBusyStallOrderId(null)

    if (placedOrder?.fc_order_id) {
      await refreshPlacedOrder(placedOrder.fc_order_id).catch(() => null)
    }

    if (result.status === 'paid') {
      toast.success(`Payment verified for ${subOrder.cafe_name}! Sent to kitchen.`)
    } else if (result.status === 'failed') {
      toast.error(result.reason || `Payment failed for ${subOrder.cafe_name}`)
    } else if (result.status === 'cancelled_by_user') {
      toast(`Payment cancelled for ${subOrder.cafe_name}`)
    } else if (result.reason) {
      toast.error(result.reason)
    }
  }

  const handleSwitchStallToCounter = async (subOrder) => {
    if (!placedOrder || !subOrder) return
    setBusyStallOrderId(subOrder.order_id)
    try {
      const res = await foodCourtApi.switchStallOrderToCounter(
        foodCourtId,
        placedOrder.fc_order_id,
        subOrder.order_id,
      )
      setPlacedOrder(res.food_court_order)
      toast.success(`${subOrder.cafe_name} switched to Pay at Counter and sent to kitchen!`)
    } catch (err) {
      toast.error(parseApiError(err, 'Unable to switch payment mode').message)
    } finally {
      setBusyStallOrderId(null)
    }
  }

  const handlePlaceOrder = async (e) => {
    e.preventDefault()
    setSubmitError('')
    const nextErrors = {}
    if (!customerName.trim()) nextErrors.customer_name = 'Please enter your name'
    if (!customerPhone.trim()) nextErrors.customer_phone = 'Please enter your phone number'
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      return
    }

    setFieldErrors({})
    setSubmitting(true)
    try {
      const cleanTable = tableInput.trim() || null
      if (cleanTable) setTableNo(cleanTable)

      const stalls = buildStallsPayloadWithModes()
      const hasOnlineStall = stalls.some((s) => s.payment_mode === 'online')
      const allOnline = stalls.every((s) => s.payment_mode === 'online')

      const res = await foodCourtApi.createOrder(foodCourtId, {
        table_no: cleanTable,
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        payment_method: allOnline ? 'razorpay' : 'counter',
        payment_mode: allOnline ? 'online' : 'counter',
        stalls,
      })

      const created = res.food_court_order
      saveRecentFcOrderId(foodCourtId, created.fc_order_id)
      clearCart()
      toast.success(`Order #FC-${created.fc_order_id} created!`)

      if (!hasOnlineStall) {
        navigate(`/fc/${foodCourtId}/orders/${created.fc_order_id}`, { replace: true })
      } else {
        setPlacedOrder(created)
      }
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to place food court order')
      setSubmitError(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSubmitting(false)
    }
  }

  if (placedOrder) {
    const subs = placedOrder.sub_orders || []
    const unpaidOnlineCount = subs.filter(
      (s) => s.payment_mode === 'online' && s.payment_status !== 'paid' && s.status !== 'cancelled',
    ).length

    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-6 space-y-5 shadow-[var(--shadow-card)]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <Badge tone="success" dot>
                Order #FC-{placedOrder.fc_order_id} Created ({subs.length} stall(s))
              </Badge>
              <h1 className="mt-2 text-2xl font-bold">Pay Each Stall Directly</h1>
              <p className="text-sm text-[var(--text-secondary)]">
                Payments go directly to each stall&apos;s own Razorpay account. Unpaid online orders
                wait until paid or switched to Pay at Counter.
              </p>
            </div>
            <Badge tone={unpaidOnlineCount === 0 ? 'success' : 'warning'}>
              {unpaidOnlineCount === 0
                ? 'All Online Payments Settled'
                : `${unpaidOnlineCount} Stall Payment(s) Pending`}
            </Badge>
          </div>

          <div className="space-y-3">
            {subs.map((sub) => {
              const isPaid = sub.payment_status === 'paid'
              const isCounter = sub.payment_mode === 'counter'
              const isFailed = sub.payment_status === 'failed'
              const subCurrency = sub.currency || currency
              const gwState = stallGatewayStates[sub.order_id]
              const payMeta = PAYMENT_STATUS_META[sub.payment_status] || {
                label: sub.payment_status,
                tone: 'neutral',
              }

              return (
                <div
                  key={sub.order_id}
                  className="rounded-[var(--radius-control)] border border-[var(--surface-border)] bg-[var(--surface-bg)] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Store className="h-4 w-4 text-[var(--bb-primary)]" />
                        <span className="font-bold text-base">{sub.cafe_name}</span>
                        <Badge tone="accent">{sub.token_label || `#${sub.order_id}`}</Badge>
                        <Badge tone={payMeta.tone}>{payMeta.label}</Badge>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] mt-1">
                        {isPaid
                          ? 'Paid online • Sent to stall kitchen'
                          : isCounter
                            ? 'Pay at counter selected • Sent to stall kitchen'
                            : 'Waiting for online payment — not sent to kitchen yet'}
                      </p>
                    </div>
                    <span className="font-bold text-base tabular-nums">
                      {formatCurrency(sub.total, subCurrency)}
                    </span>
                  </div>

                  {gwState && gwState.status !== 'paid' && (
                    <p className="text-xs text-[#b45309] dark:text-[#fcd34d]">{gwState.reason}</p>
                  )}

                  {!isPaid && !isCounter && sub.status !== 'cancelled' && (
                    <div className="flex flex-wrap gap-2">
                      {sub.online_payment_available && (
                        <Button
                          size="sm"
                          loading={busyStallOrderId === sub.order_id}
                          onClick={() => handlePayStallOrder(sub)}
                          leftIcon={<CreditCard className="h-4 w-4" />}
                        >
                          {isFailed
                            ? `Retry ${sub.cafe_name} (${formatCurrency(sub.total, subCurrency)})`
                            : `Pay ${formatCurrency(sub.total, subCurrency)} to ${sub.cafe_name}`}
                        </Button>
                      )}
                      {sub.status === 'pending' && (
                        <Button
                          size="sm"
                          variant="outline"
                          loading={busyStallOrderId === sub.order_id}
                          onClick={() => handleSwitchStallToCounter(sub)}
                        >
                          Switch to Pay at Counter
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          <div className="flex flex-wrap justify-between items-center gap-3 pt-2 border-t border-[var(--surface-border)]">
            <div className="text-sm">
              <span className="text-[var(--text-secondary)]">Grand Total: </span>
              <strong className="text-base tabular-nums">
                {formatCurrency(placedOrder.total, currency)}
              </strong>
            </div>
            <Button
              size="lg"
              onClick={() =>
                navigate(`/fc/${foodCourtId}/orders/${placedOrder.fc_order_id}`, { replace: true })
              }
            >
              Track Orders
            </Button>
          </div>
        </div>
      </div>
    )
  }

  if (items.length === 0) {
    return (
      <EmptyState
        title="Your food court cart is empty"
        description="Add items from one or more stalls before checking out."
        action={
          <Link to={`/fc/${foodCourtId}${tableNo ? `?table=${encodeURIComponent(tableNo)}` : ''}`}>
            <Button>Browse Stalls</Button>
          </Link>
        }
      />
    )
  }

  const unconfiguredCartStalls = cartStallIds.filter(
    (cid) => !stallMetaById.get(cid)?.online_payment_available,
  )

  return (
    <div className="space-y-5">
      <div>
        <Link
          to={`/fc/${foodCourtId}${tableNo ? `?table=${encodeURIComponent(tableNo)}` : ''}`}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--bb-primary)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Stalls &amp; Menu
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <form
          onSubmit={handlePlaceOrder}
          className="lg:col-span-3 rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 sm:p-6 space-y-5 shadow-[var(--shadow-card)]"
          noValidate
        >
          <div>
            <h1 className="text-xl font-bold">Food Court Checkout</h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Orders route to each stall&apos;s kitchen. Online payments go directly to each
              stall&apos;s Razorpay account.
            </p>
          </div>

          {submitError && (
            <div
              role="alert"
              className="rounded-[var(--radius-control)] border border-[#fecaca] bg-[#fef2f2] dark:border-[#7f1d1d] dark:bg-[#3b1518] px-4 py-3 text-sm font-medium text-[#b91c1c] dark:text-[#fca5a5]"
            >
              {submitError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Your Name"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g. Aarav"
              error={fieldErrors.customer_name}
              required
            />
            <Input
              label="Phone Number"
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="10-digit mobile number"
              error={fieldErrors.customer_phone}
              required
            />
          </div>

          <Input
            label="Table Number"
            value={tableInput}
            onChange={(e) => setTableInput(e.target.value)}
            placeholder="e.g. 5 (leave blank for takeaway)"
            hint={tableNo ? 'Pre-filled from your table QR link' : undefined}
            error={fieldErrors.table_no}
          />

          <div className="space-y-3">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Payment Method
            </p>
            <div className="space-y-3">
              {anyOnlineAvailable && (
                <button
                  type="button"
                  onClick={() => setPaymentChoice('razorpay')}
                  className={`w-full flex items-start gap-3.5 rounded-[var(--radius-card)] border-2 p-4 text-left cursor-pointer transition-all ${
                    effectivePaymentChoice === 'razorpay'
                      ? 'border-[var(--bb-primary)] bg-[var(--bb-primary-soft)] shadow-xs'
                      : 'border-[var(--surface-border)] hover:border-[var(--bb-primary-border)]'
                  }`}
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[var(--bb-primary)] text-white shrink-0 mt-0.5">
                    <CreditCard className="h-5 w-5" />
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-base font-bold text-[var(--text-primary)]">
                          Pay online (per stall)
                        </p>
                        <Badge tone="success">Recommended</Badge>
                      </div>
                      {Number(quote?.online_savings) > 0 && (
                        <Badge tone="success">
                          Save {formatCurrency(quote.online_savings, currency)}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Complete one Razorpay payment per stall directly to each stall&apos;s own
                      account.
                    </p>
                    {unconfiguredCartStalls.length > 0 && (
                      <p className="text-[11px] font-semibold text-[#b45309] dark:text-[#fcd34d]">
                        Note: {unconfiguredCartStalls.length} stall(s) in your cart only accept Pay
                        at Counter and will be set to Pay at Counter automatically.
                      </p>
                    )}
                  </div>
                </button>
              )}

              <button
                type="button"
                onClick={() => setPaymentChoice('counter')}
                className={`w-full flex items-start gap-3 rounded-[var(--radius-control)] border border-dashed p-3.5 text-left cursor-pointer transition-colors ${
                  effectivePaymentChoice === 'counter'
                    ? 'border-[var(--bb-primary)] bg-[var(--bb-primary-soft)]'
                    : 'border-[var(--surface-border-strong)] opacity-85 hover:opacity-100'
                }`}
              >
                <Wallet className="h-5 w-5 text-[var(--text-secondary)] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold">Pay at counter</p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Pay at each stall counter when you collect
                  </p>
                </div>
              </button>
            </div>
          </div>

          <Button
            type="submit"
            size="lg"
            className="w-full"
            loading={submitting}
            disabled={quoteLoading || Boolean(quoteError) || !quote}
            leftIcon={<CheckCircle2 className="h-5 w-5" />}
          >
            {effectivePaymentChoice === 'razorpay'
              ? `Continue to Per-Stall Payment (${quote ? formatCurrency(quote.total, currency) : ''})`
              : `Place Order (Pay at Counter • ${quote ? formatCurrency(quote.total, currency) : ''})`}
          </Button>
        </form>

        <aside className="lg:col-span-2 rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 space-y-4 h-fit shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Grouped Summary</h2>
            <Badge tone="neutral">{quote?.stalls?.length || 0} Stall(s)</Badge>
          </div>

          {quoteLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : quoteError ? (
            <ErrorState title="Quote invalid" message={quoteError} onRetry={loadQuote} />
          ) : quote ? (
            <div className="space-y-4">
              {(quote.stalls || []).map((stallQ) => (
                <div
                  key={stallQ.cafe_id}
                  className="rounded-[var(--radius-control)] border border-[var(--surface-border)] bg-[var(--surface-bg)] p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-bold">
                    <span className="flex items-center gap-1.5">
                      <Store className="h-3.5 w-3.5 text-[var(--bb-primary)]" />
                      {stallQ.cafe_name}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Badge tone={stallQ.online_payment_available ? 'info' : 'neutral'}>
                        {stallQ.payment_mode === 'online' ? 'Online' : 'Counter'}
                      </Badge>
                      <span>{formatCurrency(stallQ.total, stallQ.currency || currency)}</span>
                    </div>
                  </div>
                  <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                    {(stallQ.items || []).map((line, idx) => (
                      <li key={idx} className="flex justify-between gap-2">
                        <span>
                          {line.quantity} × {line.item_name}
                          {line.variant_label ? ` (${line.variant_label})` : ''}
                        </span>
                        <span className="font-semibold">
                          {formatCurrency(line.line_total, stallQ.currency || currency)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}

              <div className="border-t border-[var(--surface-border)] pt-3 space-y-1.5 text-sm">
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>Subtotal</span>
                  <span>{formatCurrency(quote.subtotal, currency)}</span>
                </div>
                {Number(quote.discount_amount) > 0 && (
                  <div className="flex justify-between text-[#16a34a] font-semibold">
                    <span>Discounts</span>
                    <span>-{formatCurrency(quote.discount_amount, currency)}</span>
                  </div>
                )}
                {Number(quote.online_discount_amount) > 0 && (
                  <div className="flex justify-between text-[#16a34a] font-semibold">
                    <span>Online Pay Discount</span>
                    <span>-{formatCurrency(quote.online_discount_amount, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>Tax</span>
                  <span>{formatCurrency(quote.tax, currency)}</span>
                </div>
                <div className="flex justify-between border-t border-[var(--surface-border)] pt-2.5 text-base font-bold">
                  <span>Grand Total</span>
                  <span>{formatCurrency(quote.total, currency)}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <AlertCircle className="h-4 w-4" />
              Loading order quote...
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
