import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Minus, Plus, ShoppingBag, Tag, Trash2, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { customerApi } from '../../api'
import { Badge, Button, Drawer, EmptyState, Input, Skeleton } from '../index'
import { useCartStore } from '../../store/cartStore'
import { parseApiError } from '../../utils/apiErrors'
import { useOutletRouteContext } from '../../utils/customerPaths'
import { formatCurrency } from '../../utils/formatters'

export function CartDrawer({ open, onClose, cafeId, currency = 'INR' }) {
  const navigate = useNavigate()
  const { basePath } = useOutletRouteContext()
  const checkoutPath = basePath ? `${basePath}/checkout` : `/c/${cafeId}/checkout`
  const { items, discountCode, updateQuantity, removeItem, setDiscountCode, clearCart } =
    useCartStore()

  const [promoInput, setPromoInput] = useState(discountCode || '')
  const [quoteState, setQuoteState] = useState({ key: '', quote: null, error: '' })

  const requestKey = useMemo(() => {
    if (!open || !cafeId || items.length === 0) return ''
    return JSON.stringify({ cafeId, discountCode, items })
  }, [open, cafeId, discountCode, items])

  useEffect(() => {
    if (!requestKey) return undefined
    let cancelled = false

    customerApi
      .quoteOrder(cafeId, {
        items: items.map((entry) => ({
          item_id: entry.item_id,
          variant_id: entry.variant_id,
          addon_ids: entry.addon_ids || [],
          quantity: entry.quantity,
          notes: entry.notes || null,
        })),
        discount_code: discountCode || null,
      })
      .then((res) => {
        if (!cancelled) {
          setQuoteState({ key: requestKey, quote: res.quote, error: '' })
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const parsed = parseApiError(err, 'Unable to compute server quote')
          setQuoteState({ key: requestKey, quote: null, error: parsed.message })
        }
      })

    return () => {
      cancelled = true
    }
  }, [requestKey, cafeId, items, discountCode])

  const quoteLoading = Boolean(requestKey) && quoteState.key !== requestKey
  const quote = requestKey && quoteState.key === requestKey ? quoteState.quote : null
  const quoteError = requestKey && quoteState.key === requestKey ? quoteState.error : ''

  const handleApplyPromo = (e) => {
    e.preventDefault()
    setDiscountCode(promoInput)
  }

  const handleClearPromo = () => {
    setPromoInput('')
    setDiscountCode('')
  }

  const quoteCurrency = quote?.currency || currency

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Your Cart"
      subtitle={
        items.length > 0
          ? `${items.reduce((sum, i) => sum + i.quantity, 0)} item(s) • Server-verified pricing`
          : 'Add items from the menu'
      }
      width="md"
      footer={
        items.length > 0 && (
          <div className="space-y-3">
            {quoteLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-6 w-full" />
              </div>
            ) : quote ? (
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatCurrency(quote.subtotal, quoteCurrency)}</span>
                </div>
                {Number(quote.discount_amount) > 0 && (
                  <div className="flex justify-between text-[#16a34a] font-medium">
                    <span>Promo ({quote.discount_code})</span>
                    <span className="tabular-nums">
                      -{formatCurrency(quote.discount_amount, quoteCurrency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>Tax ({quote.tax_percent}%)</span>
                  <span className="tabular-nums">{formatCurrency(quote.tax, quoteCurrency)}</span>
                </div>
                <div className="flex justify-between border-t border-[var(--surface-border)] pt-2 text-base font-bold text-[var(--text-primary)]">
                  <span>Total</span>
                  <span className="tabular-nums">{formatCurrency(quote.total, quoteCurrency)}</span>
                </div>
              </div>
            ) : null}

            <div className="flex items-center gap-2">
              <Button variant="secondary" size="md" onClick={clearCart}>
                Clear
              </Button>
              <Button
                className="flex-1"
                size="lg"
                disabled={quoteLoading || Boolean(quoteError) || !quote}
                onClick={() => {
                  onClose()
                  navigate(checkoutPath)
                }}
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                Checkout
              </Button>
            </div>
          </div>
        )
      }
    >
      {items.length === 0 ? (
        <EmptyState
          icon={ShoppingBag}
          title="Your cart is empty"
          description="Browse the menu and tap any dish or drink to customize and add it."
          action={
            <Button variant="secondary" onClick={onClose}>
              Browse Menu
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          <div className="space-y-3">
            {items.map((entry, idx) => {
              const quotedLine = quote?.items?.[idx]
              return (
                <div
                  key={entry.lineKey}
                  className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-bg)] p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-block h-2.5 w-2.5 rounded-full shrink-0 ${
                            entry.is_veg ? 'bg-[#16a34a]' : 'bg-[#dc2626]'
                          }`}
                          aria-hidden="true"
                        />
                        <p className="font-bold text-sm text-[var(--text-primary)] truncate">
                          {entry.item_name}
                        </p>
                      </div>
                      {entry.variant_label && (
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                          Variant: {entry.variant_label}
                        </p>
                      )}
                      {entry.addon_names?.length > 0 && (
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                          Add-ons: {entry.addon_names.join(', ')}
                        </p>
                      )}
                      {entry.notes && (
                        <p className="text-xs italic text-[var(--bb-primary)] mt-0.5">
                          Note: “{entry.notes}”
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => removeItem(entry.lineKey)}
                      aria-label={`Remove ${entry.item_name}`}
                      className="rounded-[8px] p-1.5 text-[var(--text-muted)] hover:bg-[#fee2e2] hover:text-[#dc2626] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <div className="inline-flex items-center rounded-[var(--radius-control)] border border-[var(--surface-border-strong)] bg-[var(--surface-card)]">
                      <button
                        type="button"
                        onClick={() => updateQuantity(entry.lineKey, entry.quantity - 1)}
                        aria-label="Decrease item quantity"
                        className="p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] rounded-l-[9px] cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="px-2.5 text-xs font-bold min-w-[2rem] text-center tabular-nums">
                        {entry.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateQuantity(entry.lineKey, entry.quantity + 1)}
                        aria-label="Increase item quantity"
                        className="p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] rounded-r-[9px] cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <span className="text-sm font-bold text-[var(--text-primary)] tabular-nums">
                      {quotedLine
                        ? formatCurrency(quotedLine.line_total, quoteCurrency)
                        : '—'}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>

          <form
            onSubmit={handleApplyPromo}
            className="space-y-2 pt-2 border-t border-[var(--surface-border)]"
          >
            <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Promo Code
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Input
                  placeholder="Enter code (e.g. WELCOME10)"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                />
              </div>
              <Button type="submit" variant="secondary" leftIcon={<Tag className="h-4 w-4" />}>
                Apply
              </Button>
              {discountCode && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={handleClearPromo}
                  aria-label="Remove promo code"
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
            {discountCode && !quoteError && quote?.discount_code && (
              <Badge tone="success">Applied: {quote.discount_code}</Badge>
            )}
          </form>

          {quoteError && (
            <div
              role="alert"
              className="rounded-[var(--radius-control)] border border-[#fecaca] bg-[#fef2f2] dark:border-[#7f1d1d] dark:bg-[#3b1518] p-3 text-xs font-medium text-[#b91c1c] dark:text-[#fca5a5] flex items-start justify-between gap-2"
            >
              <span>{quoteError}</span>
              {discountCode && (
                <button
                  type="button"
                  onClick={handleClearPromo}
                  className="underline font-bold shrink-0 cursor-pointer"
                >
                  Clear promo
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </Drawer>
  )
}
