import { useCallback, useEffect, useMemo, useState } from 'react'
import { Clock, Coffee, Search, ShoppingBag, SlidersHorizontal, Store } from 'lucide-react'
import toast from 'react-hot-toast'
import { useOutletContext, useParams } from 'react-router-dom'
import { foodCourtApi } from '../../api'
import {
  Badge,
  Button,
  CardSkeletonGrid,
  EmptyState,
  ErrorState,
} from '../../components'
import { ItemCustomizationSheet } from '../../components/customer/ItemCustomizationSheet'
import { MenuItemQuickAdd } from '../../components/customer/MenuItemQuickAdd'
import { FoodCourtCartDrawer } from '../../components/foodcourt/FoodCourtCartDrawer'
import { useDebounce } from '../../hooks/useDebounce'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { buildFcQuotePayload, useFoodCourtCartStore } from '../../store/foodCourtCartStore'
import { parseApiError } from '../../utils/apiErrors'
import {
  estimateCatalogSubtotal,
  itemHasCustomizations,
  resolveSelectedVariant,
} from '../../utils/customerQuickAdd'
import { formatCurrency, formatScheduleTime } from '../../utils/formatters'

export function FoodCourtMenuPage() {
  const { foodCourtId } = useParams()
  const { foodCourt } = useOutletContext() || {}
  useDocumentTitle(foodCourt?.name ? `${foodCourt.name} — Stalls & Menu` : 'Food Court Menu')

  const {
    items: cartItems,
    tableNo,
    discountCodes,
    stallNotes,
    setTableNo,
    addItem,
    updateQuantity,
  } = useFoodCourtCartStore()

  const [stalls, setStalls] = useState([])
  const [selectedStallId, setSelectedStallId] = useState('all')
  const [vegFilter, setVegFilter] = useState('all')
  const [availableOnly, setAvailableOnly] = useState(false)
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search, 250)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [activeEntry, setActiveEntry] = useState(null) // { cafe, item, variantId }
  const [selectedVariants, setSelectedVariants] = useState({})
  const [cartOpen, setCartOpen] = useState(false)
  const [editingTable, setEditingTable] = useState(false)
  const [tableDraft, setTableDraft] = useState(tableNo || '')

  const [bottomQuoteState, setBottomQuoteState] = useState({ key: '', quote: null })

  const loadMenu = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = {}
      if (selectedStallId !== 'all') params.cafe_id = selectedStallId
      if (vegFilter === 'veg') params.is_veg = true
      if (vegFilter === 'nonveg') params.is_veg = false
      if (availableOnly) params.available_only = true
      if (debouncedSearch.trim()) params.search = debouncedSearch.trim()

      const data = await foodCourtApi.getMenu(foodCourtId, params)
      setStalls(data.stalls || [])
    } catch (err) {
      setError(parseApiError(err, 'Failed to load food court menu').message)
    } finally {
      setLoading(false)
    }
  }, [foodCourtId, selectedStallId, vegFilter, availableOnly, debouncedSearch])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadMenu()
    })
    return () => {
      active = false
    }
  }, [loadMenu])

  const cartQuoteKey = useMemo(() => {
    if (!foodCourtId || cartItems.length === 0) return ''
    return JSON.stringify({ foodCourtId, discountCodes, cartItems })
  }, [foodCourtId, discountCodes, cartItems])

  useEffect(() => {
    if (!cartQuoteKey) return undefined
    let active = true
    const stallsPayload = buildFcQuotePayload(cartItems, discountCodes, stallNotes)
    foodCourtApi
      .quoteOrder(foodCourtId, { stalls: stallsPayload })
      .then((res) => {
        if (active) setBottomQuoteState({ key: cartQuoteKey, quote: res.quote })
      })
      .catch(() => {
        if (active) setBottomQuoteState({ key: cartQuoteKey, quote: null })
      })
    return () => {
      active = false
    }
  }, [cartQuoteKey, foodCourtId, cartItems, discountCodes, stallNotes])

  const bottomQuote =
    cartQuoteKey && bottomQuoteState.key === cartQuoteKey ? bottomQuoteState.quote : null

  const totalCartCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems],
  )
  const cartStallCount = useMemo(
    () => new Set(cartItems.map((i) => i.cafe_id)).size,
    [cartItems],
  )

  const stallSelectorList = useMemo(() => {
    return foodCourt?.stalls?.length ? foodCourt.stalls : stalls
  }, [foodCourt, stalls])

  const visibleStalls = useMemo(() => {
    return stalls.filter((s) => (s.categories || []).some((c) => (c.items || []).length > 0))
  }, [stalls])

  const itemLookup = useMemo(() => {
    const map = new Map()
    for (const s of stalls) {
      for (const c of s.categories || []) {
        for (const item of c.items || []) {
          map.set(`${s.cafe_id}::${item.item_id}`, item)
        }
      }
    }
    return map
  }, [stalls])

  const cartLinesByStallAndItem = useMemo(() => {
    const grouped = new Map()
    for (const line of cartItems) {
      const key = `${line.cafe_id}::${line.item_id}`
      const list = grouped.get(key)
      if (list) {
        list.push(line)
      } else {
        grouped.set(key, [line])
      }
    }
    return grouped
  }, [cartItems])

  const estimatedSubtotal = useMemo(
    () => estimateCatalogSubtotal(cartItems, itemLookup),
    [cartItems, itemLookup],
  )

  const handleAddToCart = (entry) => {
    if (!activeEntry?.cafe) return
    addItem(foodCourtId, activeEntry.cafe, entry)
    toast.success(`${entry.item_name} (${activeEntry.cafe.name}) added to cart`)
  }

  const handleQuickAddSimple = (stall, entry) => {
    addItem(foodCourtId, stall, entry)
  }

  const handleOpenCartForMultiVariant = (item) => {
    toast(`Multiple options of ${item.name} are in your cart — choose one to update.`)
    setCartOpen(true)
  }

  const handleOpenCustomizationModal = (cafe, item, preferredVariantId = null) => {
    const resolvedVar = resolveSelectedVariant(
      item,
      preferredVariantId ?? selectedVariants[item.item_id],
    )
    setActiveEntry({
      cafe,
      item,
      variantId: resolvedVar ? resolvedVar.variant_id : null,
    })
  }

  return (
    <div className="space-y-5">
      {/* Header & Filters */}
      <section className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-4 sm:p-5 shadow-[var(--shadow-card)] space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold">{foodCourt?.name}</h1>
            <p className="text-xs text-[var(--text-secondary)]">
              {stallSelectorList.length} participating stall(s) • Mix &amp; match into one shared cart
            </p>
          </div>

          <div className="flex items-center gap-2">
            {editingTable ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  setTableNo(tableDraft.trim())
                  setEditingTable(false)
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  value={tableDraft}
                  onChange={(e) => setTableDraft(e.target.value)}
                  placeholder="Table #"
                  aria-label="Table number"
                  className="w-24 rounded-[8px] border border-[var(--surface-border-strong)] bg-[var(--surface-bg)] px-2.5 py-1.5 text-xs font-semibold"
                />
                <Button type="submit" size="sm">
                  Save
                </Button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setTableDraft(tableNo || '')
                  setEditingTable(true)
                }}
                className="rounded-[var(--radius-control)] border border-[var(--bb-primary-border)] bg-[var(--bb-primary-soft)] px-3 py-2 text-xs font-semibold text-[var(--bb-primary-active)] cursor-pointer min-h-[38px]"
              >
                {tableNo ? `Table ${tableNo} (Change)` : 'Set Table #'}
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search
              className="h-4 w-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search dishes across all stalls..."
              aria-label="Search food court dishes"
              className="w-full rounded-[var(--radius-control)] border border-[var(--surface-border-strong)] bg-[var(--surface-bg)] pl-10 pr-4 py-2 text-sm min-h-[42px]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: 'All' },
              { id: 'veg', label: 'Veg' },
              { id: 'nonveg', label: 'Non-Veg' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setVegFilter(opt.id)}
                className={`rounded-[var(--radius-control)] px-3.5 py-2 text-xs font-semibold min-h-[40px] border cursor-pointer ${
                  vegFilter === opt.id
                    ? 'bg-[var(--bb-primary)] border-[var(--bb-primary)] text-white'
                    : 'bg-[var(--surface-card)] border-[var(--surface-border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setAvailableOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-[var(--radius-control)] px-3.5 py-2 text-xs font-semibold min-h-[40px] border cursor-pointer ${
                availableOnly
                  ? 'bg-[#16a34a] border-[#16a34a] text-white'
                  : 'bg-[var(--surface-card)] border-[var(--surface-border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              In Stock
            </button>
          </div>
        </div>
      </section>

      {/* Sticky Stall Selector */}
      {stallSelectorList.length > 0 && (
        <div className="sticky top-[65px] z-20 -mx-4 px-4 py-2.5 bg-[var(--surface-bg)]/95 backdrop-blur-md border-b border-[var(--surface-border)]">
          <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={selectedStallId === 'all'}
              onClick={() => setSelectedStallId('all')}
              className={`shrink-0 rounded-[var(--radius-card)] border px-4 py-2.5 text-left min-w-[120px] cursor-pointer ${
                selectedStallId === 'all'
                  ? 'border-[var(--bb-primary)] bg-[var(--bb-primary)] text-white shadow-xs'
                  : 'border-[var(--surface-border)] bg-[var(--surface-card)] text-[var(--text-primary)]'
              }`}
            >
              <p className="text-xs font-bold">All Stalls</p>
              <p className="text-[11px] opacity-80">{stallSelectorList.length} kitchens</p>
            </button>

            {stallSelectorList.map((stall) => {
              const active = String(selectedStallId) === String(stall.cafe_id)
              return (
                <button
                  key={stall.cafe_id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedStallId(String(stall.cafe_id))}
                  className={`shrink-0 flex items-center gap-2.5 rounded-[var(--radius-card)] border px-3.5 py-2 text-left min-w-[180px] max-w-[240px] cursor-pointer ${
                    active
                      ? 'border-[var(--bb-primary)] bg-[var(--bb-primary-soft)]'
                      : 'border-[var(--surface-border)] bg-[var(--surface-card)]'
                  }`}
                >
                  {stall.logo_url ? (
                    <img
                      src={stall.logo_url}
                      alt={stall.name}
                      className="h-9 w-9 rounded-[8px] object-cover shrink-0 border border-[var(--surface-border)]"
                    />
                  ) : (
                    <div className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[var(--bb-primary-soft)] text-[var(--bb-primary)] shrink-0">
                      <Store className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold truncate">{stall.name}</p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      {stall.cuisine && (
                        <span className="text-[10px] text-[var(--text-secondary)] truncate">
                          {stall.cuisine}
                        </span>
                      )}
                      <span
                        className={`text-[10px] font-bold ${
                          stall.is_open === false ? 'text-[#dc2626]' : 'text-[#16a34a]'
                        }`}
                      >
                        {stall.is_open === false ? '• Closed' : '• Open'}
                      </span>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Menu Grid Grouped by Stall */}
      {loading ? (
        <CardSkeletonGrid count={6} />
      ) : error ? (
        <ErrorState title="Could not load food court menu" message={error} onRetry={loadMenu} />
      ) : visibleStalls.length === 0 ? (
        <EmptyState
          icon={Store}
          title="No dishes match your filters"
          description="Try clearing your search, switching stalls, or turning off filters."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setSelectedStallId('all')
                setVegFilter('all')
                setAvailableOnly(false)
                setSearch('')
              }}
            >
              Reset Filters
            </Button>
          }
        />
      ) : (
        <div className="space-y-8">
          {visibleStalls.map((stall) => {
            const stallClosed = stall.is_open === false
            const currency = stall.currency || 'INR'

            return (
              <section key={stall.cafe_id} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--surface-border)]">
                  <div className="flex items-center gap-2.5">
                    {stall.logo_url ? (
                      <img
                        src={stall.logo_url}
                        alt={stall.name}
                        className="h-9 w-9 rounded-[8px] object-cover border border-[var(--surface-border)]"
                      />
                    ) : (
                      <div className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[var(--bb-primary-soft)] text-[var(--bb-primary)]">
                        <Store className="h-4 w-4" />
                      </div>
                    )}
                    <div>
                      <h2 className="text-lg font-bold leading-tight">{stall.name}</h2>
                      {stall.cuisine && (
                        <p className="text-xs text-[var(--text-secondary)]">{stall.cuisine}</p>
                      )}
                    </div>
                  </div>
                  <Badge tone={stallClosed ? 'danger' : 'success'} dot>
                    {stallClosed ? 'Closed' : 'Open for Orders'}
                  </Badge>
                </div>

                {(stall.categories || [])
                  .filter((c) => (c.items || []).length > 0)
                  .map((category) => (
                    <div key={category.category_id} className="space-y-3">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                        {category.name}
                      </h3>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5 sm:gap-4">
                        {category.items.map((item) => {
                          const unavailable = stallClosed || !item.is_orderable
                          const variants = item.variants || []
                          const selectedVar = resolveSelectedVariant(
                            item,
                            selectedVariants[item.item_id],
                          )
                          const displayPrice = selectedVar ? selectedVar.price : item.base_price
                          const matchingLines =
                            cartLinesByStallAndItem.get(`${stall.cafe_id}::${item.item_id}`) || []
                          const isCustomizable = itemHasCustomizations(item)

                          return (
                            <article
                              key={item.item_id}
                              className={`rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-3 flex flex-col justify-between gap-2.5 shadow-[var(--shadow-card)] transition-all ${
                                unavailable
                                  ? 'opacity-65 grayscale-[25%]'
                                  : 'hover:border-[var(--bb-primary-border)] hover:shadow-md'
                              }`}
                            >
                              <div className="space-y-2.5">
                                <div className="relative aspect-[4/3] w-full rounded-[10px] overflow-hidden bg-[var(--surface-muted)] flex items-center justify-center border border-[var(--surface-border)]">
                                  {item.image_url ? (
                                    <img
                                      src={item.image_url}
                                      alt={item.name}
                                      className="h-full w-full object-cover"
                                      loading="lazy"
                                    />
                                  ) : (
                                    <Coffee className="h-8 w-8 text-[var(--bb-primary)]/75" />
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

                                  <MenuItemQuickAdd
                                    item={item}
                                    selectedVariantId={selectedVar?.variant_id ?? null}
                                    matchingLines={matchingLines}
                                    disabled={unavailable}
                                    onQuickAdd={(entry) => handleQuickAddSimple(stall, entry)}
                                    onOpenCustomizations={(selectedItem, variantId) =>
                                      handleOpenCustomizationModal(stall, selectedItem, variantId)
                                    }
                                    onChangeLineQuantity={updateQuantity}
                                    onOpenCart={handleOpenCartForMultiVariant}
                                  />
                                </div>

                                <div>
                                  <h4 className="font-bold text-sm text-[var(--text-primary)] truncate">
                                    {item.name}
                                  </h4>

                                  {item.description && (
                                    <p className="mt-0.5 text-xs text-[var(--text-secondary)] line-clamp-2">
                                      {item.description}
                                    </p>
                                  )}

                                  <div className="mt-2 flex flex-wrap items-center gap-1">
                                    {stallClosed ? (
                                      <Badge tone="danger">Stall Closed</Badge>
                                    ) : !item.is_available ? (
                                      <Badge tone="danger">Out of Stock</Badge>
                                    ) : !item.within_schedule ? (
                                      <Badge tone="warning">
                                        Outside Hours ({formatScheduleTime(item.available_from)}–
                                        {formatScheduleTime(item.available_to)})
                                      </Badge>
                                    ) : null}
                                    {item.prep_time_min != null && (
                                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-secondary)]">
                                        <Clock className="h-3 w-3" />
                                        {item.prep_time_min}m
                                      </span>
                                    )}
                                  </div>

                                  {variants.length > 0 && (
                                    <div
                                      className="mt-2 flex flex-wrap gap-1.5"
                                      role={variants.length > 1 ? 'radiogroup' : undefined}
                                      aria-label={
                                        variants.length > 1 ? `Variants for ${item.name}` : undefined
                                      }
                                    >
                                      {variants.map((variant) => {
                                        const isSelected =
                                          Number(selectedVar?.variant_id) ===
                                          Number(variant.variant_id)
                                        return (
                                          <button
                                            key={variant.variant_id}
                                            type="button"
                                            disabled={unavailable}
                                            aria-pressed={isSelected}
                                            onClick={() =>
                                              setSelectedVariants((prev) => ({
                                                ...prev,
                                                [item.item_id]: variant.variant_id,
                                              }))
                                            }
                                            className={`rounded-[8px] border px-2 py-1 text-[11px] font-semibold leading-tight transition-colors cursor-pointer disabled:cursor-not-allowed ${
                                              isSelected
                                                ? 'border-[var(--bb-primary)] bg-[var(--bb-primary-soft)] text-[var(--bb-primary-active)]'
                                                : 'border-[var(--surface-border-strong)] bg-[var(--surface-bg)] text-[var(--text-secondary)] hover:border-[var(--bb-primary-border)] hover:text-[var(--text-primary)]'
                                            }`}
                                          >
                                            {variant.label}
                                          </button>
                                        )
                                      })}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--surface-border)]">
                                <p className="text-sm sm:text-base font-bold text-[var(--text-primary)] tabular-nums">
                                  {formatCurrency(displayPrice, currency)}
                                </p>

                                {unavailable ? (
                                  <span className="text-[11px] font-semibold text-[#dc2626]">
                                    {stallClosed ? 'Closed' : 'Sold Out'}
                                  </span>
                                ) : isCustomizable ? (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenCustomizationModal(stall, item)}
                                    className="text-[11px] font-semibold text-[var(--bb-primary)] hover:underline cursor-pointer"
                                  >
                                    Customise
                                  </button>
                                ) : null}
                              </div>
                            </article>
                          )
                        })}
                      </div>
                    </div>
                  ))}
              </section>
            )
          })}
        </div>
      )}

      {totalCartCount > 0 && (
        <div className="fixed bottom-4 inset-x-4 z-40 mx-auto max-w-5xl">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="w-full flex items-center justify-between gap-4 rounded-[var(--radius-card)] bg-[var(--bb-primary)] hover:bg-[var(--bb-primary-hover)] text-white px-5 py-3.5 shadow-[var(--shadow-elevated)] cursor-pointer min-h-[58px]"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-white/18">
                <ShoppingBag className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="text-left">
                <p className="text-xs font-medium text-white/85">
                  {totalCartCount} item{totalCartCount === 1 ? '' : 's'} • {cartStallCount} stall
                  {cartStallCount === 1 ? '' : 's'}
                </p>
                <p className="text-base font-bold tabular-nums">
                  {bottomQuote
                    ? formatCurrency(bottomQuote.total, bottomQuote.currency || 'INR')
                    : estimatedSubtotal > 0
                      ? formatCurrency(estimatedSubtotal, 'INR')
                      : 'View Shared Cart'}
                </p>
              </div>
            </div>
            <span className="rounded-[10px] bg-white text-[var(--bb-primary)] px-4 py-2 text-sm font-bold shadow-xs">
              View Cart
            </span>
          </button>
        </div>
      )}

      <ItemCustomizationSheet
        open={Boolean(activeEntry)}
        onClose={() => setActiveEntry(null)}
        cafeId={activeEntry?.cafe?.cafe_id}
        item={activeEntry?.item}
        initialVariantId={activeEntry?.variantId ?? null}
        currency={activeEntry?.cafe?.currency || 'INR'}
        onAddToCart={handleAddToCart}
      />

      <FoodCourtCartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        foodCourtId={foodCourtId}
      />
    </div>
  )
}

