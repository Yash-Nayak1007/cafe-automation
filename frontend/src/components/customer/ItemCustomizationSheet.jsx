import { useEffect, useMemo, useState } from 'react'
import { Clock, Minus, Plus } from 'lucide-react'
import { customerApi } from '../../api'
import { Badge, Button, Modal, Textarea } from '../index'
import { formatCurrency, formatScheduleTime } from '../../utils/formatters'

function ItemCustomizationContent({
  onClose,
  cafeId,
  initialItem,
  currency,
  onAddToCart,
}) {
  const [item, setItem] = useState(initialItem)
  const [selectedVariantId, setSelectedVariantId] = useState(() => {
    const variants = initialItem.variants || []
    const defaultVariant = variants.find((v) => v.is_default) || variants[0] || null
    return defaultVariant ? defaultVariant.variant_id : null
  })
  const [selectedAddonIds, setSelectedAddonIds] = useState([])
  const [quantity, setQuantity] = useState(1)
  const [notes, setNotes] = useState('')
  const [validationError, setValidationError] = useState('')

  useEffect(() => {
    let active = true
    if (cafeId && initialItem?.item_id) {
      customerApi
        .getMenuItem(cafeId, initialItem.item_id)
        .then((res) => {
          if (!active || !res?.item) return
          setItem(res.item)
          const freshVariants = res.item.variants || []
          const freshDefault =
            freshVariants.find((v) => v.is_default) || freshVariants[0] || null
          setSelectedVariantId((prev) =>
            freshVariants.some((v) => v.variant_id === prev)
              ? prev
              : freshDefault?.variant_id ?? null,
          )
        })
        .catch(() => {
          // Keep initial item data if background refresh fails
        })
    }
    return () => {
      active = false
    }
  }, [cafeId, initialItem?.item_id])

  const variants = useMemo(() => item?.variants || [], [item?.variants])
  const addonGroups = useMemo(() => item?.addon_groups || [], [item?.addon_groups])

  const selectedVariant = useMemo(
    () => variants.find((v) => v.variant_id === selectedVariantId) || null,
    [variants, selectedVariantId],
  )

  const selectedAddons = useMemo(() => {
    const allAddons = addonGroups.flatMap((g) => g.addons || [])
    return allAddons.filter((a) => selectedAddonIds.includes(a.addon_id))
  }, [addonGroups, selectedAddonIds])

  const unitPrice = selectedVariant
    ? Number(selectedVariant.price)
    : Number(item?.base_price ?? 0)
  const addonsUnitTotal = selectedAddons.reduce((acc, a) => acc + Number(a.price || 0), 0)
  const previewPrice = (unitPrice + addonsUnitTotal) * quantity

  const toggleAddon = (group, addon) => {
    if (!addon.is_available) return
    setValidationError('')

    const groupAddonIds = new Set((group.addons || []).map((a) => a.addon_id))
    const currentInGroup = selectedAddonIds.filter((id) => groupAddonIds.has(id))
    const alreadySelected = selectedAddonIds.includes(addon.addon_id)

    if (alreadySelected) {
      setSelectedAddonIds((prev) => prev.filter((id) => id !== addon.addon_id))
      return
    }

    if (group.max_select === 1) {
      setSelectedAddonIds((prev) => [
        ...prev.filter((id) => !groupAddonIds.has(id)),
        addon.addon_id,
      ])
      return
    }

    if (currentInGroup.length >= group.max_select) {
      setValidationError(
        `You can select at most ${group.max_select} option(s) in "${group.name}".`,
      )
      return
    }

    setSelectedAddonIds((prev) => [...prev, addon.addon_id])
  }

  const groupValidationErrors = useMemo(() => {
    const issues = []
    for (const group of addonGroups) {
      const groupIds = new Set((group.addons || []).map((a) => a.addon_id))
      const count = selectedAddonIds.filter((id) => groupIds.has(id)).length
      if (count < group.min_select) {
        issues.push(`"${group.name}" requires at least ${group.min_select} selection(s).`)
      }
      if (count > group.max_select) {
        issues.push(`"${group.name}" allows at most ${group.max_select} selection(s).`)
      }
    }
    return issues
  }, [addonGroups, selectedAddonIds])

  const handleConfirm = () => {
    if (groupValidationErrors.length > 0) {
      setValidationError(groupValidationErrors[0])
      return
    }
    onAddToCart({
      item_id: item.item_id,
      item_name: item.name,
      variant_id: selectedVariant ? selectedVariant.variant_id : null,
      variant_label: selectedVariant ? selectedVariant.label : null,
      addon_ids: selectedAddonIds,
      addon_names: selectedAddons.map((a) => a.name),
      quantity,
      notes: notes.trim() || null,
      is_veg: item.is_veg,
    })
    onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={item.name}
      description={item.description || undefined}
      size="md"
      footer={
        <div className="w-full flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex items-center justify-between sm:justify-start gap-3">
            <div className="inline-flex items-center rounded-xl border border-[#dbc2a3] dark:border-[#433227] bg-white dark:bg-[#221913]">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
                className="p-2.5 text-[#553520] dark:text-[#ebdcca] hover:bg-[#f6efe4] dark:hover:bg-[#2d2119] rounded-l-xl cursor-pointer min-h-[42px] min-w-[42px] flex items-center justify-center"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="px-3 text-sm font-bold min-w-[2.5rem] text-center">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(100, q + 1))}
                aria-label="Increase quantity"
                className="p-2.5 text-[#553520] dark:text-[#ebdcca] hover:bg-[#f6efe4] dark:hover:bg-[#2d2119] rounded-r-xl cursor-pointer min-h-[42px] min-w-[42px] flex items-center justify-center"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
            <div className="text-right sm:text-left">
              <p className="text-[11px] uppercase tracking-wide text-[#845a3a] dark:text-[#bc9e82]">
                Item Preview
              </p>
              <p className="text-base font-bold text-[#27160c] dark:text-[#f6efe4]">
                {formatCurrency(previewPrice, currency)}
              </p>
            </div>
          </div>

          <Button
            onClick={handleConfirm}
            disabled={!item.is_orderable || groupValidationErrors.length > 0}
            size="lg"
            className="sm:min-w-[180px]"
          >
            {item.is_orderable ? 'Add to Cart' : 'Currently Unavailable'}
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={item.is_veg ? 'success' : 'danger'} dot>
            {item.is_veg ? 'Veg' : 'Non-Veg'}
          </Badge>
          {item.prep_time_min != null && (
            <Badge tone="neutral">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {item.prep_time_min} min prep
            </Badge>
          )}
          {(item.available_from || item.available_to) && (
            <Badge tone={item.within_schedule ? 'info' : 'warning'}>
              {formatScheduleTime(item.available_from) || '00:00'} –{' '}
              {formatScheduleTime(item.available_to) || '23:59'}
            </Badge>
          )}
        </div>

        {variants.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#27160c] dark:text-[#f6efe4]">
                Choose Size / Variant
              </h3>
              <span className="text-xs font-medium text-[#845a3a] dark:text-[#bc9e82]">
                Required
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {variants.map((variant) => {
                const selected = selectedVariant?.variant_id === variant.variant_id
                return (
                  <button
                    key={variant.variant_id}
                    type="button"
                    onClick={() => setSelectedVariantId(variant.variant_id)}
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-3 text-left min-h-[48px] cursor-pointer ${
                      selected
                        ? 'border-[#9c4a11] bg-[#fff7ed] dark:border-[#b85d19] dark:bg-[#332012]'
                        : 'border-[#e5d5c1] dark:border-[#433227] hover:bg-[#fcf9f4] dark:hover:bg-[#2a1f18]'
                    }`}
                  >
                    <span className="text-sm font-semibold">{variant.label}</span>
                    <span className="text-sm font-bold text-[#9c4a11] dark:text-[#fdba74]">
                      {formatCurrency(variant.price, currency)}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {addonGroups.map((group) => {
          const groupIds = new Set((group.addons || []).map((a) => a.addon_id))
          const currentCount = selectedAddonIds.filter((id) => groupIds.has(id)).length
          const isRequired = group.min_select > 0
          const needsMore = currentCount < group.min_select

          return (
            <div key={group.group_id} className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#27160c] dark:text-[#f6efe4]">
                    {group.name}
                  </h3>
                  <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">
                    {group.min_select === group.max_select
                      ? `Select ${group.min_select}`
                      : `Select ${group.min_select} to ${group.max_select}`}
                  </p>
                </div>
                <Badge tone={needsMore ? 'warning' : isRequired ? 'success' : 'neutral'}>
                  {currentCount}/{group.max_select} selected
                </Badge>
              </div>

              <div className="space-y-2">
                {(group.addons || []).map((addon) => {
                  const isChecked = selectedAddonIds.includes(addon.addon_id)
                  const disabled = !addon.is_available
                  return (
                    <button
                      key={addon.addon_id}
                      type="button"
                      disabled={disabled}
                      onClick={() => toggleAddon(group, addon)}
                      className={`w-full flex items-center justify-between rounded-xl border px-3.5 py-3 text-left min-h-[48px] ${
                        disabled
                          ? 'opacity-50 cursor-not-allowed border-[#e5d5c1] dark:border-[#362820] bg-[#f6efe4]/50 dark:bg-[#1a130e]'
                          : isChecked
                            ? 'cursor-pointer border-[#9c4a11] bg-[#fff7ed] dark:border-[#b85d19] dark:bg-[#332012]'
                            : 'cursor-pointer border-[#e5d5c1] dark:border-[#433227] hover:bg-[#fcf9f4] dark:hover:bg-[#2a1f18]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded-${
                            group.max_select === 1 ? 'full' : 'md'
                          } border text-xs font-bold shrink-0 ${
                            isChecked
                              ? 'border-[#9c4a11] bg-[#9c4a11] text-white'
                              : 'border-[#bc9e82] dark:border-[#6d472c]'
                          }`}
                        >
                          {isChecked ? '✓' : ''}
                        </span>
                        <span className="text-sm font-medium truncate">{addon.name}</span>
                        {!addon.is_available && <Badge tone="danger">Out of stock</Badge>}
                      </div>
                      <span className="text-sm font-semibold text-[#553520] dark:text-[#ebdcca] shrink-0">
                        +{formatCurrency(addon.price, currency)}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}

        <Textarea
          label="Special Instructions (optional)"
          placeholder="Less sugar, extra hot, no ice..."
          value={notes}
          maxLength={500}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
        />

        {(validationError || groupValidationErrors.length > 0) && (
          <p
            role="alert"
            className="rounded-xl border border-[#fca5a5] bg-[#fef2f2] dark:border-[#7f1d1d] dark:bg-[#3c1518] px-3.5 py-2.5 text-xs font-semibold text-[#991b1b] dark:text-[#fca5a5]"
          >
            {validationError || groupValidationErrors[0]}
          </p>
        )}
      </div>
    </Modal>
  )
}

export function ItemCustomizationSheet({
  open,
  onClose,
  cafeId,
  item,
  currency = 'INR',
  onAddToCart,
}) {
  if (!open || !item) return null
  return (
    <ItemCustomizationContent
      key={item.item_id}
      onClose={onClose}
      cafeId={cafeId}
      initialItem={item}
      currency={currency}
      onAddToCart={onAddToCart}
    />
  )
}
