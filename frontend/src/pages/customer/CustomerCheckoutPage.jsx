import { useCallback, useEffect, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  ShieldCheck,
  Volume2,
  Wallet,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { Link, useNavigate, useOutletContext } from 'react-router-dom'
import { customerApi } from '../../api'
import { Badge, Button, EmptyState, ErrorState, Input, Skeleton } from '../../components'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { paymentService } from '../../services/paymentService'
import { saveRecentOrderId, useCartStore } from '../../store/cartStore'
import { parseApiError } from '../../utils/apiErrors'
import { useOutletRouteContext } from '../../utils/customerPaths'
import { formatCurrency } from '../../utils/formatters'
import { primeAlertAudio } from '../../utils/sound'

export function CustomerCheckoutPage() {
  const { cafeId, basePath, isStallRoute } = useOutletRouteContext()
  const { cafe } = useOutletContext() || {}
  const isStall = isStallRoute || cafe?.outlet_type === 'stall'
  const outletBase = basePath || `/c/${cafeId}`
  const navigate = useNavigate()
  useDocumentTitle(cafe?.name ? `Checkout — ${cafe.name}` : 'Checkout')

  const { items, tableNo, discountCode, setTableNo, setDiscountCode, clearCart } =
    useCartStore()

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
  const [switchingToCounter, setSwitchingToCounter] = useState(false)
  const [gatewayStatus, setGatewayStatus] = useState(null)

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

  const canPayOnline = gatewayStatus
    ? Boolean(gatewayStatus.configured)
    : Boolean(cafe?.online_payment_available)
  const effectivePaymentChoice = canPayOnline ? paymentChoice : 'counter'

  const loadQuote = useCallback(async () => {
    if (!cafeId || items.length === 0) return
    setQuoteLoading(true)
    setQuoteError('')
    try {
      const res = await customerApi.quoteOrder(cafeId, {
        items: items.map((entry) => ({
          item_id: entry.item_id,
          variant_id: entry.variant_id,
          addon_ids: entry.addon_ids || [],
          quantity: entry.quantity,
          notes: entry.notes || null,
        })),
        discount_code: discountCode || null,
        payment_mode: effectivePaymentChoice === 'razorpay' ? 'online' : 'counter',
      })
      setQuote(res.quote)
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to get server quote')
      setQuoteError(parsed.message)
      setQuote(null)
    } finally {
      setQuoteLoading(false)
    }
  }, [cafeId, items, discountCode, effectivePaymentChoice])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadQuote()
    })
    return () => {
      active = false
    }
  }, [loadQuote])

  const currency = quote?.currency || cafe?.currency || 'INR'

  const runRazorpayCheckout = async (targetOrder) => {
    if (!targetOrder) return
    setGatewayLoading(true)
    const result = await paymentService.initiateRazorpayPayment({
      cafeId,
      order: targetOrder,
      cafe,
    })
    setGatewayState(result)
    if (result.order) {
      setPlacedOrder(result.order)
    }
    setGatewayLoading(false)

    if (result.status === 'paid') {
      toast.success('Payment verified!')
      navigate(`${outletBase}/orders/${targetOrder.order_id}`, { replace: true })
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

      const res = await customerApi.createOrder(cafeId, {
        table_no: cleanTable,
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        discount_code: discountCode || null,
        payment_method: effectivePaymentChoice === 'razorpay' ? 'razorpay' : 'counter',
        payment_mode: effectivePaymentChoice === 'razorpay' ? 'online' : 'counter',
        items: items.map((entry) => ({
          item_id: entry.item_id,
          variant_id: entry.variant_id,
          addon_ids: entry.addon_ids || [],
          quantity: entry.quantity,
          notes: entry.notes || null,
        })),
      })

      const createdOrder = res.order
      saveRecentOrderId(cafeId, createdOrder.order_id)
      clearCart()
      toast.success(`Order #${createdOrder.order_id} placed!`)

      if (effectivePaymentChoice === 'counter') {
        navigate(`${outletBase}/orders/${createdOrder.order_id}`, { replace: true })
      } else {
        setPlacedOrder(createdOrder)
        await runRazorpayCheckout(createdOrder)
      }
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to place order')
      setSubmitError(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSubmitting(false)
    }
  }

  const handleInitiateRazorpay = () => runRazorpayCheckout(placedOrder)

  const handleSwitchToCounter = async () => {
    if (!placedOrder) return
    setSwitchingToCounter(true)
    try {
      await customerApi.switchOrderToCounter(cafeId, placedOrder.order_id)
      toast.success('Switched to Pay at Counter — order sent to kitchen!')
      navigate(`${outletBase}/orders/${placedOrder.order_id}`, { replace: true })
    } catch (err) {
      toast.error(parseApiError(err, 'Unable to switch payment mode').message)
    } finally {
      setSwitchingToCounter(false)
    }
  }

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
                Order #{placedOrder.order_id} Created
              </Badge>
              <h1 className="mt-2 text-2xl font-bold">Complete Online Payment</h1>
              <p className="text-sm text-[var(--text-secondary)]">
                Amount due:{' '}
                <span className="font-bold text-[var(--text-primary)] tabular-nums">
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
                <ShieldCheck className="h-4 w-4 text-[#16a34a] shrink-0" aria-hidden="true" />
                Razorpay Secure Checkout
                {gatewayStatus?.environment === 'test' && (
                  <Badge tone="info">Test Mode</Badge>
                )}
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Pay safely using UPI, Credit/Debit Card, NetBanking, or Wallets. Your order will be
                marked paid automatically after signature verification.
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
              <p className="text-xs leading-relaxed">{gatewayState.reason}</p>
              {gatewayState.payment?.razorpay_order_id && (
                <p className="text-xs font-mono pt-1">
                  Razorpay Order ID: {gatewayState.payment.razorpay_order_id}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {(placedOrder.token_label || placedOrder.pickup_code) && (
              <div className="w-full rounded-[var(--radius-control)] border border-[var(--surface-border)] bg-[var(--surface-bg)] p-3 flex items-center justify-between gap-4">
                <div>
                  <span className="text-[11px] font-bold uppercase text-[var(--text-secondary)]">
                    Token
                  </span>
                  <p className="text-2xl font-black">
                    {placedOrder.token_label || `#${placedOrder.order_id}`}
                  </p>
                </div>
                {placedOrder.pickup_code && (
                  <div className="text-right">
                    <span className="text-[11px] font-bold uppercase text-[var(--text-secondary)]">
                      Pickup Code
                    </span>
                    <p className="text-2xl font-black tracking-widest text-[var(--bb-primary)]">
                      {placedOrder.pickup_code}
                    </p>
                  </div>
                )}
              </div>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              leftIcon={<Volume2 className="h-4 w-4" />}
              onClick={() => {
                primeAlertAudio()
                toast.success('Sound alert enabled for this order!')
              }}
            >
              Enable sound alert
            </Button>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <Button
              size="lg"
              className="flex-1"
              loading={gatewayLoading}
              onClick={handleInitiateRazorpay}
              leftIcon={<CreditCard className="h-4 w-4" />}
            >
              {isFailed
                ? 'Retry Razorpay Payment'
                : `Pay ${formatCurrency(placedOrder.total, currency)} with Razorpay`}
            </Button>
            <Button
              variant="secondary"
              size="lg"
              loading={switchingToCounter}
              onClick={handleSwitchToCounter}
            >
              Switch to Pay at Counter
            </Button>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Your order is held until online payment completes or you switch to Pay at Counter.
          </p>
        </div>
      </div>
    )
  }

  if (items.length === 0) {
    return (
      <EmptyState
        title="Nothing to check out"
        description="Your cart is empty. Pick items from the menu first."
        action={
          <Link to={`${outletBase}/menu${!isStall && tableNo ? `?table=${encodeURIComponent(tableNo)}` : ''}`}>
            <Button>Return to Menu</Button>
          </Link>
        }
      />
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Link
          to={`${outletBase}/menu${!isStall && tableNo ? `?table=${encodeURIComponent(tableNo)}` : ''}`}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--bb-primary)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Menu
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <form
          onSubmit={handlePlaceOrder}
          className="lg:col-span-3 rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 sm:p-6 space-y-5 shadow-[var(--shadow-card)]"
          noValidate
        >
          <div>
            <h1 className="text-xl font-bold">Checkout Details</h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Enter your table and contact details so we can notify you when your order is ready.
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

          {!isStall && (
            <Input
              label="Table Number"
              value={tableInput}
              onChange={(e) => setTableInput(e.target.value)}
              placeholder="e.g. T5 (leave blank for takeaway/counter)"
              hint={tableNo ? 'Pre-filled from your table QR link' : undefined}
              error={fieldErrors.table_no}
            />
          )}

          <div className="space-y-3">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Choose Payment Option
            </p>
            <div className="space-y-3">
              {canPayOnline && (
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
                      UPI, Credit/Debit Cards, NetBanking &amp; Wallets via Razorpay
                      {Number(quote?.online_savings) > 0
                        ? ' • Instant online discount applied automatically.'
                        : ''}
                    </p>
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
                <div className="flex-1">
                  <p className="text-sm font-semibold">Pay at counter</p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Pay when you collect
                    {Number(quote?.online_savings) > 0
                      ? ` (${formatCurrency(quote.counter_total, currency)})`
                      : ''}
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
            {effectivePaymentChoice === 'razorpay'
              ? quote && Number(quote.online_savings) > 0
                ? `Pay ${formatCurrency(quote.online_total, currency)} online and save ${formatCurrency(quote.online_savings, currency)}`
                : `Pay ${quote ? formatCurrency(quote.total, currency) : ''} online`
              : `Place Order (Pay at Counter • ${quote ? formatCurrency(quote.total, currency) : ''})`}
          </Button>
        </form>

        <aside className="lg:col-span-2 rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 space-y-4 h-fit shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Order Summary</h2>
            <Badge tone="neutral">Live Quote</Badge>
          </div>

          {quoteLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : quoteError ? (
            <ErrorState
              title="Quote invalid"
              message={quoteError}
              onRetry={() => {
                if (discountCode) {
                  setDiscountCode('')
                } else {
                  loadQuote()
                }
              }}
              retryLabel={discountCode ? 'Remove Promo & Retry' : 'Retry Quote'}
            />
          ) : quote ? (
            <div className="space-y-4">
              <ul className="divide-y divide-[var(--surface-border)]">
                {quote.items.map((line, idx) => (
                  <li key={`${line.item_id}-${idx}`} className="py-2.5 flex justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {line.quantity} × {line.item_name}
                        {line.variant_label ? ` (${line.variant_label})` : ''}
                      </p>
                      {line.addons?.length > 0 && (
                        <p className="text-xs text-[var(--text-secondary)]">
                          + {line.addons.map((a) => a.name).join(', ')}
                        </p>
                      )}
                      {line.notes && (
                        <p className="text-xs italic text-[var(--bb-primary)]">
                          “{line.notes}”
                        </p>
                      )}
                    </div>
                    <span className="font-bold shrink-0 tabular-nums">
                      {formatCurrency(line.line_total, currency)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="border-t border-[var(--surface-border)] pt-3 space-y-1.5 text-sm">
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatCurrency(quote.subtotal, currency)}</span>
                </div>
                {Number(quote.discount_amount) > 0 && (
                  <div className="flex justify-between text-[#16a34a] font-semibold">
                    <span>Promo ({quote.discount_code})</span>
                    <span className="tabular-nums">-{formatCurrency(quote.discount_amount, currency)}</span>
                  </div>
                )}
                {Number(quote.online_discount_amount) > 0 && (
                  <div className="flex justify-between text-[#16a34a] font-semibold">
                    <span>Online Pay Discount</span>
                    <span className="tabular-nums">
                      -{formatCurrency(quote.online_discount_amount, currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>Tax ({quote.tax_percent}%)</span>
                  <span className="tabular-nums">{formatCurrency(quote.tax, currency)}</span>
                </div>
                <div className="flex justify-between border-t border-[var(--surface-border)] pt-2.5 text-base font-bold">
                  <span>Total</span>
                  <span className="tabular-nums">{formatCurrency(quote.total, currency)}</span>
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
