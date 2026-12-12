import { useCallback, useEffect, useState } from 'react'
import { Plus, Star, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { Badge, Button, Input, Modal, Skeleton } from '../index'
import { parseApiError } from '../../utils/apiErrors'
import { formatCurrency } from '../../utils/formatters'

function VariantsContent({ onClose, item, roleApi, currency, onChanged }) {
  const itemId = item.item_id
  const [variants, setVariants] = useState(item.variants || [])
  const [loading, setLoading] = useState(true)

  const [newLabel, setNewLabel] = useState('')
  const [newPrice, setNewPrice] = useState(String(item.base_price ?? ''))
  const [newDefault, setNewDefault] = useState((item.variants || []).length === 0)
  const [submitting, setSubmitting] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState('')

  const refreshVariants = useCallback(async () => {
    try {
      const res = await roleApi.listVariants(itemId)
      setVariants(res.variants || [])
      setError('')
    } catch (err) {
      setError(parseApiError(err, 'Failed to load variants').message)
    } finally {
      setLoading(false)
    }
  }, [itemId, roleApi])

  useEffect(() => {
    let active = true
    roleApi
      .listVariants(itemId)
      .then((res) => {
        if (active) {
          setVariants(res.variants || [])
          setError('')
        }
      })
      .catch((err) => {
        if (active) setError(parseApiError(err, 'Failed to load variants').message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [itemId, roleApi])

  const handleAdd = async (e) => {
    e.preventDefault()
    if (!newLabel.trim() || newPrice === '') {
      setError('Label and price are required')
      return
    }
    setError('')
    setSubmitting(true)
    try {
      await roleApi.addVariant(itemId, {
        label: newLabel.trim(),
        price: Number(newPrice),
        is_default: newDefault,
      })
      toast.success('Variant added')
      setNewLabel('')
      setNewDefault(false)
      await refreshVariants()
      await onChanged?.()
    } catch (err) {
      setError(parseApiError(err, 'Failed to add variant').message)
    } finally {
      setSubmitting(false)
    }
  }

  const handleSetDefault = async (variant) => {
    setBusyId(variant.variant_id)
    try {
      await roleApi.updateVariant(itemId, variant.variant_id, { is_default: true })
      toast.success(`${variant.label} set as default`)
      await refreshVariants()
      await onChanged?.()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to set default').message)
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (variant) => {
    setBusyId(variant.variant_id)
    try {
      await roleApi.deleteVariant(itemId, variant.variant_id)
      toast.success('Variant removed')
      await refreshVariants()
      await onChanged?.()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to delete variant').message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Variants — ${item.name}`}
      description={`Base price: ${formatCurrency(item.base_price, currency)}. Add sizes or portions below.`}
      size="md"
    >
      <div className="space-y-5">
        {error && (
          <p className="rounded-xl bg-[#fee2e2] dark:bg-[#3c1518] px-3 py-2 text-xs font-semibold text-[#991b1b] dark:text-[#fca5a5]">
            {error}
          </p>
        )}

        <form
          onSubmit={handleAdd}
          className="rounded-xl border border-[#e5d5c1] dark:border-[#433227] bg-[#fcf9f4] dark:bg-[#1a130e] p-3.5 space-y-3"
        >
          <p className="text-xs font-bold uppercase tracking-wider text-[#6d472c] dark:text-[#d6c2b0]">
            Add New Variant
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Label"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="e.g. Large (360ml)"
              required
            />
            <Input
              label="Price"
              type="number"
              step="0.01"
              min="0"
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
              required
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={newDefault}
                onChange={(e) => setNewDefault(e.target.checked)}
                className="h-4 w-4 accent-[#9c4a11]"
              />
              Set as default variant
            </label>
            <Button type="submit" size="sm" loading={submitting} leftIcon={<Plus className="h-4 w-4" />}>
              Add Variant
            </Button>
          </div>
        </form>

        {loading ? (
          <div className="space-y-2">
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
        ) : variants.length === 0 ? (
          <p className="text-sm text-center text-[#845a3a] dark:text-[#bc9e82] py-4">
            No variants configured. Customers will order at the item base price.
          </p>
        ) : (
          <div className="space-y-2">
            {variants.map((v) => (
              <div
                key={v.variant_id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#e5d5c1] dark:border-[#433227] px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-bold text-sm truncate">{v.label}</span>
                  {v.is_default && <Badge tone="accent">Default</Badge>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-bold text-sm">{formatCurrency(v.price, currency)}</span>
                  {!v.is_default && (
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={busyId === v.variant_id}
                      onClick={() => handleSetDefault(v)}
                      title="Make default"
                      aria-label={`Set ${v.label} as default`}
                    >
                      <Star className="h-4 w-4" />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={busyId === v.variant_id}
                    onClick={() => handleDelete(v)}
                    aria-label={`Delete ${v.label}`}
                    className="text-[#b91c1c] dark:text-[#fca5a5]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}

export function VariantsModal({ open, onClose, item, roleApi, currency = 'INR', onChanged }) {
  if (!open || !item) return null
  return (
    <VariantsContent
      key={item.item_id}
      onClose={onClose}
      item={item}
      roleApi={roleApi}
      currency={currency}
      onChanged={onChanged}
    />
  )
}
