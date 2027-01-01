import { Minus, Plus } from 'lucide-react'
import { buildQuickCartEntry, itemHasAddons } from '../../utils/customerQuickAdd'

/**
 * Bottom-right image overlay "+" button that expands into a pill stepper
 * ("− qty +") synced with the live cart.
 */
export function MenuItemQuickAdd({
  item,
  selectedVariantId = null,
  matchingLines = [],
  disabled = false,
  onQuickAdd,
  onOpenCustomizations,
  onChangeLineQuantity,
  onOpenCart,
}) {
  const totalQty = matchingLines.reduce((sum, line) => sum + Number(line.quantity || 0), 0)
  const isExpanded = totalQty > 0
  const needsAddonPopup = itemHasAddons(item)

  const handleIncrease = () => {
    if (disabled) return
    if (needsAddonPopup) {
      onOpenCustomizations?.(item, selectedVariantId)
      return
    }
    const entry = buildQuickCartEntry(item, selectedVariantId)
    const exactMatch = matchingLines.find(
      (line) =>
        (line.variant_id ?? null) === (entry.variant_id ?? null) &&
        (line.addon_ids || []).length === 0 &&
        !(line.notes || '').trim(),
    )
    if (exactMatch) {
      onChangeLineQuantity?.(exactMatch.lineKey, exactMatch.quantity + 1)
      return
    }
    onQuickAdd?.(entry)
  }

  const handleDecrease = () => {
    if (matchingLines.length > 1) {
      onOpenCart?.(item)
      return
    }
    if (matchingLines.length === 1) {
      onChangeLineQuantity?.(matchingLines[0].lineKey, matchingLines[0].quantity - 1)
    }
  }

  if (disabled && !isExpanded) {
    return (
      <div className="absolute bottom-2 right-2 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full bg-slate-600/80 text-white opacity-70 ring-2 ring-white/90 dark:ring-[var(--surface-card)]">
        <button
          type="button"
          disabled
          aria-label={`${item.name} unavailable`}
          className="flex h-10 w-10 min-h-[40px] min-w-[40px] items-center justify-center rounded-full cursor-not-allowed text-white"
        >
          <Plus className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" />
        </button>
      </div>
    )
  }

  return (
    <div
      className={`absolute bottom-2 right-2 z-10 inline-flex h-10 items-center overflow-hidden rounded-full bg-[#2A9D9F] text-white shadow-[0_4px_12px_rgba(42,157,159,0.38)] ring-2 ring-white/95 dark:ring-[var(--surface-card)] transition-[width,background-color,box-shadow] duration-200 ease-out ${
        isExpanded ? 'w-[116px] justify-between bb-pill-expand' : 'w-10 justify-center'
      }`}
    >
      {!isExpanded ? (
        <button
          type="button"
          onClick={handleIncrease}
          aria-label={`Add ${item.name}`}
          className="flex h-10 w-10 min-h-[40px] min-w-[40px] items-center justify-center rounded-full hover:bg-[#228183] active:scale-95 text-white cursor-pointer"
        >
          <Plus className="h-5 w-5 text-white" strokeWidth={2.5} aria-hidden="true" />
        </button>
      ) : (
        <>
          <button
            type="button"
            onClick={handleDecrease}
            aria-label={`Decrease ${item.name}`}
            className="flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-l-full hover:bg-[#228183] active:scale-95 text-white cursor-pointer"
          >
            <Minus className="h-4 w-4 text-white" strokeWidth={2.5} aria-hidden="true" />
          </button>

          <span
            aria-label={`${item.name} quantity`}
            className="min-w-[28px] px-1 text-center text-sm font-bold text-white tabular-nums select-none whitespace-nowrap"
          >
            {totalQty}
          </span>

          <button
            type="button"
            disabled={disabled}
            onClick={handleIncrease}
            aria-label={`Increase ${item.name}`}
            className="flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-r-full hover:bg-[#228183] active:scale-95 text-white cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Plus className="h-4 w-4 text-white" strokeWidth={2.5} aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  )
}
