import { useState } from 'react'
import { ArrowDown, ArrowUp, Edit2, GripVertical, Layers, Plus, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
} from '../index'
import { parseApiError } from '../../utils/apiErrors'

export function CategoriesPanel({ categories, roleApi, onChanged }) {
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [name, setName] = useState('')
  const [displayOrder, setDisplayOrder] = useState('0')
  const [isActive, setIsActive] = useState(true)
  const [saving, setSaving] = useState(false)
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState('')

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [draggedId, setDraggedId] = useState(null)
  const [reordering, setReordering] = useState(false)

  const openCreate = () => {
    setEditing(null)
    setName('')
    setDisplayOrder(String(categories.length + 1))
    setIsActive(true)
    setFieldErrors({})
    setFormError('')
    setModalOpen(true)
  }

  const openEdit = (cat) => {
    setEditing(cat)
    setName(cat.name)
    setDisplayOrder(String(cat.display_order ?? 0))
    setIsActive(Boolean(cat.is_active))
    setFieldErrors({})
    setFormError('')
    setModalOpen(true)
  }

  const handleSave = async (e) => {
    e.preventDefault()
    setFormError('')
    if (!name.trim()) {
      setFieldErrors({ name: 'Category name is required' })
      return
    }
    setFieldErrors({})
    setSaving(true)

    try {
      const payload = {
        name: name.trim(),
        display_order: Number(displayOrder || 0),
        is_active: isActive,
      }
      if (editing) {
        await roleApi.updateCategory(editing.category_id, payload)
        toast.success('Category updated')
      } else {
        await roleApi.createCategory(payload)
        toast.success('Category created')
      }
      setModalOpen(false)
      await onChanged?.()
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to save category')
      setFormError(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await roleApi.deleteCategory(deleteTarget.category_id)
      toast.success('Category deleted')
      setDeleteTarget(null)
      await onChanged?.()
    } catch (err) {
      toast.error(parseApiError(err, 'Unable to delete category').message)
    } finally {
      setDeleting(false)
    }
  }

  const persistOrder = async (orderedList) => {
    setReordering(true)
    try {
      await roleApi.reorderCategories({
        categories: orderedList.map((cat, index) => ({
          category_id: cat.category_id,
          display_order: index + 1,
        })),
      })
      toast.success('Category order updated')
      await onChanged?.()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to reorder categories').message)
    } finally {
      setReordering(false)
    }
  }

  const moveCategory = (index, direction) => {
    const targetIdx = index + direction
    if (targetIdx < 0 || targetIdx >= categories.length) return
    const next = [...categories]
    const [moved] = next.splice(index, 1)
    next.splice(targetIdx, 0, moved)
    persistOrder(next)
  }

  const handleDrop = (targetId) => {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null)
      return
    }
    const fromIdx = categories.findIndex((c) => c.category_id === draggedId)
    const toIdx = categories.findIndex((c) => c.category_id === targetId)
    setDraggedId(null)
    if (fromIdx < 0 || toIdx < 0) return

    const next = [...categories]
    const [moved] = next.splice(fromIdx, 1)
    next.splice(toIdx, 0, moved)
    persistOrder(next)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Categories ({categories.length})</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Drag rows (or use arrows) to reorder how categories appear on the customer QR menu.
          </p>
        </div>
        <Button onClick={openCreate} leftIcon={<Plus className="h-4 w-4" />}>
          Add Category
        </Button>
      </div>

      {categories.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="No categories yet"
          description="Create your first category (e.g. Hot Beverages, Bakery) before adding items."
          action={<Button onClick={openCreate}>Create Category</Button>}
        />
      ) : (
        <div className="space-y-2.5">
          {categories.map((cat, idx) => (
            <div
              key={cat.category_id}
              draggable={!reordering}
              onDragStart={() => setDraggedId(cat.category_id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => handleDrop(cat.category_id)}
              className={`rounded-[12px] border bg-[var(--surface-card)] px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-[var(--shadow-card)] transition-all ${
                draggedId === cat.category_id
                  ? 'opacity-50 border-[var(--bb-primary)]'
                  : 'border-[var(--surface-border)]'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="cursor-grab text-[var(--text-muted)] hover:text-[var(--bb-primary)]"
                  title="Drag to reorder"
                >
                  <GripVertical className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="font-bold text-sm sm:text-base truncate">{cat.name}</p>
                    <Badge tone={cat.is_active ? 'success' : 'neutral'}>
                      {cat.is_active ? 'Active' : 'Hidden'}
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">
                    Order #{cat.display_order} • ID {cat.category_id}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={idx === 0 || reordering}
                  onClick={() => moveCategory(idx, -1)}
                  aria-label={`Move ${cat.name} up`}
                >
                  <ArrowUp className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={idx === categories.length - 1 || reordering}
                  onClick={() => moveCategory(idx, 1)}
                  aria-label={`Move ${cat.name} down`}
                >
                  <ArrowDown className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openEdit(cat)}
                  leftIcon={<Edit2 className="h-3.5 w-3.5" />}
                >
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setDeleteTarget(cat)}
                  aria-label={`Delete ${cat.name}`}
                  className="text-[#b91c1c] dark:text-[#fca5a5]"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Category' : 'New Category'}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="category-form" loading={saving}>
              {editing ? 'Save Changes' : 'Create Category'}
            </Button>
          </>
        }
      >
        <form id="category-form" onSubmit={handleSave} className="space-y-4">
          {formError && (
            <p className="text-xs font-semibold text-[#b91c1c] dark:text-[#fca5a5]" role="alert">
              {formError}
            </p>
          )}
          <Input
            label="Category Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Espresso Bar"
            error={fieldErrors.name}
            required
          />
          <Input
            label="Display Order"
            type="number"
            min="0"
            value={displayOrder}
            onChange={(e) => setDisplayOrder(e.target.value)}
            error={fieldErrors.display_order}
          />
          <label className="flex items-center gap-2.5 text-sm font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 accent-[var(--bb-primary)]"
            />
            Visible on customer menu
          </label>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title={`Delete category "${deleteTarget?.name}"?`}
        message="Categories containing active menu items cannot be deleted until their items are removed or moved."
        confirmLabel="Delete Category"
      />
    </div>
  )
}
