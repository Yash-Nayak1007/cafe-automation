export function itemHasAddons(item) {
  return (item?.addon_groups?.length || 0) > 0
}

export function itemHasCustomizations(item) {
  const variantCount = item?.variants?.length || 0
  const addonGroupCount = item?.addon_groups?.length || 0
  return variantCount > 1 || addonGroupCount > 0
}

export function resolveSelectedVariant(item, selectedVariantId = null) {
  const variants = item?.variants || []
  if (variants.length === 0) return null
  if (selectedVariantId != null) {
    const matched = variants.find((v) => Number(v.variant_id) === Number(selectedVariantId))
    if (matched) return matched
  }
  return variants.find((v) => v.is_default) || variants[0]
}

export function buildQuickCartEntry(item, selectedVariantId = null) {
  const selectedVar = resolveSelectedVariant(item, selectedVariantId)
  const unitPrice = selectedVar ? Number(selectedVar.price) : Number(item?.base_price ?? 0)

  return {
    item_id: item.item_id,
    item_name: item.name,
    image_url: item.image_url || null,
    unit_price: unitPrice,
    variant_id: selectedVar ? selectedVar.variant_id : null,
    variant_label: selectedVar ? selectedVar.label : null,
    addon_ids: [],
    addon_names: [],
    quantity: 1,
    notes: null,
    is_veg: Boolean(item.is_veg),
  }
}

export function estimateCatalogSubtotal(cartItems, itemLookup) {
  if (!Array.isArray(cartItems) || cartItems.length === 0) return 0

  let subtotal = 0
  for (const entry of cartItems) {
    const key =
      entry.cafe_id != null
        ? `${entry.cafe_id}::${entry.item_id}`
        : String(entry.item_id)
    const menuItem = itemLookup.get(key)
    if (!menuItem) continue

    const matchedVar = resolveSelectedVariant(menuItem, entry.variant_id)
    const baseUnit = matchedVar ? Number(matchedVar.price) : Number(menuItem.base_price ?? 0)

    const addonIdSet = new Set((entry.addon_ids || []).map(Number))
    const addonTotal = (menuItem.addon_groups || [])
      .flatMap((g) => g.addons || [])
      .reduce(
        (sum, addon) => (addonIdSet.has(Number(addon.addon_id)) ? sum + Number(addon.price || 0) : sum),
        0,
      )

    subtotal += (baseUnit + addonTotal) * Number(entry.quantity || 0)
  }
  return subtotal
}
