import { useState } from 'react'
import { Edit2, Plus, Sliders, Trash2 } from 'lucide-react'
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
import { formatCurrency } from '../../utils/formatters'

export function AddonGroupsPanel({ addonGroups, roleApi, currency = 'INR', onChanged }) {
  const [groupModalOpen, setGroupModalOpen] = useState(false)
  const [editingGroup, setEditingGroup] = useState(null)
  const [groupForm, setGroupForm] = useState({ name: '', min_select: '0', max_select: '1' })
  const [savingGroup, setSavingGroup] = useState(false)
  const [groupError, setGroupError] = useState('')
  const [groupFieldErrors, setGroupFieldErrors] = useState({})

  const [addonModalOpen, setAddonModalOpen] = useState(false)
  const [targetGroup, setTargetGroup] = useState(null)
  const [editingAddon, setEditingAddon] = useState(null)
  const [addonForm, setAddonForm] = useState({ name: '', price: '0', is_available: true })
  const [savingAddon, setSavingAddon] = useState(false)
  const [addonError, setAddonError] = useState('')
  const [addonFieldErrors, setAddonFieldErrors] = useState({})

  const [deleteTarget, setDeleteTarget] = useState(null) // { type: 'group' | 'addon', item }
  const [deleting, setDeleting] = useState(false)

  const openCreateGroup = () => {
    setEditingGroup(null)
    setGroupForm({ name: '', min_select: '0', max_select: '1' })
    setGroupError('')
    setGroupFieldErrors({})
    setGroupModalOpen(true)
  }

  const openEditGroup = (group) => {
    setEditingGroup(group)
    setGroupForm({
      name: group.name,
      min_select: String(group.min_select ?? 0),
      max_select: String(group.max_select ?? 1),
    })
    setGroupError('')
    setGroupFieldErrors({})
    setGroupModalOpen(true)
  }

  const handleSaveGroup = async (e) => {
    e.preventDefault()
    setGroupError('')
    const minVal = Number(groupForm.min_select || 0)
    const maxVal = Number(groupForm.max_select || 1)
    if (!groupForm.name.trim()) {
      setGroupFieldErrors({ name: 'Group name is required' })
      return
    }
    if (maxVal < minVal) {
      setGroupFieldErrors({ max_select: 'max_select must be >= min_select' })
      return
    }
    setGroupFieldErrors({})
    setSavingGroup(true)
    try {
      const payload = {
        name: groupForm.name.trim(),
        min_select: minVal,
        max_select: maxVal,
      }
      if (editingGroup) {
        await roleApi.updateAddonGroup(editingGroup.group_id, payload)
        toast.success('Add-on group updated')
      } else {
        await roleApi.createAddonGroup(payload)
        toast.success('Add-on group created')
      }
      setGroupModalOpen(false)
      await onChanged?.()
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to save add-on group')
      setGroupError(parsed.message)
      setGroupFieldErrors(parsed.fieldErrors)
    } finally {
      setSavingGroup(false)
    }
  }

  const openCreateAddon = (group) => {
    setTargetGroup(group)
    setEditingAddon(null)
    setAddonForm({ name: '', price: '0', is_available: true })
    setAddonError('')
    setAddonFieldErrors({})
    setAddonModalOpen(true)
  }

  const openEditAddon = (group, addon) => {
    setTargetGroup(group)
    setEditingAddon(addon)
    setAddonForm({
      name: addon.name,
      price: String(addon.price ?? 0),
      is_available: Boolean(addon.is_available),
    })
    setAddonError('')
    setAddonFieldErrors({})
    setAddonModalOpen(true)
  }

  const handleSaveAddon = async (e) => {
    e.preventDefault()
    setAddonError('')
    if (!addonForm.name.trim()) {
      setAddonFieldErrors({ name: 'Add-on name is required' })
      return
    }
    setAddonFieldErrors({})
    setSavingAddon(true)
    try {
      const payload = {
        name: addonForm.name.trim(),
        price: Number(addonForm.price || 0),
        is_available: Boolean(addonForm.is_available),
      }
      if (editingAddon) {
        await roleApi.updateAddon(editingAddon.addon_id, payload)
        toast.success('Add-on updated')
      } else {
        await roleApi.addAddonToGroup(targetGroup.group_id, payload)
        toast.success('Add-on created')
      }
      setAddonModalOpen(false)
      await onChanged?.()
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to save add-on')
      setAddonError(parsed.message)
      setAddonFieldErrors(parsed.fieldErrors)
    } finally {
      setSavingAddon(false)
    }
  }

  const handleToggleAddon = async (addon) => {
    try {
      await roleApi.toggleAddonAvailability(addon.addon_id, {
        is_available: !addon.is_available,
      })
      toast.success(
        `${addon.name} marked ${!addon.is_available ? 'In Stock' : 'Out of Stock'}`,
      )
      await onChanged?.()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to toggle add-on').message)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      if (deleteTarget.type === 'group') {
        await roleApi.deleteAddonGroup(deleteTarget.item.group_id)
        toast.success('Add-on group deleted')
      } else {
        await roleApi.deleteAddon(deleteTarget.item.addon_id)
        toast.success('Add-on deleted')
      }
      setDeleteTarget(null)
      await onChanged?.()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to delete').message)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Add-on Groups ({addonGroups.length})</h2>
          <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">
            Create option groups (e.g. Milk Choice, Extra Shots) and attach them to menu items.
          </p>
        </div>
        <Button onClick={openCreateGroup} leftIcon={<Plus className="h-4 w-4" />}>
          New Add-on Group
        </Button>
      </div>

      {addonGroups.length === 0 ? (
        <EmptyState
          icon={Sliders}
          title="No add-on groups yet"
          description="Create an add-on group to offer milk choices, syrups, or toppings."
          action={<Button onClick={openCreateGroup}>Create Add-on Group</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {addonGroups.map((group) => (
            <div
              key={group.group_id}
              className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-4 space-y-4 shadow-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-base">{group.name}</h3>
                    <Badge tone="neutral">
                      Select {group.min_select}–{group.max_select}
                    </Badge>
                  </div>
                  <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">
                    {group.addons?.length || 0} option(s)
                  </p>
                </div>

                <div className="flex items-center gap-1">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => openCreateAddon(group)}
                    leftIcon={<Plus className="h-3.5 w-3.5" />}
                  >
                    Add-on
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => openEditGroup(group)}
                    aria-label={`Edit ${group.name}`}
                  >
                    <Edit2 className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setDeleteTarget({ type: 'group', item: group })}
                    aria-label={`Delete ${group.name}`}
                    className="text-[#b91c1c] dark:text-[#fca5a5]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {(group.addons || []).length === 0 ? (
                <p className="text-xs text-[#845a3a] dark:text-[#bc9e82] py-2">
                  No add-ons in this group yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {group.addons.map((addon) => (
                    <div
                      key={addon.addon_id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#efe5d8] dark:border-[#362820] bg-[#fcf9f4] dark:bg-[#1a130e] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{addon.name}</p>
                        <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">
                          +{formatCurrency(addon.price, currency)}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleAddon(addon)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer ${
                            addon.is_available
                              ? 'bg-[#dcfce7] text-[#166534] dark:bg-[#143522] dark:text-[#86efac]'
                              : 'bg-[#fee2e2] text-[#991b1b] dark:bg-[#3c1518] dark:text-[#fca5a5]'
                          }`}
                        >
                          {addon.is_available ? 'In Stock' : 'Out'}
                        </button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => openEditAddon(group, addon)}
                          aria-label={`Edit ${addon.name}`}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteTarget({ type: 'addon', item: addon })}
                          aria-label={`Delete ${addon.name}`}
                          className="text-[#b91c1c] dark:text-[#fca5a5]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Group Modal */}
      <Modal
        open={groupModalOpen}
        onClose={() => setGroupModalOpen(false)}
        title={editingGroup ? 'Edit Add-on Group' : 'New Add-on Group'}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setGroupModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="addon-group-form" loading={savingGroup}>
              Save Group
            </Button>
          </>
        }
      >
        <form id="addon-group-form" onSubmit={handleSaveGroup} className="space-y-4">
          {groupError && (
            <p className="text-xs font-semibold text-[#b91c1c]" role="alert">
              {groupError}
            </p>
          )}
          <Input
            label="Group Name"
            value={groupForm.name}
            onChange={(e) => setGroupForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="e.g. Milk Choice"
            error={groupFieldErrors.name}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Min Select"
              type="number"
              min="0"
              value={groupForm.min_select}
              onChange={(e) => setGroupForm((f) => ({ ...f, min_select: e.target.value }))}
              error={groupFieldErrors.min_select}
            />
            <Input
              label="Max Select"
              type="number"
              min="1"
              value={groupForm.max_select}
              onChange={(e) => setGroupForm((f) => ({ ...f, max_select: e.target.value }))}
              error={groupFieldErrors.max_select}
            />
          </div>
        </form>
      </Modal>

      {/* Addon Modal */}
      <Modal
        open={addonModalOpen}
        onClose={() => setAddonModalOpen(false)}
        title={
          editingAddon
            ? `Edit Add-on — ${editingAddon.name}`
            : `New Add-on in ${targetGroup?.name}`
        }
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddonModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="addon-item-form" loading={savingAddon}>
              Save Add-on
            </Button>
          </>
        }
      >
        <form id="addon-item-form" onSubmit={handleSaveAddon} className="space-y-4">
          {addonError && (
            <p className="text-xs font-semibold text-[#b91c1c]" role="alert">
              {addonError}
            </p>
          )}
          <Input
            label="Add-on Name"
            value={addonForm.name}
            onChange={(e) => setAddonForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="e.g. Oat Milk"
            error={addonFieldErrors.name}
            required
          />
          <Input
            label="Extra Price"
            type="number"
            step="0.01"
            min="0"
            value={addonForm.price}
            onChange={(e) => setAddonForm((f) => ({ ...f, price: e.target.value }))}
            error={addonFieldErrors.price}
          />
          <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={addonForm.is_available}
              onChange={(e) => setAddonForm((f) => ({ ...f, is_available: e.target.checked }))}
              className="h-4 w-4 accent-[#9c4a11]"
            />
            Currently in stock
          </label>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        title={
          deleteTarget?.type === 'group'
            ? `Delete add-on group "${deleteTarget?.item?.name}"?`
            : `Delete add-on "${deleteTarget?.item?.name}"?`
        }
        message="This permanently removes the selection from future orders (past order snapshots remain untouched)."
        confirmLabel="Delete"
      />
    </div>
  )
}
