import { create } from 'zustand'
import { loadQrSessionContext, saveQrSessionContext } from '../utils/qrSession'

const FC_CART_STORAGE_KEY = 'fc_customer_cart'
const FC_RECENT_ORDERS_KEY = 'fc_recent_orders'

function buildLineKey({ cafe_id, item_id, variant_id, addon_ids, notes }) {
  const sortedAddons = [...(addon_ids || [])].sort((a, b) => a - b).join(',')
  const cleanNotes = (notes || '').trim()
  return `${cafe_id}::${item_id}::${variant_id ?? 'base'}::${sortedAddons}::${cleanNotes}`
}

function loadCart() {
  try {
    const raw = localStorage.getItem(FC_CART_STORAGE_KEY)
    if (!raw) {
      return { foodCourtId: null, tableNo: '', discountCodes: {}, stallNotes: {}, items: [] }
    }
    const parsed = JSON.parse(raw)
    return {
      foodCourtId: parsed?.foodCourtId ?? null,
      tableNo: parsed?.tableNo ?? '',
      discountCodes: parsed?.discountCodes || {},
      stallNotes: parsed?.stallNotes || {},
      items: Array.isArray(parsed?.items) ? parsed.items : [],
    }
  } catch {
    return { foodCourtId: null, tableNo: '', discountCodes: {}, stallNotes: {}, items: [] }
  }
}

function persistCart(state) {
  try {
    localStorage.setItem(
      FC_CART_STORAGE_KEY,
      JSON.stringify({
        foodCourtId: state.foodCourtId,
        tableNo: state.tableNo,
        discountCodes: state.discountCodes,
        stallNotes: state.stallNotes,
        items: state.items,
      }),
    )
  } catch {
    // Ignore storage error
  }
}

export function loadRecentFcOrderIds(foodCourtId) {
  try {
    const raw = localStorage.getItem(FC_RECENT_ORDERS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    const ids = parsed?.[String(foodCourtId)]
    return Array.isArray(ids) ? ids : []
  } catch {
    return []
  }
}

export function saveRecentFcOrderId(foodCourtId, fcOrderId) {
  try {
    const raw = localStorage.getItem(FC_RECENT_ORDERS_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    const key = String(foodCourtId)
    const prev = Array.isArray(parsed[key]) ? parsed[key] : []
    const updated = [fcOrderId, ...prev.filter((id) => id !== fcOrderId)].slice(0, 10)
    parsed[key] = updated
    localStorage.setItem(FC_RECENT_ORDERS_KEY, JSON.stringify(parsed))
  } catch {
    // Ignore storage error
  }
}

export function buildFcQuotePayload(items, discountCodes = {}, stallNotes = {}) {
  const grouped = new Map()
  for (const item of items) {
    const cid = Number(item.cafe_id)
    if (!grouped.has(cid)) grouped.set(cid, [])
    const stallNote = (stallNotes?.[String(cid)] || '').trim()
    const combinedNote = [item.notes, stallNote ? `[Stall note: ${stallNote}]` : '']
      .filter(Boolean)
      .join(' ')
    grouped.get(cid).push({
      item_id: item.item_id,
      variant_id: item.variant_id,
      addon_ids: item.addon_ids || [],
      quantity: item.quantity,
      notes: combinedNote || null,
    })
  }
  return Array.from(grouped.entries()).map(([cafe_id, stallItems]) => ({
    cafe_id,
    discount_code: discountCodes?.[String(cafe_id)] || null,
    items: stallItems,
  }))
}

const initial = loadCart()

export const useFoodCourtCartStore = create((set, get) => ({
  foodCourtId: initial.foodCourtId,
  tableNo: initial.tableNo,
  discountCodes: initial.discountCodes,
  stallNotes: initial.stallNotes,
  items: initial.items,

  initFoodCourtContext: (foodCourtId, tableFromUrl) => {
    const numFcId = Number(foodCourtId)
    const current = get()
    const isSwitching = current.foodCourtId !== null && current.foodCourtId !== numFcId
    const sessionCtx = loadQrSessionContext()
    const sessionTable =
      sessionCtx && sessionCtx.type === 'foodcourt' && Number(sessionCtx.id) === numFcId
        ? sessionCtx.tableNo
        : ''

    const resolvedTable =
      tableFromUrl !== null && tableFromUrl !== undefined && tableFromUrl !== ''
        ? String(tableFromUrl)
        : isSwitching
          ? sessionTable || ''
          : current.tableNo || sessionTable || ''

    saveQrSessionContext({ type: 'foodcourt', id: numFcId, tableNo: resolvedTable })

    const nextState = {
      foodCourtId: numFcId,
      tableNo: resolvedTable,
      discountCodes: isSwitching ? {} : current.discountCodes,
      stallNotes: isSwitching ? {} : current.stallNotes,
      items: isSwitching ? [] : current.items,
    }
    persistCart(nextState)
    set(nextState)
  },

  setTableNo: (tableNo) => {
    const current = get()
    if (current.foodCourtId) {
      saveQrSessionContext({ type: 'foodcourt', id: current.foodCourtId, tableNo })
    }
    const nextState = { ...current, tableNo }
    persistCart(nextState)
    set({ tableNo })
  },

  setStallDiscountCode: (cafeId, code) => {
    const current = get()
    const clean = (code || '').trim().toUpperCase()
    const nextCodes = { ...current.discountCodes }
    if (clean) {
      nextCodes[String(cafeId)] = clean
    } else {
      delete nextCodes[String(cafeId)]
    }
    const nextState = { ...current, discountCodes: nextCodes }
    persistCart(nextState)
    set({ discountCodes: nextCodes })
  },

  setStallNote: (cafeId, note) => {
    const current = get()
    const nextNotes = { ...current.stallNotes, [String(cafeId)]: note }
    const nextState = { ...current, stallNotes: nextNotes }
    persistCart(nextState)
    set({ stallNotes: nextNotes })
  },

  addItem: (foodCourtId, cafe, entry) => {
    const numFcId = Number(foodCourtId)
    const numCafeId = Number(cafe.cafe_id)
    const current = get()
    const sameFc = current.foodCourtId === numFcId
    const baseItems = sameFc ? current.items : []
    const lineKey = buildLineKey({ ...entry, cafe_id: numCafeId })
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
          cafe_id: numCafeId,
          cafe_name: cafe.name || `Stall #${numCafeId}`,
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
      foodCourtId: numFcId,
      tableNo: sameFc ? current.tableNo : '',
      discountCodes: sameFc ? current.discountCodes : {},
      stallNotes: sameFc ? current.stallNotes : {},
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
      foodCourtId: current.foodCourtId,
      tableNo: current.tableNo,
      discountCodes: {},
      stallNotes: {},
      items: [],
    }
    persistCart(nextState)
    set({ discountCodes: {}, stallNotes: {}, items: [] })
  },
}))

