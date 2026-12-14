import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Minus, Plus, ShoppingBag, Store, Tag, Trash2, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { foodCourtApi } from '../../api'
import { Badge, Button, Drawer, EmptyState, Input, Skeleton } from '../index'
import { buildFcQuotePayload, useFoodCourtCartStore } from '../../store/foodCourtCartStore'
import { parseApiError } from '../../utils/apiErrors'
import { formatCurrency } from '../../utils/formatters'

export function FoodCourtCartDrawer({ open, onClose, foodCourtId }) {
  const navigate = useNavigate()
  const {
    items,
    discountCodes,
    stallNotes,
    updateQuantity,
    removeItem,
    setStallDiscountCode,
    setStallNote,
    clearCart,
  } = useFoodCourtCartStore()

  const [promoDrafts, setPromoDrafts] = useState({})
  const [quoteState, setQuoteState] = useState({ key: '', quote: null, error: '' })

  const groupedByStall = useMemo(() => {
    const map = new Map()
    for (const item of items) {
      const key = String(item.cafe_id)
      if (!map.has(key)) {
        map.set(key, {
          cafe_id: item.cafe_id,
          cafe_name: item.cafe_name,
          items: [],
        })
      }
      map.get(key).items.push(item)
    }
    return Array.from(map.values())
  }, [items])

  const requestKey = useMemo(() => {
    if (!open || !foodCourtId || items.length === 0) return ''
    return JSON.stringify({ foodCourtId, discountCodes, items })
  }, [open, foodCourtId, discountCodes, items])

  useEffect(() => {
    if (!requestKey) return undefined
    let cancelled = false

    const stallsPayload = buildFcQuotePayload(items, discountCodes, stallNotes)
    foodCourtApi
      .quoteOrder(foodCourtId, { stalls: stallsPayload })
      .then((res) => {
        if (!cancelled) {
          setQuoteState({ key: requestKey, quote: res.quote, error: '' })
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setQuoteState({
            key: requestKey,
            quote: null,
            error: parseApiError(err, 'Unable to compute combined food court quote').message,
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [requestKey, foodCourtId, items, discountCodes, stallNotes])

  const quoteLoading = Boolean(requestKey) && quoteState.key !== requestKey
  const quote = requestKey && quoteState.key === requestKey ? quoteState.quote : null
  const quoteError = requestKey && quoteState.key === requestKey ? quoteState.error : ''
  const currency = quote?.currency || 'INR'

  const stallQuoteMap = useMemo(() => {
    const map = new Map()
    for (const sq of quote?.stalls || []) {
      map.set(String(sq.cafe_id), sq)
    }
    return map
  }, [quote])

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Food Court Cart"
      subtitle={
        items.length > 0
          ? `${items.reduce((sum, i) => sum + i.quantity, 0)} item(s) across ${groupedByStall.length} stall(s)`
          : 'Add dishes from any stall'
      }
      width="lg"
      footer={
        items.length > 0 && (
          <div className="space-y-3">
            {quoteLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-6 w-full" />
              </div>
            ) : quote ? (
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between text-[#6d472c] dark:text-[#d6c2b0]">
                  <span>Combined Subtotal</span>
                  <span>{formatCurrency(quote.subtotal, currency)}</span>
                </div>
                {Number(quote.discount_amount) > 0 && (
                  <div className="flex justify-between text-[#15803d] dark:text-[#86efac] font-medium">
                    <span>Total Discounts</span>
                    <span>-{formatCurrency(quote.discount_amount, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[#6d472c] dark:text-[#d6c2b0]">
                  <span>Combined Tax</span>
                  <span>{formatCurrency(quote.tax, currency)}</span>
                </div>
                <div className="flex justify-between border-t border-[#e5d5c1] dark:border-[#433227] pt-2 text-base font-bold text-[#27160c] dark:text-[#f6efe4]">
                  <span>Grand Total (1 Payment)</span>
                  <span>{formatCurrency(quote.total, currency)}</span>
                </div>
              </div>
            ) : null}

            <div className="flex items-center gap-2">
              <Button variant="ghost" size="md" onClick={clearCart}>
                Clear All
              </Button>
              <Button
                className="flex-1"
                size="lg"
                disabled={quoteLoading || Boolean(quoteError) || !quote}
                onClick={() => {
                  onClose()
                  navigate(`/fc/${foodCourtId}/checkout`)
                }}
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                Checkout Combined Cart
              </Button>
            </div>
          </div>
        )
      }
    >
      {items.length === 0 ? (
        <EmptyState
          icon={ShoppingBag}
          title="Your food court cart is empty"
          description="Pick items from one or multiple stalls and pay together in a single checkout."
          action={
            <Button variant="secondary" onClick={onClose}>
              Browse Stalls
            </Button>
          }
        />
      ) : (
        <div className="space-y-5">
          {groupedByStall.map((stallGroup) => {
            const cid = String(stallGroup.cafe_id)
            const stallQuote = stallQuoteMap.get(cid)
            const appliedCode = discountCodes?.[cid] || ''
            const draftCode = promoDrafts[cid] ?? appliedCode
            const stallNote = stallNotes?.[cid] || ''

            return (
              <section
                key={cid}
                className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-[#fcf9f4] dark:bg-[#1a130e] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#e5d5c1] dark:border-[#433227]">
                  <div className="flex items-center gap-2 min-w-0">
                    <Store className="h-4 w-4 text-[#9c4a11] shrink-0" />
                    <h3 className="font-bold text-sm truncate">{stallGroup.cafe_name}</h3>
                  </div>
                  {stallQuote && (
                    <Badge tone="accent">{formatCurrency(stallQuote.total, currency)}</Badge>
                  )}
                </div>

                <div className="space-y-2.5">
                  {stallGroup.items.map((entry, idx) => {
                    const qLine = stallQuote?.items?.[idx]
                    return (
                      <div
                        key={entry.lineKey}
                        className="rounded-xl border border-[#efe5d8] dark:border-[#362820] bg-white dark:bg-[#221913] p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`inline-block h-2.5 w-2.5 rounded-full shrink-0 ${
                                  entry.is_veg ? 'bg-[#15803d]' : 'bg-[#b91c1c]'
                                }`}
                              />
                              <p className="font-bold text-sm truncate">{entry.item_name}</p>
                            </div>
                            {entry.variant_label && (
                              <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">
                                {entry.variant_label}
                              </p>
                            )}
                            {entry.addon_names?.length > 0 && (
                              <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">
                                + {entry.addon_names.join(', ')}
                              </p>
                            )}
                            {entry.notes && (
                              <p className="text-xs italic text-[#845a3a] dark:text-[#bc9e82]">
                                “{entry.notes}”
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => removeItem(entry.lineKey)}
                            aria-label={`Remove ${entry.item_name}`}
                            className="rounded-lg p-1 text-[#845a3a] hover:bg-[#fee2e2] hover:text-[#b91c1c] cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="flex items-center justify-between">
                          <div className="inline-flex items-center rounded-xl border border-[#dbc2a3] dark:border-[#433227]">
                            <button
                              type="button"
                              onClick={() => updateQuantity(entry.lineKey, entry.quantity - 1)}
                              className="p-1.5 px-2.5 cursor-pointer"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="px-2 text-xs font-bold">{entry.quantity}</span>
                            <button
                              type="button"
                              onClick={() => updateQuantity(entry.lineKey, entry.quantity + 1)}
                              className="p-1.5 px-2.5 cursor-pointer"
                              aria-label="Increase quantity"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <span className="text-sm font-bold">
                            {qLine ? formatCurrency(qLine.line_total, currency) : '—'}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* Stall Notes */}
                <Input
                  placeholder={`Notes for ${stallGroup.cafe_name} (optional)`}
                  value={stallNote}
                  onChange={(e) => setStallNote(cid, e.target.value)}
                />

                {/* Stall Promo Code */}
                <div className="flex gap-2">
                  <Input
                    placeholder="Stall promo code"
                    value={draftCode}
                    onChange={(e) =>
                      setPromoDrafts((prev) => ({ ...prev, [cid]: e.target.value.toUpperCase() }))
                    }
                    containerClassName="flex-1"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setStallDiscountCode(cid, draftCode)}
                    leftIcon={<Tag className="h-3.5 w-3.5" />}
                  >
                    Apply
                  </Button>
                  {appliedCode && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        setPromoDrafts((prev) => ({ ...prev, [cid]: '' }))
                        setStallDiscountCode(cid, '')
                      }}
                      aria-label="Clear stall promo"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>

                {stallQuote && (
                  <div className="pt-2 border-t border-[#efe5d8] dark:border-[#362820] text-xs space-y-1 text-[#6d472c] dark:text-[#d6c2b0]">
                    <div className="flex justify-between">
                      <span>Stall Subtotal</span>
                      <span>{formatCurrency(stallQuote.subtotal, currency)}</span>
                    </div>
                    {Number(stallQuote.discount_amount) > 0 && (
                      <div className="flex justify-between text-[#15803d] dark:text-[#86efac] font-semibold">
                        <span>Promo ({stallQuote.discount_code})</span>
                        <span>-{formatCurrency(stallQuote.discount_amount, currency)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span>Tax ({stallQuote.tax_percent}%)</span>
                      <span>{formatCurrency(stallQuote.tax, currency)}</span>
                    </div>
                  </div>
                )}
              </section>
            )
          })}

          {quoteError && (
            <div
              role="alert"
              className="rounded-xl border border-[#fca5a5] bg-[#fef2f2] dark:border-[#7f1d1d] dark:bg-[#3c1518] p-3 text-xs font-medium text-[#991b1b] dark:text-[#fca5a5]"
            >
              {quoteError}
            </div>
          )}
        </div>
      )}
    </Drawer>
  )
}

