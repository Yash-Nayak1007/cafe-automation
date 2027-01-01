import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Banknote,
  CheckCircle2,
  Coffee,
  CreditCard,
  ExternalLink,
  LayoutGrid,
  List,
  MessageSquarePlus,
  Minus,
  MoreVertical,
  Plus,
  Receipt,
  Search,
  ShoppingBag,
  Smartphone,
  Tag,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import { customerApi } from '../../api'
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Skeleton,
} from '../index'
import { ItemCustomizationSheet } from '../customer/ItemCustomizationSheet'
import { useStaffShell } from '../../layouts/StaffShellContext'
import { parseApiError } from '../../utils/apiErrors'
import { formatCurrency } from '../../utils/formatters'

function buildPosLineKey({ item_id, variant_id, addon_ids, notes }) {
  const sortedAddons = [...(addon_ids || [])].sort((a, b) => a - b).join(',')
  const cleanNotes = (notes || '').trim()
  return `${item_id}::${variant_id ?? 'base'}::${sortedAddons}::${cleanNotes}`
}

const PAYMENT_OPTIONS = [
  { id: 'cash', label: 'Cash', icon: Banknote, markPaid: true },
  { id: 'upi', label: 'UPI', icon: Smartphone, markPaid: true },
  { id: 'card', label: 'Card', icon: CreditCard, markPaid: true },
  { id: 'counter', label: 'Counter (Pay Later)', icon: ShoppingBag, markPaid: false },
]

export function PosRegisterPanel({
  roleApi,
  cafe,
  searchQuery = '',
  onSearchChange,
  onOrderCompleted,
}) {
  const cafeId = cafe?.cafe_id
  const currency = cafe?.currency || 'INR'
  const fallbackTaxPercent = Number(cafe?.tax_percent ?? 0)
  const { setPosCartCount } = useStaffShell()

  const [categories, setCategories] = useState([])
  const [menuItems, setMenuItems] = useState([])
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [catalogError, setCatalogError] = useState('')

  const [selectedCategoryId, setSelectedCategoryId] = useState('all')
  const [vegOnly, setVegOnly] = useState(false)
  const [compactGrid, setCompactGrid] = useState(false)

  // Current Sale state
  const [saleItems, setSaleItems] = useState([])
  const [discountCode, setDiscountCode] = useState('')
  const [promoDraft, setPromoDraft] = useState('')
  const [showGuestFields, setShowGuestFields] = useState(false)
  const [showPromoInput, setShowPromoInput] = useState(false)
  const [tableNo, setTableNo] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')

  // Note editing state
  const [noteTargetKey, setNoteTargetKey] = useState(null)
  const [noteDraft, setNoteDraft] = useState('')

  // Customization modal state
  const [customizingItem, setCustomizingItem] = useState(null)

  // Quote state (server-authoritative tax & discounts)
  const [quoteState, setQuoteState] = useState({ key: '', quote: null, error: '' })

  // Payment modal & completed receipt state
  const [payModalOpen, setPayModalOpen] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState('cash')
  const [submittingPayment, setSubmittingPayment] = useState(false)
  const [completedOrder, setCompletedOrder] = useState(null)

  const loadCatalog = useCallback(async () => {
    if (!roleApi) return
    setCatalogLoading(true)
    setCatalogError('')
    try {
      const [catsRes, itemsRes] = await Promise.all([
        roleApi.listCategories({ limit: 200 }),
        roleApi.listMenuItems({ limit: 200 }),
      ])
      const activeCats = (catsRes.categories || [])
        .filter((c) => c.is_active !== false)
        .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0))
      const activeCategoryIds = new Set(activeCats.map((c) => c.category_id))
      const items = (itemsRes.menu_items || []).filter(
        (it) => !it.is_deleted && activeCategoryIds.has(it.category_id),
      )
      setCategories(activeCats)
      setMenuItems(items)
    } catch (err) {
      setCatalogError(parseApiError(err, 'Failed to load menu catalog').message)
    } finally {
      setCatalogLoading(false)
    }
  }, [roleApi])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadCatalog()
    })
    return () => {
      active = false
    }
  }, [loadCatalog])

  const quoteRequestKey = useMemo(() => {
    if (!cafeId || saleItems.length === 0) return ''
    return JSON.stringify({
      cafeId,
      discountCode,
      items: saleItems.map((i) => ({
        item_id: i.item_id,
        variant_id: i.variant_id,
        addon_ids: i.addon_ids,
        quantity: i.quantity,
        notes: i.notes,
      })),
    })
  }, [cafeId, discountCode, saleItems])

  useEffect(() => {
    if (!quoteRequestKey) return undefined
    let cancelled = false
    customerApi
      .quoteOrder(cafeId, {
        items: saleItems.map((entry) => ({
          item_id: entry.item_id,
          variant_id: entry.variant_id,
          addon_ids: entry.addon_ids || [],
          quantity: entry.quantity,
          notes: entry.notes || null,
        })),
        discount_code: discountCode || null,
        payment_mode: 'counter',
      })
      .then((res) => {
        if (!cancelled) {
          setQuoteState({ key: quoteRequestKey, quote: res.quote, error: '' })
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setQuoteState({
            key: quoteRequestKey,
            quote: null,
            error: parseApiError(err, 'Unable to compute server quote').message,
          })
        }
      })
    return () => {
      cancelled = true
    }
  }, [quoteRequestKey, cafeId, saleItems, discountCode])

  const quoteLoading = Boolean(quoteRequestKey) && quoteState.key !== quoteRequestKey
  const quote = quoteRequestKey && quoteState.key === quoteRequestKey ? quoteState.quote : null
  const quoteError = quoteRequestKey && quoteState.key === quoteRequestKey ? quoteState.error : ''

  // Local instant preview while server quote resolves
  const localSubtotal = useMemo(
    () =>
      saleItems.reduce(
        (sum, entry) => sum + Number(entry.unit_price || 0) * Number(entry.quantity || 0),
        0,
      ),
    [saleItems],
  )
  const localTax = useMemo(
    () => Number(((localSubtotal * fallbackTaxPercent) / 100).toFixed(2)),
    [localSubtotal, fallbackTaxPercent],
  )

  const displaySubtotal = quote ? Number(quote.subtotal) : localSubtotal
  const displayDiscount = quote ? Number(quote.discount_amount || 0) : 0
  const displayTaxPercent = quote ? Number(quote.tax_percent) : fallbackTaxPercent
  const displayTax = quote ? Number(quote.tax) : localTax
  const displayTotal = quote ? Number(quote.total) : localSubtotal + localTax

  const addLineEntry = useCallback((entry) => {
    const lineKey = buildPosLineKey(entry)
    setSaleItems((prev) => {
      const idx = prev.findIndex((i) => i.lineKey === lineKey)
      if (idx >= 0) {
        return prev.map((item, i) =>
          i === idx
            ? { ...item, quantity: Math.min(100, item.quantity + (entry.quantity || 1)) }
            : item,
        )
      }
      return [
        ...prev,
        {
          lineKey,
          item_id: entry.item_id,
          item_name: entry.item_name,
          image_url: entry.image_url || null,
          unit_price: Number(entry.unit_price || 0),
          variant_id: entry.variant_id ?? null,
          variant_label: entry.variant_label ?? null,
          addon_ids: entry.addon_ids || [],
          addon_names: entry.addon_names || [],
          quantity: Math.max(1, Math.min(100, entry.quantity || 1)),
          notes: (entry.notes || '').trim() || null,
          is_veg: Boolean(entry.is_veg),
        },
      ]
    })
  }, [])

  const handleQuickAddItem = (item) => {
    if (!item.is_available) return
    const variants = item.variants || []
    const addonGroups = item.addon_groups || []
    const hasRequiredAddons = addonGroups.some((g) => (g.min_select || 0) > 0)

    if (variants.length > 1 || hasRequiredAddons) {
      setCustomizingItem(item)
      return
    }

    const defaultVar = variants.find((v) => v.is_default) || variants[0] || null
    const unitPrice = defaultVar ? Number(defaultVar.price) : Number(item.base_price ?? 0)
    addLineEntry({
      item_id: item.item_id,
      item_name: item.name,
      image_url: item.image_url || null,
      unit_price: unitPrice,
      variant_id: defaultVar ? defaultVar.variant_id : null,
      variant_label: defaultVar ? defaultVar.label : null,
      addon_ids: [],
      addon_names: [],
      quantity: 1,
      notes: null,
      is_veg: item.is_veg,
    })
  }

  const updateLineQuantity = (lineKey, nextQty) => {
    const clamped = Math.min(100, nextQty)
    setSaleItems((prev) =>
      clamped <= 0
        ? prev.filter((item) => item.lineKey !== lineKey)
        : prev.map((item) =>
            item.lineKey === lineKey ? { ...item, quantity: clamped } : item,
          ),
    )
  }

  const removeLine = (lineKey) => {
    setSaleItems((prev) => prev.filter((item) => item.lineKey !== lineKey))
    if (noteTargetKey === lineKey) {
      setNoteTargetKey(null)
      setNoteDraft('')
    }
  }

  const clearSale = () => {
    setSaleItems([])
    setDiscountCode('')
    setPromoDraft('')
    setNoteTargetKey(null)
    setNoteDraft('')
    setTableNo('')
    setCustomerName('')
    setCustomerPhone('')
  }

  const openNoteEditor = (targetItem = null) => {
    const item = targetItem || saleItems[saleItems.length - 1]
    if (!item) return
    setNoteTargetKey(item.lineKey)
    setNoteDraft(item.notes || '')
  }

  const saveItemNote = (e) => {
    e.preventDefault()
    if (!noteTargetKey) return
    const clean = noteDraft.trim() || null
    setSaleItems((prev) => {
      const target = prev.find((i) => i.lineKey === noteTargetKey)
      if (!target) return prev
      const updated = { ...target, notes: clean }
      const newKey = buildPosLineKey(updated)
      updated.lineKey = newKey

      const withoutTarget = prev.filter((i) => i.lineKey !== noteTargetKey)
      const dupIdx = withoutTarget.findIndex((i) => i.lineKey === newKey)
      if (dupIdx >= 0) {
        return withoutTarget.map((i, idx) =>
          idx === dupIdx
            ? { ...i, quantity: Math.min(100, i.quantity + updated.quantity) }
            : i,
        )
      }
      return prev.map((i) => (i.lineKey === noteTargetKey ? updated : i))
    })
    setNoteTargetKey(null)
    setNoteDraft('')
    toast.success(clean ? 'Note updated' : 'Note cleared')
  }

  const handleCompletePayment = async (e) => {
    e.preventDefault()
    if (!cafeId || saleItems.length === 0) return

    const chosenOpt = PAYMENT_OPTIONS.find((o) => o.id === paymentMethod) || PAYMENT_OPTIONS[0]
    setSubmittingPayment(true)
    try {
      const createdRes = await customerApi.createOrder(cafeId, {
        table_no: tableNo.trim() || null,
        customer_name: customerName.trim() || 'Walk-in Guest',
        customer_phone: customerPhone.trim() || null,
        discount_code: discountCode || null,
        payment_method: chosenOpt.id,
        payment_mode: 'counter',
        items: saleItems.map((entry) => ({
          item_id: entry.item_id,
          variant_id: entry.variant_id,
          addon_ids: entry.addon_ids || [],
          quantity: entry.quantity,
          notes: entry.notes || null,
        })),
      })

      let finalOrder = createdRes.order
      if (chosenOpt.markPaid && finalOrder?.order_id) {
        const payRes = await roleApi.updateOrderPayment(finalOrder.order_id, {
          payment_status: 'paid',
          payment_method: chosenOpt.id,
        })
        finalOrder = payRes.order || finalOrder
      }

      setCompletedOrder(finalOrder)
      clearSale()
      toast.success(
        chosenOpt.markPaid
          ? `Order #${finalOrder.order_id} paid (${chosenOpt.label})`
          : `Order #${finalOrder.order_id} created`,
      )
      onOrderCompleted?.()
    } catch (err) {
      toast.error(parseApiError(err, 'Unable to place POS order').message)
    } finally {
      setSubmittingPayment(false)
    }
  }

  const q = searchQuery.trim().toLowerCase()
  const filteredItems = useMemo(() => {
    return menuItems.filter((item) => {
      if (
        selectedCategoryId !== 'all' &&
        String(item.category_id) !== String(selectedCategoryId)
      ) {
        return false
      }
      if (vegOnly && !item.is_veg) return false
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !(item.category_name || '').toLowerCase().includes(q) &&
        !(item.description || '').toLowerCase().includes(q)
      ) {
        return false
      }
      return true
    })
  }, [menuItems, selectedCategoryId, vegOnly, q])

  const saleCount = useMemo(
    () => saleItems.reduce((sum, i) => sum + i.quantity, 0),
    [saleItems],
  )

  useEffect(() => {
    setPosCartCount(saleCount)
    return () => setPosCartCount(null)
  }, [saleCount, setPosCartCount])

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT PANEL: Current Sale */}
        <section
          id="pos-current-sale"
          className="lg:col-span-5 rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] shadow-[var(--shadow-card)] flex flex-col overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-[var(--surface-border)]">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-base font-bold text-[var(--text-primary)] truncate">
                Current Sale
              </h3>
              {saleItems.length > 0 && (
                <Badge tone="accent">
                  {saleItems.reduce((sum, i) => sum + i.quantity, 0)}
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowGuestFields((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-[8px] border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  showGuestFields || tableNo || customerName
                    ? 'border-[var(--bb-primary-border)] bg-[var(--bb-primary-soft)] text-[var(--bb-primary-active)]'
                    : 'border-[var(--surface-border)] text-[var(--text-secondary)] hover:bg-[var(--surface-bg)]'
                }`}
                title="Add table or customer details"
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                {tableNo ? `T-${tableNo}` : 'Guest'}
              </button>
              <button
                type="button"
                onClick={() => setShowPromoInput((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-[8px] border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  showPromoInput || discountCode
                    ? 'border-[var(--bb-primary-border)] bg-[var(--bb-primary-soft)] text-[var(--bb-primary-active)]'
                    : 'border-[var(--surface-border)] text-[var(--text-secondary)] hover:bg-[var(--surface-bg)]'
                }`}
                title="Apply promo code"
              >
                <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                {discountCode || 'Promo'}
              </button>
              <MoreVertical
                className="h-4 w-4 text-[var(--text-muted)] shrink-0 ml-0.5"
                aria-hidden="true"
              />
            </div>
          </div>

          {/* Optional Table / Customer Fields */}
          {showGuestFields && (
            <div className="px-5 py-3 bg-[var(--surface-bg)] border-b border-[var(--surface-border)] grid grid-cols-3 gap-2">
              <Input
                placeholder="Table #"
                aria-label="Table number"
                value={tableNo}
                onChange={(e) => setTableNo(e.target.value)}
              />
              <Input
                placeholder="Guest name"
                aria-label="Guest name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />
              <Input
                placeholder="Phone"
                aria-label="Customer phone"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
              />
            </div>
          )}

          {/* Optional Promo Code Strip */}
          {showPromoInput && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                setDiscountCode(promoDraft.trim().toUpperCase())
              }}
              className="px-5 py-3 bg-[var(--surface-bg)] border-b border-[var(--surface-border)] flex items-center gap-2"
            >
              <Input
                placeholder="Enter promo code (e.g. WELCOME10)"
                aria-label="Promo code"
                value={promoDraft}
                onChange={(e) => setPromoDraft(e.target.value.toUpperCase())}
                containerClassName="flex-1"
              />
              <Button type="submit" size="sm" variant="secondary">
                Apply
              </Button>
              {discountCode && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label="Clear promo code"
                  onClick={() => {
                    setPromoDraft('')
                    setDiscountCode('')
                  }}
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </form>
          )}

          {/* Cart Items */}
          <div className="px-5 py-4 space-y-3 max-h-[380px] overflow-y-auto">
            {saleItems.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--bb-primary-soft)] text-[var(--bb-primary)]">
                  <ShoppingBag className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  No items in current sale
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Tap <span className="font-bold text-[var(--bb-primary)]">+</span> on any product
                  to start billing.
                </p>
              </div>
            ) : (
              <>
                <div className="divide-y divide-[var(--surface-border)]">
                  {saleItems.map((entry, idx) => {
                    const quotedLine = quote?.items?.[idx]
                    const lineTotal = quotedLine
                      ? Number(quotedLine.line_total)
                      : Number(entry.unit_price || 0) * entry.quantity
                    const isEditingNote = noteTargetKey === entry.lineKey

                    return (
                      <div key={entry.lineKey} className="py-3 first:pt-0 last:pb-0 space-y-2">
                        <div className="flex items-center gap-3">
                          <div className="h-11 w-11 rounded-[10px] overflow-hidden bg-[var(--surface-muted)] border border-[var(--surface-border)] flex items-center justify-center shrink-0">
                            {entry.image_url ? (
                              <img
                                src={entry.image_url}
                                alt={entry.item_name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <Coffee
                                className="h-5 w-5 text-[var(--bb-primary)]"
                                aria-hidden="true"
                              />
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                              {entry.item_name}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                              <span className="tabular-nums">
                                {formatCurrency(entry.unit_price, currency)}
                              </span>
                              {entry.variant_label && <span>• {entry.variant_label}</span>}
                            </div>
                            {entry.addon_names?.length > 0 && (
                              <p className="text-[11px] text-[var(--text-muted)] truncate">
                                + {entry.addon_names.join(', ')}
                              </p>
                            )}
                            {entry.notes && (
                              <button
                                type="button"
                                onClick={() => openNoteEditor(entry)}
                                className="mt-0.5 text-[11px] font-medium text-[var(--bb-primary)] hover:underline text-left cursor-pointer"
                              >
                                Note: “{entry.notes}”
                              </button>
                            )}
                          </div>

                          {/* Quantity Stepper */}
                          <div className="inline-flex items-center rounded-[8px] border border-[var(--surface-border-strong)] bg-[var(--surface-card)] shrink-0">
                            <button
                              type="button"
                              onClick={() => updateLineQuantity(entry.lineKey, entry.quantity - 1)}
                              aria-label={`Decrease ${entry.item_name}`}
                              className="px-2 py-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] rounded-l-[7px] cursor-pointer"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="px-2 text-xs font-bold tabular-nums min-w-[24px] text-center">
                              {entry.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateLineQuantity(entry.lineKey, entry.quantity + 1)}
                              aria-label={`Increase ${entry.item_name}`}
                              className="px-2 py-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] rounded-r-[7px] cursor-pointer"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>

                          {/* Line Total + Delete */}
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-sm font-semibold text-[var(--text-primary)] tabular-nums min-w-[66px] text-right">
                              {formatCurrency(lineTotal, currency)}
                            </span>
                            <button
                              type="button"
                              onClick={() => removeLine(entry.lineKey)}
                              aria-label={`Remove ${entry.item_name}`}
                              className="rounded-[8px] p-1.5 text-[var(--text-muted)] hover:bg-[#fee2e2] hover:text-[#dc2626] cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        {isEditingNote && (
                          <form onSubmit={saveItemNote} className="flex items-center gap-2 pl-14">
                            <input
                              type="text"
                              value={noteDraft}
                              onChange={(e) => setNoteDraft(e.target.value)}
                              placeholder="Kitchen note (e.g. less sugar, extra hot)"
                              maxLength={500}
                              autoFocus
                              className="flex-1 rounded-[8px] border border-[var(--bb-primary)] bg-[var(--surface-bg)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                            />
                            <Button type="submit" size="sm">
                              Save
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => setNoteTargetKey(null)}
                            >
                              Cancel
                            </Button>
                          </form>
                        )}
                      </div>
                    )
                  })}
                </div>

                {/* + Add Note Pill */}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => openNoteEditor()}
                    className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--surface-border)] bg-[var(--surface-bg)] hover:bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] cursor-pointer"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Note
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Quote Error */}
          {quoteError && (
            <div
              role="alert"
              className="mx-5 mb-3 rounded-[10px] border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-xs font-medium text-[#b91c1c] flex items-center justify-between gap-2"
            >
              <span>{quoteError}</span>
              {discountCode && (
                <button
                  type="button"
                  onClick={() => {
                    setPromoDraft('')
                    setDiscountCode('')
                  }}
                  className="underline font-semibold shrink-0 cursor-pointer"
                >
                  Clear promo
                </button>
              )}
            </div>
          )}

          {/* Totals & Payment Footer */}
          <div className="mt-auto border-t border-[var(--surface-border)] bg-[var(--surface-card)] px-5 py-4 space-y-4">
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>Subtotal</span>
                <span className="font-medium text-[var(--text-primary)] tabular-nums">
                  {formatCurrency(displaySubtotal, currency)}
                </span>
              </div>
              {displayDiscount > 0 && (
                <div className="flex justify-between text-[#16a34a] font-medium">
                  <span>Discount ({quote?.discount_code})</span>
                  <span className="tabular-nums">-{formatCurrency(displayDiscount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>Tax ({displayTaxPercent}%)</span>
                <span className="font-medium text-[var(--text-primary)] tabular-nums">
                  {formatCurrency(displayTax, currency)}
                </span>
              </div>
              <div className="flex items-baseline justify-between border-t border-[var(--surface-border)] pt-2.5">
                <span className="text-base font-bold text-[var(--text-primary)]">Total</span>
                <span className="text-xl font-extrabold text-[var(--text-primary)] tabular-nums">
                  {formatCurrency(displayTotal, currency)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <Button
                variant="secondary"
                size="lg"
                disabled={saleItems.length === 0}
                onClick={clearSale}
                className="col-span-1"
              >
                Clear Cart
              </Button>
              <Button
                variant="primary"
                size="lg"
                disabled={saleItems.length === 0 || quoteLoading || Boolean(quoteError)}
                onClick={() => {
                  setCompletedOrder(null)
                  setPayModalOpen(true)
                }}
                className="col-span-2"
              >
                Pay {formatCurrency(displayTotal, currency)}
              </Button>
            </div>
          </div>
        </section>

        {/* RIGHT PANEL: Category Tabs & Product Grid */}
        <section className="lg:col-span-7 rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] shadow-[var(--shadow-card)] p-4 sm:p-5 space-y-4">
          {/* Mobile Search (visible below md when top-bar search is collapsed) */}
          {onSearchChange && (
            <div className="relative md:hidden">
              <Search
                className="h-4 w-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search menu items..."
                aria-label="Search menu items"
                className="w-full rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-bg)] pl-9 pr-4 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>
          )}

          {/* Category Tabs + View Controls */}
          <div className="flex items-center justify-between gap-2">
            <div
              className="flex items-center gap-2 overflow-x-auto pb-1"
              role="tablist"
              aria-label="Menu categories"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedCategoryId === 'all'}
                onClick={() => setSelectedCategoryId('all')}
                className={`shrink-0 rounded-[10px] px-3.5 py-1.5 text-xs sm:text-sm font-semibold cursor-pointer ${
                  selectedCategoryId === 'all'
                    ? 'bg-[var(--bb-primary)] text-white shadow-xs'
                    : 'bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                All
              </button>
              {categories.map((cat) => {
                const active = String(selectedCategoryId) === String(cat.category_id)
                return (
                  <button
                    key={cat.category_id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedCategoryId(String(cat.category_id))}
                    className={`shrink-0 rounded-[10px] px-3.5 py-1.5 text-xs sm:text-sm font-semibold cursor-pointer ${
                      active
                        ? 'bg-[var(--bb-primary)] text-white shadow-xs'
                        : 'bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {cat.name}
                  </button>
                )
              })}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setVegOnly((v) => !v)}
                className={`rounded-[10px] border px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  vegOnly
                    ? 'border-[#16a34a] bg-[#dcfce7] text-[#15803d]'
                    : 'border-[var(--surface-border)] bg-[var(--surface-card)] text-[var(--text-secondary)]'
                }`}
              >
                Veg
              </button>
              <button
                type="button"
                onClick={() => setCompactGrid((v) => !v)}
                aria-label="Toggle product grid density"
                title={compactGrid ? 'Standard grid' : 'Compact grid'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {compactGrid ? (
                  <List className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* Product Grid */}
          {catalogLoading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
              {Array.from({ length: 8 }).map((_, idx) => (
                <Skeleton key={idx} className="h-44 w-full rounded-[12px]" />
              ))}
            </div>
          ) : catalogError ? (
            <ErrorState title="Menu catalog unavailable" message={catalogError} onRetry={loadCatalog} />
          ) : filteredItems.length === 0 ? (
            <EmptyState
              icon={Coffee}
              title="No matching menu items"
              description={
                menuItems.length === 0
                  ? 'Add categories and items in Menu & Add-ons to start taking orders.'
                  : 'Try clearing your search or selecting another category.'
              }
              action={
                menuItems.length > 0 ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setSelectedCategoryId('all')
                      setVegOnly(false)
                      onSearchChange?.('')
                    }}
                  >
                    Reset Filters
                  </Button>
                ) : null
              }
            />
          ) : (
            <div
              className={`grid gap-3 ${
                compactGrid
                  ? 'grid-cols-2 sm:grid-cols-3'
                  : 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-4'
              }`}
            >
              {filteredItems.map((item) => {
                const defaultVar =
                  item.variants?.find((v) => v.is_default) || item.variants?.[0]
                const displayPrice = defaultVar ? defaultVar.price : item.base_price
                const unavailable = !item.is_available
                const hasCustom =
                  (item.variants?.length || 0) > 1 || (item.addon_groups?.length || 0) > 0

                return (
                  <article
                    key={item.item_id}
                    className={`group rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-2.5 flex flex-col justify-between gap-2.5 transition-all ${
                      unavailable
                        ? 'opacity-55'
                        : 'hover:border-[var(--bb-primary-border)] hover:shadow-sm'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={unavailable}
                      onClick={() =>
                        hasCustom ? setCustomizingItem(item) : handleQuickAddItem(item)
                      }
                      className="text-left space-y-2 focus:outline-none cursor-pointer disabled:cursor-not-allowed"
                    >
                      <div className="relative aspect-[4/3] w-full rounded-[10px] overflow-hidden bg-[var(--surface-muted)] flex items-center justify-center">
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={item.name}
                            className="h-full w-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                            loading="lazy"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center text-[var(--bb-primary)]/75">
                            <Coffee className="h-7 w-7" aria-hidden="true" />
                          </div>
                        )}
                        <span
                          title={item.is_veg ? 'Vegetarian' : 'Non-Vegetarian'}
                          className={`absolute top-2 left-2 inline-flex h-4 w-4 items-center justify-center rounded-[4px] bg-white/95 border ${
                            item.is_veg ? 'border-[#16a34a]' : 'border-[#dc2626]'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              item.is_veg ? 'bg-[#16a34a]' : 'bg-[#dc2626]'
                            }`}
                          />
                        </span>
                        {unavailable && (
                          <span className="absolute inset-x-2 bottom-2 rounded-[6px] bg-slate-900/75 px-2 py-0.5 text-center text-[10px] font-semibold text-white">
                            Out of Stock
                          </span>
                        )}
                      </div>

                      <div>
                        <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                          {item.name}
                        </p>
                        {item.variants?.length > 1 && (
                          <p className="text-[11px] text-[var(--text-secondary)]">
                            {item.variants.length} sizes • Tap to choose
                          </p>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="text-sm font-bold text-[var(--text-primary)] tabular-nums">
                        {formatCurrency(displayPrice, currency)}
                      </span>
                      <button
                        type="button"
                        disabled={unavailable}
                        onClick={() => handleQuickAddItem(item)}
                        aria-label={`Add ${item.name}`}
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--bb-primary)] hover:bg-[var(--bb-primary-hover)] text-white shadow-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      </div>

      {/* Item Variant / Addon Customization Modal */}
      <ItemCustomizationSheet
        open={Boolean(customizingItem)}
        onClose={() => setCustomizingItem(null)}
        cafeId={cafeId}
        item={customizingItem}
        currency={currency}
        onAddToCart={addLineEntry}
      />

      {/* Payment & Receipt Modal */}
      <Modal
        open={payModalOpen}
        onClose={() => {
          if (!submittingPayment) {
            setPayModalOpen(false)
            setCompletedOrder(null)
          }
        }}
        title={completedOrder ? 'Payment Recorded' : 'Complete POS Payment'}
        description={
          completedOrder
            ? `Order #${completedOrder.order_id} • ${completedOrder.token_label || 'Counter'}`
            : `Total payable: ${formatCurrency(displayTotal, currency)}`
        }
        size="sm"
        footer={
          completedOrder ? (
            <div className="w-full flex items-center justify-between gap-2">
              <Link
                to={`/c/${cafeId}/orders/${completedOrder.order_id}/bill`}
                target="_blank"
                rel="noreferrer"
              >
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<Receipt className="h-4 w-4" />}
                  rightIcon={<ExternalLink className="h-3.5 w-3.5" />}
                >
                  Open Bill
                </Button>
              </Link>
              <Button
                onClick={() => {
                  setPayModalOpen(false)
                  setCompletedOrder(null)
                }}
              >
                New Sale
              </Button>
            </div>
          ) : (
            <>
              <Button
                variant="ghost"
                disabled={submittingPayment}
                onClick={() => setPayModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                form="pos-payment-form"
                loading={submittingPayment}
                leftIcon={<CheckCircle2 className="h-4 w-4" />}
              >
                Confirm {formatCurrency(displayTotal, currency)}
              </Button>
            </>
          )
        }
      >
        {completedOrder ? (
          <div className="py-4 text-center space-y-3">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#dcfce7] text-[#16a34a]">
              <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
            </div>
            <div>
              <p className="text-lg font-bold text-[var(--text-primary)]">
                {completedOrder.payment_status === 'paid'
                  ? 'Payment Successful'
                  : 'Order Sent to Kitchen'}
              </p>
              <p className="text-2xl font-extrabold text-[var(--bb-primary)] mt-1 tabular-nums">
                {formatCurrency(completedOrder.total, currency)}
              </p>
            </div>
            <div className="rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-bg)] p-3 text-xs text-[var(--text-secondary)] space-y-1">
              <p>
                Order <strong className="text-[var(--text-primary)]">#{completedOrder.order_id}</strong>
                {completedOrder.token_label ? ` • Token ${completedOrder.token_label}` : ''}
              </p>
              <p>
                Status: <strong className="uppercase">{completedOrder.payment_status}</strong>
                {completedOrder.payment_method ? ` (${completedOrder.payment_method})` : ''}
              </p>
            </div>
          </div>
        ) : (
          <form id="pos-payment-form" onSubmit={handleCompletePayment} className="space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Payment Method
              </p>
              <div className="grid grid-cols-2 gap-2">
                {PAYMENT_OPTIONS.map((opt) => {
                  const Icon = opt.icon
                  const active = paymentMethod === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPaymentMethod(opt.id)}
                      className={`flex items-center gap-2 rounded-[10px] border px-3 py-2.5 text-xs font-semibold cursor-pointer ${
                        active
                          ? 'border-[var(--bb-primary)] bg-[var(--bb-primary-soft)] text-[var(--bb-primary-active)]'
                          : 'border-[var(--surface-border)] hover:bg-[var(--surface-bg)] text-[var(--text-primary)]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{opt.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Table # (optional)"
                placeholder="Counter"
                value={tableNo}
                onChange={(e) => setTableNo(e.target.value)}
              />
              <Input
                label="Guest Name"
                placeholder="Walk-in Guest"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />
            </div>

            <Input
              label="Guest Phone (optional)"
              type="tel"
              placeholder="10-digit number"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
            />
          </form>
        )}
      </Modal>
    </>
  )
}
