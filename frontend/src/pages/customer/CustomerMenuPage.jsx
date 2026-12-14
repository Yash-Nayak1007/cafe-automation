import { useCallback, useEffect, useMemo, useState } from 'react'
import { Clock, Coffee, MapPin, Plus, Search, ShoppingBag, SlidersHorizontal } from 'lucide-react'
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
import { useDebounce } from '../../hooks/useDebounce'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { useCartStore } from '../../store/cartStore'
import { parseApiError } from '../../utils/apiErrors'
import { useOutletRouteContext } from '../../utils/customerPaths'
import { formatCurrency, formatScheduleTime } from '../../utils/formatters'

export function CustomerMenuPage() {
  const { cafeId } = useOutletRouteContext()
  const { cafe } = useOutletContext() || {}
  useDocumentTitle(cafe?.name ? `${cafe.name} Menu` : 'Cafe Menu')

  const { items: cartItems, tableNo, discountCode, setTableNo, addItem } = useCartStore()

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

  const handleAddToCart = (entry) => {
    addItem(cafeId, entry)
    toast.success(`${entry.item_name} added to cart`)
  }

  const visibleCategories = useMemo(
    () => categories.filter((c) => (c.items || []).length > 0),
    [categories],
  )

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-bold">{cafe?.name}</h1>
            {cafe?.address && (
              <p className="flex items-center gap-1.5 text-xs text-[#6d472c] dark:text-[#d6c2b0]">
                <MapPin className="h-3.5 w-3.5 text-[#9c4a11]" aria-hidden="true" />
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
                  className="w-24 rounded-lg border border-[#dbc2a3] dark:border-[#433227] bg-[#fcf9f4] dark:bg-[#1a130e] px-2.5 py-1.5 text-xs font-semibold"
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
                className="rounded-xl border border-[#dbc2a3] dark:border-[#433227] bg-[#f6efe4] dark:bg-[#2d2119] px-3 py-2 text-xs font-bold text-[#7c390d] dark:text-[#fdba74] cursor-pointer min-h-[38px]"
              >
                {tableNo ? `Table ${tableNo} (Change)` : 'Set Table #'}
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <div className="relative flex-1">
            <Search
              className="h-4 w-4 text-[#845a3a] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search coffee, pastries, sandwiches..."
              aria-label="Search menu items"
              className="w-full rounded-xl border border-[#dbc2a3] dark:border-[#433227] bg-[#fcf9f4] dark:bg-[#1a130e] pl-10 pr-4 py-2.5 text-sm min-h-[44px]"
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
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold min-h-[42px] border cursor-pointer ${
                  vegFilter === opt.id
                    ? 'bg-[#9c4a11] border-[#9c4a11] text-white dark:bg-[#b85d19]'
                    : 'bg-white dark:bg-[#1a130e] border-[#dbc2a3] dark:border-[#433227] text-[#553520] dark:text-[#ebdcca]'
                }`}
              >
                {opt.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setAvailableOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold min-h-[42px] border cursor-pointer ${
                availableOnly
                  ? 'bg-[#15803d] border-[#15803d] text-white'
                  : 'bg-white dark:bg-[#1a130e] border-[#dbc2a3] dark:border-[#433227] text-[#553520] dark:text-[#ebdcca]'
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
              className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold min-h-[38px] cursor-pointer ${
                selectedCategoryId === 'all'
                  ? 'bg-[#27160c] text-white dark:bg-[#f6efe4] dark:text-[#27160c]'
                  : 'bg-[#f6efe4] text-[#553520] dark:bg-[#2d2119] dark:text-[#ebdcca]'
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
                className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold min-h-[38px] cursor-pointer ${
                  String(selectedCategoryId) === String(cat.category_id)
                    ? 'bg-[#27160c] text-white dark:bg-[#f6efe4] dark:text-[#27160c]'
                    : 'bg-[#f6efe4] text-[#553520] dark:bg-[#2d2119] dark:text-[#ebdcca]'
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
                <h2 className="text-lg font-bold tracking-tight text-[#27160c] dark:text-[#f6efe4]">
                  {category.name}
                </h2>
                <span className="text-xs font-semibold text-[#845a3a] dark:text-[#bc9e82]">
                  {category.items.length} item{category.items.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {category.items.map((item) => {
                  const unavailable = !item.is_orderable
                  const defaultVar =
                    item.variants?.find((v) => v.is_default) || item.variants?.[0]
                  const displayPrice = defaultVar ? defaultVar.price : item.base_price
                  const hasSchedule = Boolean(item.available_from || item.available_to)

                  return (
                    <article
                      key={item.item_id}
                      className={`rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-4 flex gap-3.5 shadow-xs transition-opacity ${
                        unavailable ? 'opacity-60 grayscale-[30%]' : 'hover:shadow-md'
                      }`}
                    >
                      <div className="h-24 w-24 rounded-xl overflow-hidden bg-[#f6efe4] dark:bg-[#2d2119] shrink-0 flex items-center justify-center border border-[#efe5d8] dark:border-[#362820]">
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={item.name}
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <Coffee
                            className="h-8 w-8 text-[#9c4a11] dark:text-[#fdba74]"
                            aria-hidden="true"
                          />
                        )}
                      </div>

                      <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                title={item.is_veg ? 'Vegetarian' : 'Non-Vegetarian'}
                                className={`inline-flex h-4 w-4 items-center justify-center rounded-sm border shrink-0 ${
                                  item.is_veg ? 'border-[#15803d]' : 'border-[#b91c1c]'
                                }`}
                              >
                                <span
                                  className={`h-2 w-2 rounded-full ${
                                    item.is_veg ? 'bg-[#15803d]' : 'bg-[#b91c1c]'
                                  }`}
                                />
                              </span>
                              <h3 className="font-bold text-sm sm:text-base text-[#27160c] dark:text-[#f6efe4] truncate">
                                {item.name}
                              </h3>
                            </div>
                          </div>

                          {item.description && (
                            <p className="mt-1 text-xs text-[#6d472c] dark:text-[#d6c2b0] line-clamp-2">
                              {item.description}
                            </p>
                          )}

                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            {!item.is_available ? (
                              <Badge tone="danger">Out of Stock</Badge>
                            ) : !item.within_schedule ? (
                              <Badge tone="warning">
                                Outside Hours ({formatScheduleTime(item.available_from)}–
                                {formatScheduleTime(item.available_to)})
                              </Badge>
                            ) : (
                              <Badge tone="success">Available</Badge>
                            )}

                            {hasSchedule && item.within_schedule && (
                              <Badge tone="info">
                                {formatScheduleTime(item.available_from) || '00:00'}–
                                {formatScheduleTime(item.available_to) || '23:59'}
                              </Badge>
                            )}

                            {item.prep_time_min != null && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#845a3a] dark:text-[#bc9e82]">
                                <Clock className="h-3 w-3" aria-hidden="true" />
                                {item.prep_time_min}m
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <div>
                            <p className="text-sm sm:text-base font-bold text-[#27160c] dark:text-[#f6efe4]">
                              {formatCurrency(displayPrice, currency)}
                            </p>
                            {item.variants?.length > 1 && (
                              <p className="text-[11px] text-[#845a3a] dark:text-[#bc9e82]">
                                {item.variants.length} sizes
                              </p>
                            )}
                          </div>

                          <Button
                            size="sm"
                            disabled={unavailable}
                            onClick={() => setActiveItem(item)}
                            leftIcon={<Plus className="h-4 w-4" />}
                          >
                            {unavailable ? 'Unavailable' : 'Add'}
                          </Button>
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {totalCartCount > 0 && (
        <div className="fixed bottom-4 inset-x-4 z-40 mx-auto max-w-4xl">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="w-full flex items-center justify-between gap-4 rounded-2xl bg-[#9c4a11] hover:bg-[#7c390d] dark:bg-[#b85d19] dark:hover:bg-[#9c4a11] text-white px-5 py-3.5 shadow-xl cursor-pointer min-h-[58px]"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
                <ShoppingBag className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="text-left">
                <p className="text-xs font-medium text-white/85">
                  {totalCartCount} item{totalCartCount === 1 ? '' : 's'} in cart
                </p>
                <p className="text-base font-bold">
                  {bottomQuote
                    ? formatCurrency(bottomQuote.total, bottomQuote.currency || currency)
                    : 'View Server Quote'}
                </p>
              </div>
            </div>
            <span className="rounded-xl bg-white/20 px-4 py-2 text-sm font-bold">
              View Cart
            </span>
          </button>
        </div>
      )}

      <ItemCustomizationSheet
        open={Boolean(activeItem)}
        onClose={() => setActiveItem(null)}
        cafeId={cafeId}
        item={activeItem}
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
