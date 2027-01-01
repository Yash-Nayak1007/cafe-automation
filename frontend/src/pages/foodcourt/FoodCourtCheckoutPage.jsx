import { useCallback, useEffect, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  ShieldCheck,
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
  const [gatewayState, setGatewayState] = useState(null)
  const [gatewayLoading, setGatewayLoading] = useState(false)
  const [gatewayStatus, setGatewayStatus] = useState(null)

  useEffect(() => {
    let active = true
    paymentService.getGatewayStatus().then((status) => {
      if (active) setGatewayStatus(status)
    })
    return () => {
      active = false
    }
  }, [])

  const loadQuote = useCallback(async () => {
    if (!foodCourtId || items.length === 0) return
    setQuoteLoading(true)
    setQuoteError('')
    try {
      const stalls = buildFcQuotePayload(items, discountCodes, stallNotes)
      const res = await foodCourtApi.quoteOrder(foodCourtId, {
        stalls,
        payment_mode: paymentChoice === 'razorpay' ? 'online' : 'counter',
      })
      setQuote(res.quote)
    } catch (err) {
      setQuoteError(parseApiError(err, 'Failed to get combined food court quote').message)
      setQuote(null)
    } finally {
      setQuoteLoading(false)
    }
  }, [foodCourtId, items, discountCodes, stallNotes, paymentChoice])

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

  const runRazorpayCheckout = async (targetFcOrder) => {
    if (!targetFcOrder) return
    setGatewayLoading(true)
    const result = await paymentService.initiateFoodCourtRazorpayPayment({
      foodCourtId,
      fcOrder: targetFcOrder,
      foodCourt,
    })
    setGatewayState(result)
    if (result.foodCourtOrder) {
      setPlacedOrder(result.foodCourtOrder)
    }
    setGatewayLoading(false)

    if (result.status === 'paid') {
      toast.success('Single combined payment verified across all stalls!')
      navigate(`/fc/${foodCourtId}/orders/${targetFcOrder.fc_order_id}`, { replace: true })
    } else if (result.status === 'failed') {
      toast.error(result.reason || 'Payment failed')
    } else if (result.status === 'cancelled_by_user') {
      toast('Payment cancelled')
    } else if (result.reason) {
      toast.error(result.reason)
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

      const stalls = buildFcQuotePayload(items, discountCodes, stallNotes)
      const res = await foodCourtApi.createOrder(foodCourtId, {
        table_no: cleanTable,
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        payment_method: paymentChoice === 'razorpay' ? 'razorpay' : 'counter',
        payment_mode: paymentChoice === 'razorpay' ? 'online' : 'counter',
        stalls,
      })

      const created = res.food_court_order
      saveRecentFcOrderId(foodCourtId, created.fc_order_id)
      clearCart()
      toast.success(`Combined Order #FC-${created.fc_order_id} placed!`)

      if (paymentChoice === 'counter') {
        navigate(`/fc/${foodCourtId}/orders/${created.fc_order_id}`, { replace: true })
      } else {
        setPlacedOrder(created)
        await runRazorpayCheckout(created)
      }
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to place food court order')
      setSubmitError(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSubmitting(false)
    }
  }

  const handleInitiateRazorpay = () => runRazorpayCheckout(placedOrder)

  if (placedOrder) {
    const isFailed = gatewayState?.status === 'failed' || placedOrder.payment_status === 'failed'
    const isUnavailable =
      gatewayState?.status === 'not_configured' || gatewayState?.status === 'mock_mode'

    return (
      <div className="mx-auto max-w-xl space-y-5">
        <div className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-6 space-y-5 shadow-[var(--shadow-card)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Badge tone="success" dot>
                Order #FC-{placedOrder.fc_order_id} Created ({placedOrder.sub_orders?.length || 0} stalls)
              </Badge>
              <h1 className="mt-2 text-2xl font-bold">Single Combined Payment</h1>
              <p className="text-sm text-[var(--text-secondary)]">
                One payment settles all stalls:{' '}
                <span className="font-bold text-[var(--text-primary)]">
                  {formatCurrency(placedOrder.total, currency)}
                </span>
              </p>
            </div>
            <Badge tone={isFailed ? 'danger' : 'warning'}>
              {isFailed ? 'Payment Failed' : 'Payment Pending'}
            </Badge>
          </div>

          {!isUnavailable && (
            <div className="rounded-[var(--radius-control)] border border-[var(--surface-border)] bg-[var(--surface-bg)] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                <ShieldCheck className="h-4 w-4 text-[#16a34a] shrink-0" />
                Razorpay Secure Checkout
                {gatewayStatus?.environment === 'test' && (
                  <Badge tone="info">Test Mode</Badge>
                )}
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                One online transaction settles all stalls in this combined food court order.
              </p>
            </div>
          )}

          {gatewayState && (
            <div
              role="status"
              className={`rounded-[var(--radius-control)] border p-4 text-sm space-y-1.5 ${
                isFailed
                  ? 'border-[#fecaca] bg-[#fef2f2] text-[#b91c1c] dark:border-[#7f1d1d] dark:bg-[#3b1518] dark:text-[#fca5a5]'
                  : isUnavailable
                    ? 'border-[#fde68a] bg-[#fefce8] text-[#b45309] dark:border-[#78350f] dark:bg-[#33240c] dark:text-[#fcd34d]'
                    : 'border-[var(--surface-border)] bg-[var(--surface-bg)] text-[var(--text-primary)]'
              }`}
            >
              <p className="font-bold">
                {isFailed
                  ? 'Payment Not Completed'
                  : isUnavailable
                    ? 'Online Gateway Unavailable'
                    : 'Checkout Cancelled'}
              </p>
              <p className="text-xs">{gatewayState.reason}</p>
              {gatewayState.payment?.razorpay_order_id && (
                <p className="text-xs font-mono pt-1">
                  Razorpay Order ID: {gatewayState.payment.razorpay_order_id}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <Button
              size="lg"
              className="flex-1"
              loading={gatewayLoading}
              onClick={handleInitiateRazorpay}
              leftIcon={<CreditCard className="h-4 w-4" />}
            >
              {isFailed ? 'Retry Combined Payment' : `Pay ${formatCurrency(placedOrder.total, currency)} Combined`}
            </Button>
            <Button
              variant="secondary"
              size="lg"
              onClick={() =>
                navigate(`/fc/${foodCourtId}/orders/${placedOrder.fc_order_id}`, { replace: true })
              }
            >
              Track Orders & Pay at Counter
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
              One checkout routes your order straight to each stall&apos;s kitchen display.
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
              Single Payment Method (All Stalls)
            </p>
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setPaymentChoice('razorpay')}
                className={`w-full flex items-start gap-3.5 rounded-[var(--radius-card)] border-2 p-4 text-left cursor-pointer transition-all ${
                  paymentChoice === 'razorpay'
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
                        Pay online (UPI/Card)
                      </p>
                      <Badge tone="success">Recommended</Badge>
                      {gatewayStatus?.environment === 'test' && (
                        <Badge tone="info">Razorpay Test</Badge>
                      )}
                    </div>
                    {Number(quote?.online_savings) > 0 && (
                      <Badge tone="success">
                        Save {formatCurrency(quote.online_savings, currency)}
                      </Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold text-[var(--bb-primary-active)]">
                    <span className="rounded-full bg-white/80 dark:bg-black/20 px-2.5 py-0.5">
                      Skip the counter queue
                    </span>
                    <span className="rounded-full bg-white/80 dark:bg-black/20 px-2.5 py-0.5">
                      Faster pickup
                    </span>
                    <span className="rounded-full bg-white/80 dark:bg-black/20 px-2.5 py-0.5">
                      Instant token
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    One checkout across all stalls
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPaymentChoice('counter')}
                className={`w-full flex items-start gap-3 rounded-[var(--radius-control)] border border-dashed p-3.5 text-left cursor-pointer transition-colors ${
                  paymentChoice === 'counter'
                    ? 'border-[var(--bb-primary)] bg-[var(--bb-primary-soft)]'
                    : 'border-[var(--surface-border-strong)] opacity-85 hover:opacity-100'
                }`}
              >
                <Wallet className="h-5 w-5 text-[var(--text-secondary)] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold">Pay at counter</p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Pay when you collect
                  </p>
                </div>
              </button>
            </div>
          </div>

          <Button
            type="submit"
            size="lg"
            className="w-full"
            loading={submitting || gatewayLoading}
            disabled={quoteLoading || Boolean(quoteError) || !quote}
            leftIcon={<CheckCircle2 className="h-5 w-5" />}
          >
            {paymentChoice === 'razorpay'
              ? quote && Number(quote.online_savings) > 0
                ? `Pay ${formatCurrency(quote.online_total, currency)} online and save ${formatCurrency(quote.online_savings, currency)}`
                : `Pay ${quote ? formatCurrency(quote.total, currency) : ''} online`
              : `Place Combined Order (Pay at Counter • ${quote ? formatCurrency(quote.total, currency) : ''})`}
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
                    <span>{formatCurrency(stallQ.total, stallQ.currency || currency)}</span>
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
                  <span>Combined Subtotal</span>
                  <span>{formatCurrency(quote.subtotal, currency)}</span>
                </div>
                {Number(quote.discount_amount) > 0 && (
                  <div className="flex justify-between text-[#16a34a] font-semibold">
                    <span>Discounts</span>
                    <span>-{formatCurrency(quote.discount_amount, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>Combined Tax</span>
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

