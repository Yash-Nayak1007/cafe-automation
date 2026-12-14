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
        payment_mode: paymentChoice === 'razorpay' ? 'online' : 'counter',
      })
      setQuote(res.quote)
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to get server quote')
      setQuoteError(parsed.message)
      setQuote(null)
    } finally {
      setQuoteLoading(false)
    }
  }, [cafeId, items, discountCode, paymentChoice])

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
        payment_method: paymentChoice === 'razorpay' ? 'razorpay' : 'counter',
        payment_mode: paymentChoice === 'razorpay' ? 'online' : 'counter',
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

      if (paymentChoice === 'counter') {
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

  if (placedOrder) {
    const isFailed = gatewayState?.status === 'failed' || placedOrder.payment_status === 'failed'
    const isUnavailable =
      gatewayState?.status === 'not_configured' || gatewayState?.status === 'mock_mode'

    return (
      <div className="mx-auto max-w-xl space-y-5">
        <div className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-6 space-y-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Badge tone="success" dot>
                Order #{placedOrder.order_id} Created
              </Badge>
              <h1 className="mt-2 text-2xl font-bold">Complete Online Payment</h1>
              <p className="text-sm text-[#6d472c] dark:text-[#d6c2b0]">
                Amount due:{' '}
                <span className="font-bold text-[#27160c] dark:text-[#f6efe4]">
                  {formatCurrency(placedOrder.total, currency)}
                </span>
              </p>
            </div>
            <Badge tone={isFailed ? 'danger' : 'warning'}>
              {isFailed ? 'Payment Failed' : 'Payment Pending'}
            </Badge>
          </div>

          {!isUnavailable && (
            <div className="rounded-xl border border-[#e5d5c1] dark:border-[#433227] bg-[#fcf9f4] dark:bg-[#1a130e] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-bold text-[#27160c] dark:text-[#f6efe4]">
                <ShieldCheck className="h-4 w-4 text-[#16a34a] shrink-0" aria-hidden="true" />
                Razorpay Secure Checkout
                {gatewayStatus?.environment === 'test' && (
                  <Badge tone="info">Test Mode</Badge>
                )}
              </div>
              <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0] leading-relaxed">
                Pay safely using UPI, Credit/Debit Card, NetBanking, or Wallets. Your order will be
                marked paid automatically after signature verification.
              </p>
            </div>
          )}

          {gatewayState && (
            <div
              role="status"
              className={`rounded-xl border p-4 text-sm space-y-1.5 ${
                isFailed
                  ? 'border-[#fca5a5] bg-[#fef2f2] text-[#991b1b] dark:border-[#7f1d1d] dark:bg-[#3c1518] dark:text-[#fca5a5]'
                  : isUnavailable
                    ? 'border-[#fcd34d] bg-[#fefce8] text-[#92400e] dark:border-[#78350f] dark:bg-[#2d210b] dark:text-[#fcd34d]'
                    : 'border-[#dbc2a3] bg-[#fcf9f4] text-[#3d2415] dark:border-[#433227] dark:bg-[#1a130e] dark:text-[#ebdcca]'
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
              <div className="w-full rounded-xl border border-[#e5d5c1] dark:border-[#433227] bg-[#fcf9f4] dark:bg-[#1a130e] p-3 flex items-center justify-between gap-4">
                <div>
                  <span className="text-[11px] font-bold uppercase text-[#845a3a]">Token</span>
                  <p className="text-2xl font-black">{placedOrder.token_label || `#${placedOrder.order_id}`}</p>
                </div>
                {placedOrder.pickup_code && (
                  <div className="text-right">
                    <span className="text-[11px] font-bold uppercase text-[#845a3a]">Pickup Code</span>
                    <p className="text-2xl font-black tracking-widest text-[#9c4a11]">{placedOrder.pickup_code}</p>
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
              {isFailed ? 'Retry Razorpay Payment' : `Pay ${formatCurrency(placedOrder.total, currency)} with Razorpay`}
            </Button>
            <Button
              variant="secondary"
              size="lg"
              onClick={() =>
                navigate(`${outletBase}/orders/${placedOrder.order_id}`, { replace: true })
              }
            >
              Track Order & Pay at Counter
            </Button>
          </div>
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
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#6d472c] hover:text-[#9c4a11] dark:text-[#d6c2b0]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Menu
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <form
          onSubmit={handlePlaceOrder}
          className="lg:col-span-3 rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 sm:p-6 space-y-5 shadow-xs"
          noValidate
        >
          <div>
            <h1 className="text-xl font-bold">Checkout Details</h1>
            <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">
              Enter your table and contact details so we can notify you when your order is ready.
            </p>
          </div>

          {submitError && (
            <div
              role="alert"
              className="rounded-xl border border-[#fca5a5] bg-[#fef2f2] dark:border-[#7f1d1d] dark:bg-[#3c1518] px-4 py-3 text-sm font-medium text-[#991b1b] dark:text-[#fca5a5]"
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
            <p className="text-sm font-semibold text-[#3d2415] dark:text-[#ebdcca]">
              Choose Payment Option
            </p>
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setPaymentChoice('razorpay')}
                className={`w-full flex items-start gap-3.5 rounded-2xl border-2 p-4 text-left cursor-pointer transition-all ${
                  paymentChoice === 'razorpay'
                    ? 'border-[#16a34a] bg-[#f0fdf4] dark:border-[#22c55e] dark:bg-[#132a1b] shadow-sm'
                    : 'border-[#e5d5c1] dark:border-[#433227] hover:border-[#9c4a11]'
                }`}
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#16a34a] text-white shrink-0 mt-0.5">
                  <CreditCard className="h-5 w-5" />
                </div>
                <div className="flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-base font-bold text-[#14532d] dark:text-[#dcfce7]">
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
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold text-[#166534] dark:text-[#86efac]">
                    <span className="rounded-full bg-[#dcfce7] dark:bg-[#1e3f29] px-2.5 py-0.5">
                      Skip the counter queue
                    </span>
                    <span className="rounded-full bg-[#dcfce7] dark:bg-[#1e3f29] px-2.5 py-0.5">
                      Faster pickup
                    </span>
                    <span className="rounded-full bg-[#dcfce7] dark:bg-[#1e3f29] px-2.5 py-0.5">
                      Instant token
                    </span>
                  </div>
                  <p className="text-xs text-[#3d2415] dark:text-[#d6c2b0]">
                    UPI, Credit/Debit Cards, NetBanking &amp; Wallets via Razorpay
                    {Number(quote?.online_savings) > 0
                      ? ' • Instant online discount applied automatically.'
                      : ''}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPaymentChoice('counter')}
                className={`w-full flex items-start gap-3 rounded-xl border border-dashed p-3.5 text-left cursor-pointer transition-colors ${
                  paymentChoice === 'counter'
                    ? 'border-[#9c4a11] bg-[#fff7ed] dark:border-[#b85d19] dark:bg-[#2d1f15]'
                    : 'border-[#dbc2a3] dark:border-[#433227] opacity-85 hover:opacity-100'
                }`}
              >
                <Wallet className="h-5 w-5 text-[#845a3a] shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="text-sm font-semibold">Pay at counter</p>
                  <p className="text-xs text-[#6d472c] dark:text-[#bc9e82]">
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
            {paymentChoice === 'razorpay'
              ? quote && Number(quote.online_savings) > 0
                ? `Pay ${formatCurrency(quote.online_total, currency)} online and save ${formatCurrency(quote.online_savings, currency)}`
                : `Pay ${quote ? formatCurrency(quote.total, currency) : ''} online`
              : `Place Order (Pay at Counter • ${quote ? formatCurrency(quote.total, currency) : ''})`}
          </Button>
        </form>

        <aside className="lg:col-span-2 rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 space-y-4 h-fit shadow-xs">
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
              <ul className="divide-y divide-[#efe5d8] dark:divide-[#362820]">
                {quote.items.map((line, idx) => (
                  <li key={`${line.item_id}-${idx}`} className="py-2.5 flex justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {line.quantity} × {line.item_name}
                        {line.variant_label ? ` (${line.variant_label})` : ''}
                      </p>
                      {line.addons?.length > 0 && (
                        <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">
                          + {line.addons.map((a) => a.name).join(', ')}
                        </p>
                      )}
                      {line.notes && (
                        <p className="text-xs italic text-[#845a3a] dark:text-[#bc9e82]">
                          “{line.notes}”
                        </p>
                      )}
                    </div>
                    <span className="font-bold shrink-0">
                      {formatCurrency(line.line_total, currency)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="border-t border-[#e5d5c1] dark:border-[#433227] pt-3 space-y-1.5 text-sm">
                <div className="flex justify-between text-[#6d472c] dark:text-[#d6c2b0]">
                  <span>Subtotal</span>
                  <span>{formatCurrency(quote.subtotal, currency)}</span>
                </div>
                {Number(quote.discount_amount) > 0 && (
                  <div className="flex justify-between text-[#15803d] dark:text-[#86efac] font-semibold">
                    <span>Promo ({quote.discount_code})</span>
                    <span>-{formatCurrency(quote.discount_amount, currency)}</span>
                  </div>
                )}
                {Number(quote.online_discount_amount) > 0 && (
                  <div className="flex justify-between text-[#15803d] dark:text-[#86efac] font-semibold">
                    <span>Online Pay Discount</span>
                    <span>-{formatCurrency(quote.online_discount_amount, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[#6d472c] dark:text-[#d6c2b0]">
                  <span>Tax ({quote.tax_percent}%)</span>
                  <span>{formatCurrency(quote.tax, currency)}</span>
                </div>
                <div className="flex justify-between border-t border-[#e5d5c1] dark:border-[#433227] pt-2.5 text-base font-bold">
                  <span>Total</span>
                  <span>{formatCurrency(quote.total, currency)}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-[#845a3a]">
              <AlertCircle className="h-4 w-4" />
              Loading order quote...
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
