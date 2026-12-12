import { useCallback, useEffect, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  ShieldAlert,
  Wallet,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { customerApi } from '../../api'
import { Badge, Button, EmptyState, ErrorState, Input, Skeleton } from '../../components'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { paymentService } from '../../services/paymentService'
import { saveRecentOrderId, useCartStore } from '../../store/cartStore'
import { parseApiError } from '../../utils/apiErrors'
import { formatCurrency } from '../../utils/formatters'

export function CustomerCheckoutPage() {
  const { cafeId } = useParams()
  const { cafe } = useOutletContext() || {}
  const navigate = useNavigate()
  useDocumentTitle(cafe?.name ? `Checkout — ${cafe.name}` : 'Checkout')

  const { items, tableNo, discountCode, setTableNo, setDiscountCode, clearCart } =
    useCartStore()

  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [tableInput, setTableInput] = useState(tableNo || '')
  const [paymentChoice, setPaymentChoice] = useState('counter')

  const [quote, setQuote] = useState(null)
  const [quoteLoading, setQuoteLoading] = useState(false)
  const [quoteError, setQuoteError] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})

  const [placedOrder, setPlacedOrder] = useState(null)
  const [gatewayState, setGatewayState] = useState(null)
  const [gatewayLoading, setGatewayLoading] = useState(false)

  const gatewayInfo = paymentService.getGatewayInfo()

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
      })
      setQuote(res.quote)
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to get server quote')
      setQuoteError(parsed.message)
      setQuote(null)
    } finally {
      setQuoteLoading(false)
    }
  }, [cafeId, items, discountCode])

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
        navigate(`/c/${cafeId}/orders/${createdOrder.order_id}`, { replace: true })
      } else {
        setPlacedOrder(createdOrder)
      }
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to place order')
      setSubmitError(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSubmitting(false)
    }
  }

  const handleInitiateRazorpay = async () => {
    if (!placedOrder) return
    setGatewayLoading(true)
    const result = await paymentService.initiateRazorpayPayment({
      cafeId,
      order: placedOrder,
      cafe,
    })
    setGatewayState(result)
    setGatewayLoading(false)

    if (result.status === 'paid') {
      toast.success('Payment verified!')
      navigate(`/c/${cafeId}/orders/${placedOrder.order_id}`, { replace: true })
    }
  }

  if (placedOrder) {
    return (
      <div className="mx-auto max-w-xl space-y-5">
        <div className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-6 space-y-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Badge tone="success" dot>
                Order #{placedOrder.order_id} Created
              </Badge>
              <h1 className="mt-2 text-2xl font-bold">Payment Gateway Step</h1>
              <p className="text-sm text-[#6d472c] dark:text-[#d6c2b0]">
                Amount due:{' '}
                <span className="font-bold text-[#27160c] dark:text-[#f6efe4]">
                  {formatCurrency(placedOrder.total, currency)}
                </span>
              </p>
            </div>
            <Badge tone="warning">Pending Backend</Badge>
          </div>

          <div className="rounded-xl border border-[#fcd34d] dark:border-[#78350f] bg-[#fefce8] dark:bg-[#2d210b] p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-[#92400e] dark:text-[#fcd34d]">
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              {gatewayInfo.provider} — Pending Backend Core Spec
            </div>
            <p className="text-xs text-[#78350f] dark:text-[#fde68a] leading-relaxed">
              {gatewayInfo.description}
            </p>
          </div>

          {gatewayState && (
            <div
              role="status"
              className={`rounded-xl border p-4 text-sm space-y-1.5 ${
                gatewayState.status === 'failed'
                  ? 'border-[#fca5a5] bg-[#fef2f2] text-[#991b1b] dark:border-[#7f1d1d] dark:bg-[#3c1518] dark:text-[#fca5a5]'
                  : 'border-[#dbc2a3] bg-[#fcf9f4] text-[#3d2415] dark:border-[#433227] dark:bg-[#1a130e] dark:text-[#ebdcca]'
              }`}
            >
              <p className="font-bold">
                {gatewayState.status === 'pending_backend'
                  ? 'Gateway Status: Pending Backend'
                  : gatewayState.status === 'failed'
                    ? 'Payment Failed'
                    : 'Gateway Notice'}
              </p>
              <p className="text-xs leading-relaxed">{gatewayState.reason}</p>
              {gatewayState.payment?.razorpay_order_id && (
                <p className="text-xs font-mono pt-1">
                  Gateway Ref: {gatewayState.payment.razorpay_order_id}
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
              Try Razorpay Test Checkout
            </Button>
            <Button
              variant="secondary"
              size="lg"
              onClick={() =>
                navigate(`/c/${cafeId}/orders/${placedOrder.order_id}`, { replace: true })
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
          <Link to={`/c/${cafeId}/menu${tableNo ? `?table=${encodeURIComponent(tableNo)}` : ''}`}>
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
          to={`/c/${cafeId}/menu${tableNo ? `?table=${encodeURIComponent(tableNo)}` : ''}`}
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

          <Input
            label="Table Number"
            value={tableInput}
            onChange={(e) => setTableInput(e.target.value)}
            placeholder="e.g. T5 (leave blank for takeaway/counter)"
            hint={tableNo ? 'Pre-filled from your table QR link' : undefined}
            error={fieldErrors.table_no}
          />

          <div className="space-y-2.5">
            <p className="text-sm font-semibold text-[#3d2415] dark:text-[#ebdcca]">
              Payment Method
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPaymentChoice('counter')}
                className={`flex items-start gap-3 rounded-xl border p-3.5 text-left cursor-pointer ${
                  paymentChoice === 'counter'
                    ? 'border-[#9c4a11] bg-[#fff7ed] dark:border-[#b85d19] dark:bg-[#332012]'
                    : 'border-[#e5d5c1] dark:border-[#433227]'
                }`}
              >
                <Wallet className="h-5 w-5 text-[#9c4a11] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold">Pay at Counter</p>
                  <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">
                    Cash, UPI, or Card settled with staff
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPaymentChoice('razorpay')}
                className={`flex items-start gap-3 rounded-xl border p-3.5 text-left cursor-pointer ${
                  paymentChoice === 'razorpay'
                    ? 'border-[#9c4a11] bg-[#fff7ed] dark:border-[#b85d19] dark:bg-[#332012]'
                    : 'border-[#e5d5c1] dark:border-[#433227]'
                }`}
              >
                <CreditCard className="h-5 w-5 text-[#9c4a11] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-sm font-bold">Razorpay (Test Mode)</p>
                  <Badge tone="warning">Pending Backend</Badge>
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
            {paymentChoice === 'razorpay'
              ? 'Place Order & Proceed to Gateway'
              : `Place Order • ${quote ? formatCurrency(quote.total, currency) : ''}`}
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
