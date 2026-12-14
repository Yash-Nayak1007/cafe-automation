import { useCallback, useEffect, useMemo, useState } from 'react'
import { Clock, Coffee, Plus, Search, ShoppingBag, SlidersHorizontal, Store } from 'lucide-react'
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
import { FoodCourtCartDrawer } from '../../components/foodcourt/FoodCourtCartDrawer'
import { useDebounce } from '../../hooks/useDebounce'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { buildFcQuotePayload, useFoodCourtCartStore } from '../../store/foodCourtCartStore'
import { parseApiError } from '../../utils/apiErrors'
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
  } = useFoodCourtCartStore()

  const [stalls, setStalls] = useState([])
  const [selectedStallId, setSelectedStallId] = useState('all')
  const [vegFilter, setVegFilter] = useState('all')
  const [availableOnly, setAvailableOnly] = useState(false)
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search, 250)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [activeEntry, setActiveEntry] = useState(null) // { cafe, item }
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

  const handleAddToCart = (entry) => {
    if (!activeEntry?.cafe) return
    addItem(foodCourtId, activeEntry.cafe, entry)
    toast.success(`${entry.item_name} (${activeEntry.cafe.name}) added to cart`)
  }

  return (
    <div className="space-y-5">
      {/* Header & Filters */}
      <section className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold">{foodCourt?.name}</h1>
            <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">
              {stallSelectorList.length} participating stall(s) • Mix & match into one shared cart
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

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search
              className="h-4 w-4 text-[#845a3a] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search dishes across all stalls..."
              aria-label="Search food court dishes"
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
      </section>

      {/* Sticky Stall Selector */}
      {stallSelectorList.length > 0 && (
        <div className="sticky top-[65px] z-20 -mx-4 px-4 py-2.5 bg-[#fcf9f4]/95 dark:bg-[#16100c]/95 backdrop-blur-md border-b border-[#e5d5c1] dark:border-[#433227]">
          <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={selectedStallId === 'all'}
              onClick={() => setSelectedStallId('all')}
              className={`shrink-0 rounded-2xl border px-4 py-2.5 text-left min-w-[120px] cursor-pointer ${
                selectedStallId === 'all'
                  ? 'border-[#9c4a11] bg-[#9c4a11] text-white dark:bg-[#b85d19]'
                  : 'border-[#dbc2a3] dark:border-[#433227] bg-white dark:bg-[#221913] text-[#27160c] dark:text-[#f6efe4]'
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
                  className={`shrink-0 flex items-center gap-2.5 rounded-2xl border px-3.5 py-2 text-left min-w-[180px] max-w-[240px] cursor-pointer ${
                    active
                      ? 'border-[#9c4a11] bg-[#fff7ed] dark:border-[#b85d19] dark:bg-[#332012]'
                      : 'border-[#dbc2a3] dark:border-[#433227] bg-white dark:bg-[#221913]'
                  }`}
                >
                  {stall.logo_url ? (
                    <img
                      src={stall.logo_url}
                      alt={stall.name}
                      className="h-9 w-9 rounded-xl object-cover shrink-0 border border-[#efe5d8]"
                    />
                  ) : (
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f6efe4] dark:bg-[#2d2119] text-[#9c4a11] shrink-0">
                      <Store className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold truncate">{stall.name}</p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      {stall.cuisine && (
                        <span className="text-[10px] text-[#6d472c] dark:text-[#d6c2b0] truncate">
                          {stall.cuisine}
                        </span>
                      )}
                      <span
                        className={`text-[10px] font-bold ${
                          stall.is_open === false ? 'text-[#b91c1c]' : 'text-[#15803d]'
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
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#e5d5c1] dark:border-[#433227]">
                  <div className="flex items-center gap-2.5">
                    {stall.logo_url ? (
                      <img
                        src={stall.logo_url}
                        alt={stall.name}
                        className="h-9 w-9 rounded-xl object-cover border border-[#e5d5c1]"
                      />
                    ) : (
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f6efe4] dark:bg-[#2d2119] text-[#9c4a11]">
                        <Store className="h-4 w-4" />
                      </div>
                    )}
                    <div>
                      <h2 className="text-lg font-bold leading-tight">{stall.name}</h2>
                      {stall.cuisine && (
                        <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">{stall.cuisine}</p>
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
                      <h3 className="text-sm font-bold uppercase tracking-wider text-[#6d472c] dark:text-[#d6c2b0]">
                        {category.name}
                      </h3>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {category.items.map((item) => {
                          const unavailable = stallClosed || !item.is_orderable
                          const defaultVar =
                            item.variants?.find((v) => v.is_default) || item.variants?.[0]
                          const displayPrice = defaultVar ? defaultVar.price : item.base_price

                          return (
                            <article
                              key={item.item_id}
                              className={`rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-4 flex gap-3.5 shadow-xs ${
                                unavailable ? 'opacity-60' : 'hover:shadow-md'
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
                                  <Coffee className="h-8 w-8 text-[#9c4a11] dark:text-[#fdba74]" />
                                )}
                              </div>

                              <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                                <div>
                                  <div className="flex items-center gap-1.5">
                                    <span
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
                                    <h4 className="font-bold text-sm sm:text-base truncate">
                                      {item.name}
                                    </h4>
                                  </div>

                                  {item.description && (
                                    <p className="mt-1 text-xs text-[#6d472c] dark:text-[#d6c2b0] line-clamp-2">
                                      {item.description}
                                    </p>
                                  )}

                                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                    {stallClosed ? (
                                      <Badge tone="danger">Stall Closed</Badge>
                                    ) : !item.is_available ? (
                                      <Badge tone="danger">Out of Stock</Badge>
                                    ) : !item.within_schedule ? (
                                      <Badge tone="warning">
                                        Outside Hours ({formatScheduleTime(item.available_from)}–
                                        {formatScheduleTime(item.available_to)})
                                      </Badge>
                                    ) : (
                                      <Badge tone="success">Available</Badge>
                                    )}
                                    {item.prep_time_min != null && (
                                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#845a3a] dark:text-[#bc9e82]">
                                        <Clock className="h-3 w-3" />
                                        {item.prep_time_min}m
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center justify-between gap-2 pt-1">
                                  <div>
                                    <p className="text-sm sm:text-base font-bold">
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
                                    onClick={() => setActiveEntry({ cafe: stall, item })}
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
            className="w-full flex items-center justify-between gap-4 rounded-2xl bg-[#9c4a11] hover:bg-[#7c390d] dark:bg-[#b85d19] dark:hover:bg-[#9c4a11] text-white px-5 py-3.5 shadow-xl cursor-pointer min-h-[58px]"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
                <ShoppingBag className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="text-left">
                <p className="text-xs font-medium text-white/85">
                  {totalCartCount} item{totalCartCount === 1 ? '' : 's'} • {cartStallCount} stall
                  {cartStallCount === 1 ? '' : 's'}
                </p>
                <p className="text-base font-bold">
                  {bottomQuote
                    ? formatCurrency(bottomQuote.total, bottomQuote.currency || 'INR')
                    : 'View Shared Cart'}
                </p>
              </div>
            </div>
            <span className="rounded-xl bg-white/20 px-4 py-2 text-sm font-bold">View Cart</span>
          </button>
        </div>
      )}

      <ItemCustomizationSheet
        open={Boolean(activeEntry)}
        onClose={() => setActiveEntry(null)}
        cafeId={activeEntry?.cafe?.cafe_id}
        item={activeEntry?.item}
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

