import { useCallback, useEffect, useMemo, useState } from 'react'
import { Clock, Coffee, MapPin, Search, ShoppingBag, SlidersHorizontal } from 'lucide-react'
import toast from 'react-hot-toast'
import { useOutletContext } from 'react-router-dom'
import { customerApi } from '../../api'
import {
  Badge,
  Button,
  CardSkeletonGrid,
  EmptyState,
  ErrorState,
} from '../../components'
import { CartDrawer } from '../../components/customer/CartDrawer'
import { ItemCustomizationSheet } from '../../components/customer/ItemCustomizationSheet'
import { MenuItemQuickAdd } from '../../components/customer/MenuItemQuickAdd'
import { useDebounce } from '../../hooks/useDebounce'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { useCartStore } from '../../store/cartStore'
import { parseApiError } from '../../utils/apiErrors'
import { useOutletRouteContext } from '../../utils/customerPaths'
import {
  estimateCatalogSubtotal,
  itemHasCustomizations,
  resolveSelectedVariant,
} from '../../utils/customerQuickAdd'
import { formatCurrency, formatScheduleTime } from '../../utils/formatters'

export function CustomerMenuPage() {
  const { cafeId } = useOutletRouteContext()
  const { cafe } = useOutletContext() || {}
  useDocumentTitle(cafe?.name ? `${cafe.name} Menu` : 'Menu')

  const { items: cartItems, tableNo, discountCode, setTableNo, addItem, updateQuantity } =
    useCartStore()

  const [categories, setCategories] = useState([])
  const [allCategoryTabs, setAllCategoryTabs] = useState([])
  const [selectedCategoryId, setSelectedCategoryId] = useState('all')
  const [vegFilter, setVegFilter] = useState('all')
  const [availableOnly, setAvailableOnly] = useState(false)
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search, 250)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [activeItem, setActiveItem] = useState(null)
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
      if (selectedCategoryId !== 'all') params.category_id = selectedCategoryId
      if (vegFilter === 'veg') params.is_veg = true
      if (vegFilter === 'nonveg') params.is_veg = false
      if (availableOnly) params.available_only = true
      if (debouncedSearch.trim()) params.search = debouncedSearch.trim()

      const data = await customerApi.getCafeMenu(cafeId, params)
      const fetchedCats = data.categories || []
      setCategories(fetchedCats)
      if (
        (selectedCategoryId === 'all' &&
          !debouncedSearch.trim() &&
          vegFilter === 'all' &&
          !availableOnly) ||
        allCategoryTabs.length === 0
      ) {
        setAllCategoryTabs(
          fetchedCats.map((c) => ({
            category_id: c.category_id,
            name: c.name,
          })),
        )
      }
    } catch (err) {
      setError(parseApiError(err, 'Failed to load menu').message)
    } finally {
      setLoading(false)
    }
  }, [cafeId, selectedCategoryId, vegFilter, availableOnly, debouncedSearch, allCategoryTabs.length])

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
    if (!cafeId || cartItems.length === 0) return ''
    return JSON.stringify({ cafeId, discountCode, cartItems })
  }, [cafeId, discountCode, cartItems])

  useEffect(() => {
    if (!cartQuoteKey) return undefined
    let active = true
    customerApi
      .quoteOrder(cafeId, {
        items: cartItems.map((entry) => ({
          item_id: entry.item_id,
          variant_id: entry.variant_id,
          addon_ids: entry.addon_ids || [],
          quantity: entry.quantity,
          notes: entry.notes || null,
        })),
        discount_code: discountCode || null,
      })
      .then((res) => {
        if (active) setBottomQuoteState({ key: cartQuoteKey, quote: res.quote })
      })
      .catch(() => {
        if (active) setBottomQuoteState({ key: cartQuoteKey, quote: null })
      })
    return () => {
      active = false
    }
  }, [cartQuoteKey, cafeId, cartItems, discountCode])

  const bottomQuote =
    cartQuoteKey && bottomQuoteState.key === cartQuoteKey ? bottomQuoteState.quote : null

  const totalCartCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems],
  )

  const currency = cafe?.currency || 'INR'

  const itemLookup = useMemo(() => {
    const map = new Map()
    for (const cat of categories) {
      for (const item of cat.items || []) {
        map.set(String(item.item_id), item)
      }
    }
    return map
  }, [categories])

  const cartLinesByItemId = useMemo(() => {
    const grouped = new Map()
    for (const line of cartItems) {
      const key = Number(line.item_id)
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
    addItem(cafeId, entry)
    toast.success(`${entry.item_name} added to cart`)
  }

  const handleQuickAddSimple = (entry) => {
    addItem(cafeId, entry)
  }

  const handleOpenCartForMultiVariant = (item) => {
    toast(`Multiple options of ${item.name} are in your cart — choose one to update.`)
    setCartOpen(true)
  }

  const handleOpenCustomizationModal = (item, preferredVariantId = null) => {
    const resolvedVar = resolveSelectedVariant(
      item,
      preferredVariantId ?? selectedVariants[item.item_id],
    )
    setActiveItem({
      item,
      variantId: resolvedVar ? resolvedVar.variant_id : null,
    })
  }

  const visibleCategories = useMemo(
    () => categories.filter((c) => (c.items || []).length > 0),
    [categories],
  )

  return (
    <div className="space-y-5">
      <section className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-4 sm:p-5 shadow-[var(--shadow-card)] space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
              {cafe?.name}
            </h1>
            {cafe?.address && (
              <p className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                <MapPin className="h-3.5 w-3.5 text-[var(--bb-primary)]" aria-hidden="true" />
                {cafe.address}
              </p>
            )}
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

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <div className="relative flex-1">
            <Search
              className="h-4 w-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search coffee, pastries, sandwiches..."
              aria-label="Search menu items"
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

        {allCategoryTabs.length > 0 && (
          <div
            className="flex items-center gap-2 overflow-x-auto pb-1 pt-1"
            role="tablist"
            aria-label="Menu categories"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedCategoryId === 'all'}
              onClick={() => setSelectedCategoryId('all')}
              className={`shrink-0 rounded-[var(--radius-control)] px-4 py-2 text-xs font-semibold min-h-[36px] cursor-pointer ${
                selectedCategoryId === 'all'
                  ? 'bg-[var(--bb-primary)] text-white shadow-xs'
                  : 'bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              All Categories
            </button>
            {allCategoryTabs.map((cat) => (
              <button
                key={cat.category_id}
                type="button"
                role="tab"
                aria-selected={String(selectedCategoryId) === String(cat.category_id)}
                onClick={() => setSelectedCategoryId(String(cat.category_id))}
                className={`shrink-0 rounded-[var(--radius-control)] px-4 py-2 text-xs font-semibold min-h-[36px] cursor-pointer ${
                  String(selectedCategoryId) === String(cat.category_id)
                    ? 'bg-[var(--bb-primary)] text-white shadow-xs'
                    : 'bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        )}
      </section>

      {loading ? (
        <CardSkeletonGrid count={6} />
      ) : error ? (
        <ErrorState title="Could not load menu" message={error} onRetry={loadMenu} />
      ) : visibleCategories.length === 0 ? (
        <EmptyState
          icon={Coffee}
          title="No menu items match your filters"
          description="Try clearing your search or switching category/diet filters."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setSelectedCategoryId('all')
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
          {visibleCategories.map((category) => (
            <section key={category.category_id} className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
                  {category.name}
                </h2>
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  {category.items.length} item{category.items.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5 sm:gap-4">
                {category.items.map((item) => {
                  const unavailable = !item.is_orderable
                  const variants = item.variants || []
                  const selectedVar = resolveSelectedVariant(item, selectedVariants[item.item_id])
                  const displayPrice = selectedVar ? selectedVar.price : item.base_price
                  const hasSchedule = Boolean(item.available_from || item.available_to)
                  const matchingLines = cartLinesByItemId.get(Number(item.item_id)) || []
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
                            <Coffee
                              className="h-8 w-8 text-[var(--bb-primary)]/75"
                              aria-hidden="true"
                            />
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
                            onQuickAdd={handleQuickAddSimple}
                            onOpenCustomizations={handleOpenCustomizationModal}
                            onChangeLineQuantity={updateQuantity}
                            onOpenCart={handleOpenCartForMultiVariant}
                          />
                        </div>

                        <div>
                          <h3 className="font-bold text-sm text-[var(--text-primary)] truncate">
                            {item.name}
                          </h3>

                          {item.description && (
                            <p className="mt-0.5 text-xs text-[var(--text-secondary)] line-clamp-2">
                              {item.description}
                            </p>
                          )}

                          <div className="mt-2 flex flex-wrap items-center gap-1">
                            {!item.is_available ? (
                              <Badge tone="danger">Out of Stock</Badge>
                            ) : !item.within_schedule ? (
                              <Badge tone="warning">
                                Outside Hours ({formatScheduleTime(item.available_from)}–
                                {formatScheduleTime(item.available_to)})
                              </Badge>
                            ) : null}

                            {hasSchedule && item.within_schedule && (
                              <Badge tone="info">
                                {formatScheduleTime(item.available_from) || '00:00'}–
                                {formatScheduleTime(item.available_to) || '23:59'}
                              </Badge>
                            )}

                            {item.prep_time_min != null && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-secondary)]">
                                <Clock className="h-3 w-3" aria-hidden="true" />
                                {item.prep_time_min}m
                              </span>
                            )}
                          </div>

                          {variants.length > 0 && (
                            <div
                              className="mt-2 flex flex-wrap gap-1.5"
                              role={variants.length > 1 ? 'radiogroup' : undefined}
                              aria-label={variants.length > 1 ? `Variants for ${item.name}` : undefined}
                            >
                              {variants.map((variant) => {
                                const isSelected =
                                  Number(selectedVar?.variant_id) === Number(variant.variant_id)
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
                            Sold Out
                          </span>
                        ) : isCustomizable ? (
                          <button
                            type="button"
                            onClick={() => handleOpenCustomizationModal(item)}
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
            </section>
          ))}
        </div>
      )}

      {/* Sticky Teal Cart Bar */}
      {totalCartCount > 0 && (
        <div className="fixed bottom-4 inset-x-4 z-40 mx-auto max-w-4xl">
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
                  {totalCartCount} item{totalCartCount === 1 ? '' : 's'} in cart
                </p>
                <p className="text-base font-bold tabular-nums">
                  {bottomQuote
                    ? formatCurrency(bottomQuote.total, bottomQuote.currency || currency)
                    : estimatedSubtotal > 0
                      ? formatCurrency(estimatedSubtotal, currency)
                      : 'View Server Quote'}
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
        open={Boolean(activeItem)}
        onClose={() => setActiveItem(null)}
        cafeId={cafeId}
        item={activeItem?.item}
        initialVariantId={activeItem?.variantId ?? null}
        currency={currency}
        onAddToCart={handleAddToCart}
      />

      <CartDrawer
        key={`cart-${discountCode}-${cartOpen}`}
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        cafeId={cafeId}
        currency={currency}
      />
    </div>
  )
}
