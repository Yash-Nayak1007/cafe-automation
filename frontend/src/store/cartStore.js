import { create } from 'zustand'
import { loadQrSessionContext, saveQrSessionContext } from '../utils/qrSession'

const CART_STORAGE_KEY = 'cafe_customer_cart'
const RECENT_ORDERS_KEY = 'cafe_recent_orders'

function buildLineKey({ item_id, variant_id, addon_ids, notes }) {
  const sortedAddons = [...(addon_ids || [])].sort((a, b) => a - b).join(',')
  const cleanNotes = (notes || '').trim()
  return `${item_id}::${variant_id ?? 'base'}::${sortedAddons}::${cleanNotes}`
}

function loadCart() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY)
    if (!raw) return { cafeId: null, tableNo: '', discountCode: '', items: [] }
    const parsed = JSON.parse(raw)
    return {
      cafeId: parsed?.cafeId ?? null,
      tableNo: parsed?.tableNo ?? '',
      discountCode: parsed?.discountCode ?? '',
      items: Array.isArray(parsed?.items) ? parsed.items : [],
    }
  } catch {
    return { cafeId: null, tableNo: '', discountCode: '', items: [] }
  }
}

function persistCart(state) {
  try {
    localStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify({
        cafeId: state.cafeId,
        tableNo: state.tableNo,
        discountCode: state.discountCode,
        items: state.items,
      }),
    )
  } catch {
    // Ignore storage error
  }
}

export function loadRecentOrderIds(cafeId) {
  try {
    const raw = localStorage.getItem(RECENT_ORDERS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    const ids = parsed?.[String(cafeId)]
    return Array.isArray(ids) ? ids : []
  } catch {
    return []
  }
}

export function saveRecentOrderId(cafeId, orderId) {
  try {
    const raw = localStorage.getItem(RECENT_ORDERS_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    const key = String(cafeId)
    const prev = Array.isArray(parsed[key]) ? parsed[key] : []
    const updated = [orderId, ...prev.filter((id) => id !== orderId)].slice(0, 10)
    parsed[key] = updated
    localStorage.setItem(RECENT_ORDERS_KEY, JSON.stringify(parsed))
  } catch {
    // Ignore storage error
  }
}

const initial = loadCart()

export const useCartStore = create((set, get) => ({
  cafeId: initial.cafeId,
  tableNo: initial.tableNo,
  discountCode: initial.discountCode,
  items: initial.items,

  initCafeContext: (cafeId, tableFromUrl) => {
    const numCafeId = Number(cafeId)
    const current = get()
    const isSwitchingCafe = current.cafeId !== null && current.cafeId !== numCafeId
    const sessionCtx = loadQrSessionContext()
    const sessionTable =
      sessionCtx && sessionCtx.type === 'cafe' && Number(sessionCtx.id) === numCafeId
        ? sessionCtx.tableNo
        : ''

    const resolvedTable =
      tableFromUrl !== null && tableFromUrl !== undefined && tableFromUrl !== ''
        ? String(tableFromUrl)
        : isSwitchingCafe
          ? sessionTable || ''
          : current.tableNo || sessionTable || ''

    saveQrSessionContext({ type: 'cafe', id: numCafeId, tableNo: resolvedTable })

    const nextState = {
      cafeId: numCafeId,
      tableNo: resolvedTable,
      discountCode: isSwitchingCafe ? '' : current.discountCode,
      items: isSwitchingCafe ? [] : current.items,
    }
    persistCart(nextState)
    set(nextState)
  },

  setTableNo: (tableNo) => {
    const current = get()
    if (current.cafeId) {
      saveQrSessionContext({ type: 'cafe', id: current.cafeId, tableNo })
    }
    const nextState = { ...current, tableNo }
    persistCart(nextState)
    set({ tableNo })
  },

  setDiscountCode: (discountCode) => {
    const clean = (discountCode || '').trim().toUpperCase()
    const nextState = { ...get(), discountCode: clean }
    persistCart(nextState)
    set({ discountCode: clean })
  },

  addItem: (cafeId, entry) => {
    const numCafeId = Number(cafeId)
    const current = get()
    const baseItems = current.cafeId === numCafeId ? current.items : []
    const lineKey = buildLineKey(entry)
    const existingIndex = baseItems.findIndex((item) => item.lineKey === lineKey)

    let nextItems
    if (existingIndex >= 0) {
      nextItems = baseItems.map((item, idx) =>
        idx === existingIndex
          ? {
              ...item,
              quantity: Math.min(100, item.quantity + (entry.quantity || 1)),
            }
          : item,
      )
    } else {
      nextItems = [
        ...baseItems,
        {
          lineKey,
          item_id: entry.item_id,
          item_name: entry.item_name,
          variant_id: entry.variant_id ?? null,
          variant_label: entry.variant_label ?? null,
          addon_ids: entry.addon_ids || [],
          addon_names: entry.addon_names || [],
          quantity: Math.max(1, Math.min(100, entry.quantity || 1)),
          notes: (entry.notes || '').trim() || null,
          is_veg: Boolean(entry.is_veg),
        },
      ]
    }

    const nextState = {
      cafeId: numCafeId,
      tableNo: current.cafeId === numCafeId ? current.tableNo : '',
      discountCode: current.cafeId === numCafeId ? current.discountCode : '',
      items: nextItems,
    }
    persistCart(nextState)
    set(nextState)
  },

  updateQuantity: (lineKey, quantity) => {
    const current = get()
    const clamped = Math.min(100, quantity)
    const nextItems =
      clamped <= 0
        ? current.items.filter((item) => item.lineKey !== lineKey)
        : current.items.map((item) =>
            item.lineKey === lineKey ? { ...item, quantity: clamped } : item,
          )
    const nextState = { ...current, items: nextItems }
    persistCart(nextState)
    set({ items: nextItems })
  },

  removeItem: (lineKey) => {
    const current = get()
    const nextItems = current.items.filter((item) => item.lineKey !== lineKey)
    const nextState = { ...current, items: nextItems }
    persistCart(nextState)
    set({ items: nextItems })
  },

  clearCart: () => {
    const current = get()
    const nextState = {
      cafeId: current.cafeId,
      tableNo: current.tableNo,
      discountCode: '',
      items: [],
    }
    persistCart(nextState)
    set({ discountCode: '', items: [] })
  },
}))
