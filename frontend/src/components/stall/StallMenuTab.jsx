import { useCallback, useEffect, useState } from 'react'
import { Edit2, Plus, Trash2, UtensilsCrossed } from 'lucide-react'
import toast from 'react-hot-toast'
import { stallApi } from '../../api'
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Select,
  Skeleton,
  Textarea,
} from '../index'
import { parseApiError } from '../../utils/apiErrors'
import { formatCurrency } from '../../utils/formatters'

const EMPTY_ITEM = {
  category_id: '',
  name: '',
  description: '',
  base_price: '',
  is_veg: true,
  is_available: true,
  prep_time_min: '10',
}

export function StallMenuTab({ stall, canEditMenu }) {
  const [items, setItems] = useState([])
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyItemId, setBusyItemId] = useState(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(EMPTY_ITEM)
  const [saving, setSaving] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const currency = stall?.currency || 'INR'

  const loadMenu = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [catRes, itemRes] = await Promise.all([
        stallApi.listCategories({ limit: 100 }),
        stallApi.listMenuItems({ limit: 200 }),
      ])
      setCategories(catRes.categories || [])
      setItems(itemRes.menu_items || [])
    } catch (err) {
      setError(parseApiError(err, 'Failed to load stall menu').message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadMenu()
    })
    return () => {
      active = false
    }
  }, [loadMenu])

  const handleToggleAvailability = async (item) => {
    setBusyItemId(item.item_id)
    try {
      const res = await stallApi.toggleMenuItemAvailability(item.item_id, {
        is_available: !item.is_available,
      })
      setItems((prev) =>
        prev.map((row) =>
          row.item_id === item.item_id ? { ...row, is_available: res.menu_item.is_available } : row,
        ),
      )
      toast.success(
        `${item.name} marked ${res.menu_item.is_available ? 'In Stock' : 'Out of Stock'}`,
      )
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to update availability').message)
    } finally {
      setBusyItemId(null)
    }
  }

  const openCreate = () => {
    setEditing(null)
    setForm({
      ...EMPTY_ITEM,
      category_id: categories[0]?.category_id ? String(categories[0].category_id) : '',
    })
    setModalOpen(true)
  }

  const openEdit = (item) => {
    setEditing(item)
    setForm({
      category_id: String(item.category_id || ''),
      name: item.name || '',
      description: item.description || '',
      base_price: String(item.base_price ?? ''),
      is_veg: item.is_veg !== false,
      is_available: item.is_available !== false,
      prep_time_min: String(item.prep_time_min ?? '10'),
    })
    setModalOpen(true)
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (!form.name.trim() || !form.base_price || !form.category_id) {
      toast.error('Category, item name, and price are required')
      return
    }
    setSaving(true)
    try {
      const payload = {
        category_id: Number(form.category_id),
        name: form.name.trim(),
        description: form.description.trim() || null,
        base_price: Number(form.base_price),
        is_veg: Boolean(form.is_veg),
        is_available: Boolean(form.is_available),
        prep_time_min: Number(form.prep_time_min || 10),
      }
      if (editing) {
        await stallApi.updateMenuItem(editing.item_id, payload)
        toast.success('Menu item updated')
      } else {
        await stallApi.createMenuItem(payload)
        toast.success('Menu item added')
      }
      setModalOpen(false)
      await loadMenu()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to save menu item').message)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await stallApi.deleteMenuItem(deleteTarget.item_id)
      toast.success('Item deleted')
      setDeleteTarget(null)
      await loadMenu()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to delete item').message)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Menu &amp; Quick 86 Stock Toggles</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Tap any availability switch to mark items in/out of stock immediately.
          </p>
        </div>
        {canEditMenu && (
          <Button onClick={openCreate} leftIcon={<Plus className="h-4 w-4" />}>
            Add Item
          </Button>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full rounded-[12px]" />
          ))}
        </div>
      ) : error ? (
        <ErrorState title="Could not load menu" message={error} onRetry={loadMenu} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={UtensilsCrossed}
          title="No menu items yet"
          description="Add dishes to your stall menu to start taking orders."
          action={
            canEditMenu ? (
              <Button onClick={openCreate} leftIcon={<Plus className="h-4 w-4" />}>
                Add First Item
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {items.map((item) => (
            <div
              key={item.item_id}
              className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] shadow-[var(--shadow-card)] p-4 flex items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-bold text-sm truncate">{item.name}</p>
                  <Badge tone={item.is_veg ? 'success' : 'danger'}>
                    {item.is_veg ? 'Veg' : 'Non-Veg'}
                  </Badge>
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                  {formatCurrency(item.base_price, currency)} • Prep {item.prep_time_min ?? 10}m
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  variant={item.is_available ? 'success' : 'danger'}
                  loading={busyItemId === item.item_id}
                  onClick={() => handleToggleAvailability(item)}
                  className="min-h-[40px]"
                >
                  {item.is_available ? 'Available' : 'Sold Out'}
                </Button>
                {canEditMenu && (
                  <>
                    <Button
                      size="icon"
                      variant="outline"
                      onClick={() => openEdit(item)}
                      aria-label={`Edit ${item.name}`}
                    >
                      <Edit2 className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => setDeleteTarget(item)}
                      className="text-[#b91c1c]"
                      aria-label={`Delete ${item.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Add Stall Menu Item'}
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="stall-menu-form" loading={saving}>
              Save Item
            </Button>
          </>
        }
      >
        <form id="stall-menu-form" onSubmit={handleSave} className="space-y-3.5">
          <Select
            label="Category"
            value={form.category_id}
            onChange={(e) => setForm((f) => ({ ...f, category_id: e.target.value }))}
            required
          >
            <option value="">Select category...</option>
            {categories.map((cat) => (
              <option key={cat.category_id} value={cat.category_id}>
                {cat.name}
              </option>
            ))}
          </Select>

          <Input
            label="Item Name"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            required
          />

          <Textarea
            label="Description"
            rows={2}
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
          />

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Base Price"
              type="number"
              step="0.01"
              min="0"
              value={form.base_price}
              onChange={(e) => setForm((f) => ({ ...f, base_price: e.target.value }))}
              required
            />
            <Input
              label="Prep Time (min)"
              type="number"
              min="0"
              value={form.prep_time_min}
              onChange={(e) => setForm((f) => ({ ...f, prep_time_min: e.target.value }))}
            />
          </div>

          <div className="flex flex-wrap gap-4 text-sm">
            <label className="inline-flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={form.is_veg}
                onChange={(e) => setForm((f) => ({ ...f, is_veg: e.target.checked }))}
              />
              Vegetarian
            </label>
            <label className="inline-flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={form.is_available}
                onChange={(e) => setForm((f) => ({ ...f, is_available: e.target.checked }))}
              />
              Available now
            </label>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title={deleteTarget ? `Delete ${deleteTarget.name}?` : 'Delete Item'}
        message="This removes the item from your active stall menu."
        confirmLabel="Delete"
      />
    </div>
  )
}
