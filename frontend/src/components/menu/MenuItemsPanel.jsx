import { useState } from 'react'
import { Edit2, Layers, Plus, Search, Sliders, Trash2, UtensilsCrossed } from 'lucide-react'
import toast from 'react-hot-toast'
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
  Select,
  Textarea,
} from '../index'
import { ItemAddonGroupsModal } from './ItemAddonGroupsModal'
import { VariantsModal } from './VariantsModal'
import { parseApiError } from '../../utils/apiErrors'
import { formatCurrency, formatScheduleTime } from '../../utils/formatters'

const EMPTY_ITEM_FORM = {
  category_id: '',
  name: '',
  description: '',
  base_price: '',
  image_url: '',
  is_veg: true,
  is_available: true,
  prep_time_min: '10',
  available_from: '',
  available_to: '',
}

export function MenuItemsPanel({
  items,
  categories,
  addonGroups,
  roleApi,
  currency = 'INR',
  onChanged,
}) {
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [vegFilter, setVegFilter] = useState('')
  const [availFilter, setAvailFilter] = useState('')

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(EMPTY_ITEM_FORM)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [busyToggleId, setBusyToggleId] = useState(null)

  const [variantsItem, setVariantsItem] = useState(null)
  const [addonsItem, setAddonsItem] = useState(null)

  const openCreate = () => {
    setEditing(null)
    setForm({
      ...EMPTY_ITEM_FORM,
      category_id: categories[0]?.category_id ? String(categories[0].category_id) : '',
    })
    setFormError('')
    setFieldErrors({})
    setModalOpen(true)
  }

  const openEdit = (item) => {
    setEditing(item)
    setForm({
      category_id: item.category_id ? String(item.category_id) : '',
      name: item.name || '',
      description: item.description || '',
      base_price: item.base_price != null ? String(item.base_price) : '',
      image_url: item.image_url || '',
      is_veg: Boolean(item.is_veg),
      is_available: Boolean(item.is_available),
      prep_time_min: item.prep_time_min != null ? String(item.prep_time_min) : '',
      available_from: formatScheduleTime(item.available_from),
      available_to: formatScheduleTime(item.available_to),
    })
    setFormError('')
    setFieldErrors({})
    setModalOpen(true)
  }

  const handleSave = async (e) => {
    e.preventDefault()
    setFormError('')
    const nextErrors = {}
    if (!form.category_id) nextErrors.category_id = 'Category is required'
    if (!form.name.trim()) nextErrors.name = 'Item name is required'
    if (form.base_price === '' || Number(form.base_price) < 0) {
      nextErrors.base_price = 'Valid base price is required'
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      return
    }

    setFieldErrors({})
    setSaving(true)

    try {
      const payload = {
        category_id: Number(form.category_id),
        name: form.name.trim(),
        description: form.description.trim() || null,
        base_price: Number(form.base_price),
        image_url: form.image_url.trim() || null,
        is_veg: Boolean(form.is_veg),
        is_available: Boolean(form.is_available),
        prep_time_min:
          form.prep_time_min === '' ? null : Number(form.prep_time_min),
        available_from: form.available_from || null,
        available_to: form.available_to || null,
      }

      if (editing) {
        await roleApi.updateMenuItem(editing.item_id, payload)
        toast.success('Menu item updated')
      } else {
        await roleApi.createMenuItem(payload)
        toast.success('Menu item created')
      }
      setModalOpen(false)
      await onChanged?.()
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to save menu item')
      setFormError(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSaving(false)
    }
  }

  const handleToggleAvailability = async (item) => {
    setBusyToggleId(item.item_id)
    try {
      await roleApi.toggleMenuItemAvailability(item.item_id, {
        is_available: !item.is_available,
      })
      toast.success(
        `${item.name} marked ${!item.is_available ? 'In Stock' : 'Out of Stock'}`,
      )
      await onChanged?.()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to toggle availability').message)
    } finally {
      setBusyToggleId(null)
    }
  }

  const handleSoftDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await roleApi.deleteMenuItem(deleteTarget.item_id)
      toast.success('Menu item removed')
      setDeleteTarget(null)
      await onChanged?.()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to delete menu item').message)
    } finally {
      setDeleting(false)
    }
  }

  const q = search.trim().toLowerCase()
  const filtered = items.filter((item) => {
    if (categoryFilter && String(item.category_id) !== categoryFilter) return false
    if (vegFilter === 'veg' && !item.is_veg) return false
    if (vegFilter === 'nonveg' && item.is_veg) return false
    if (availFilter === 'in' && !item.is_available) return false
    if (availFilter === 'out' && item.is_available) return false
    if (
      q &&
      !item.name.toLowerCase().includes(q) &&
      !(item.description || '').toLowerCase().includes(q)
    ) {
      return false
    }
    return true
  })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Menu Items ({filtered.length})</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Manage dishes, pricing, schedules, variants, and add-on group links.
          </p>
        </div>
        <Button
          onClick={openCreate}
          disabled={categories.length === 0}
          leftIcon={<Plus className="h-4 w-4" />}
        >
          Add Menu Item
        </Button>
      </div>

      {/* Filters */}
      <div className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] shadow-[var(--shadow-card)] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search
            className="h-4 w-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search items..."
            aria-label="Search menu items"
            className="w-full rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-bg)] text-[var(--text-primary)] pl-10 pr-4 py-2 text-sm min-h-[42px] focus:border-[var(--bb-primary)] focus:outline-none"
          />
        </div>
        <Select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter by category"
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c.category_id} value={String(c.category_id)}>
              {c.name}
            </option>
          ))}
        </Select>
        <Select
          value={vegFilter}
          onChange={(e) => setVegFilter(e.target.value)}
          aria-label="Filter by diet"
        >
          <option value="">Veg & Non-Veg</option>
          <option value="veg">Veg Only</option>
          <option value="nonveg">Non-Veg Only</option>
        </Select>
        <Select
          value={availFilter}
          onChange={(e) => setAvailFilter(e.target.value)}
          aria-label="Filter by stock"
        >
          <option value="">All Stock States</option>
          <option value="in">In Stock</option>
          <option value="out">Out of Stock</option>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={UtensilsCrossed}
          title="No menu items found"
          description={
            categories.length === 0
              ? 'Create a category first in the Categories tab.'
              : 'Add a new item or clear your filters.'
          }
          action={
            categories.length > 0 && <Button onClick={openCreate}>Add Menu Item</Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <div
              key={item.item_id}
              className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-[var(--shadow-card)]"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-block h-2.5 w-2.5 rounded-full ${
                      item.is_veg ? 'bg-[#15803d]' : 'bg-[#b91c1c]'
                    }`}
                  />
                  <h3 className="font-bold text-base truncate">{item.name}</h3>
                  <Badge tone="neutral">{item.category_name || 'No Category'}</Badge>
                  <Badge tone={item.is_available ? 'success' : 'danger'}>
                    {item.is_available ? 'In Stock' : 'Out of Stock'}
                  </Badge>
                  {(item.available_from || item.available_to) && (
                    <Badge tone={item.within_schedule ? 'info' : 'warning'}>
                      {formatScheduleTime(item.available_from) || '00:00'}–
                      {formatScheduleTime(item.available_to) || '23:59'}
                    </Badge>
                  )}
                </div>

                {item.description && (
                  <p className="text-xs text-[var(--text-muted)] line-clamp-2">
                    {item.description}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
                  <span className="font-bold text-[var(--text-primary)]">
                    Base: {formatCurrency(item.base_price, currency)}
                  </span>
                  <span>{item.variants?.length || 0} variant(s)</span>
                  <span>{item.addon_groups?.length || 0} add-on group(s)</span>
                  {item.prep_time_min != null && <span>{item.prep_time_min} min prep</span>}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  variant={item.is_available ? 'secondary' : 'success'}
                  size="sm"
                  loading={busyToggleId === item.item_id}
                  onClick={() => handleToggleAvailability(item)}
                >
                  {item.is_available ? 'Mark Out of Stock' : 'Mark In Stock'}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setVariantsItem(item)}
                  leftIcon={<Layers className="h-3.5 w-3.5" />}
                >
                  Variants
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setAddonsItem(item)}
                  leftIcon={<Sliders className="h-3.5 w-3.5" />}
                >
                  Add-on Groups
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openEdit(item)}
                  leftIcon={<Edit2 className="h-3.5 w-3.5" />}
                >
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setDeleteTarget(item)}
                  aria-label={`Delete ${item.name}`}
                  className="text-[#b91c1c] dark:text-[#fca5a5]"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Create Menu Item'}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="menu-item-form" loading={saving}>
              {editing ? 'Save Changes' : 'Create Item'}
            </Button>
          </>
        }
      >
        <form id="menu-item-form" onSubmit={handleSave} className="space-y-4">
          {formError && (
            <p className="text-xs font-semibold text-[#b91c1c] dark:text-[#fca5a5]" role="alert">
              {formError}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label="Category"
              value={form.category_id}
              onChange={(e) => setForm((f) => ({ ...f, category_id: e.target.value }))}
              error={fieldErrors.category_id}
              required
            >
              <option value="">Select category</option>
              {categories.map((c) => (
                <option key={c.category_id} value={String(c.category_id)}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Input
              label="Item Name"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Caramel Latte"
              error={fieldErrors.name}
              required
            />
          </div>

          <Textarea
            label="Description"
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            rows={2}
            error={fieldErrors.description}
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input
              label="Base Price"
              type="number"
              step="0.01"
              min="0"
              value={form.base_price}
              onChange={(e) => setForm((f) => ({ ...f, base_price: e.target.value }))}
              error={fieldErrors.base_price}
              required
            />
            <Input
              label="Prep Time (min)"
              type="number"
              min="0"
              value={form.prep_time_min}
              onChange={(e) => setForm((f) => ({ ...f, prep_time_min: e.target.value }))}
              error={fieldErrors.prep_time_min}
            />
            <Input
              label="Image URL (optional)"
              type="url"
              value={form.image_url}
              onChange={(e) => setForm((f) => ({ ...f, image_url: e.target.value }))}
              placeholder="https://..."
              error={fieldErrors.image_url}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Available From (optional)"
              type="time"
              value={form.available_from}
              onChange={(e) => setForm((f) => ({ ...f, available_from: e.target.value }))}
              error={fieldErrors.available_from}
            />
            <Input
              label="Available To (optional)"
              type="time"
              value={form.available_to}
              onChange={(e) => setForm((f) => ({ ...f, available_to: e.target.value }))}
              error={fieldErrors.available_to}
            />
          </div>

          <div className="flex flex-wrap gap-6 pt-1">
            <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_veg}
                onChange={(e) => setForm((f) => ({ ...f, is_veg: e.target.checked }))}
                className="h-4 w-4 accent-[#15803d]"
              />
              Vegetarian item
            </label>
            <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_available}
                onChange={(e) => setForm((f) => ({ ...f, is_available: e.target.checked }))}
                className="h-4 w-4 accent-[var(--bb-primary)]"
              />
              Currently available (In Stock)
            </label>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleSoftDelete}
        loading={deleting}
        title={`Delete "${deleteTarget?.name}"?`}
        message="This soft-deletes the item from your active menu while preserving historical order snapshots."
        confirmLabel="Delete Item"
      />

      <VariantsModal
        open={Boolean(variantsItem)}
        onClose={() => setVariantsItem(null)}
        item={variantsItem}
        roleApi={roleApi}
        currency={currency}
        onChanged={onChanged}
      />

      <ItemAddonGroupsModal
        open={Boolean(addonsItem)}
        onClose={() => setAddonsItem(null)}
        item={addonsItem}
        addonGroups={addonGroups}
        roleApi={roleApi}
        onChanged={onChanged}
      />
    </div>
  )
}
