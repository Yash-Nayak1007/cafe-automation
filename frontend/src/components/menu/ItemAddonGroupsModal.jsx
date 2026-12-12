import { useState } from 'react'
import toast from 'react-hot-toast'
import { Badge, Button, Modal } from '../index'
import { parseApiError } from '../../utils/apiErrors'

function ItemAddonGroupsContent({
  onClose,
  item,
  addonGroups,
  roleApi,
  onChanged,
}) {
  const [selectedIds, setSelectedIds] = useState(() =>
    (item.addon_groups || []).map((g) => g.group_id),
  )
  const [saving, setSaving] = useState(false)

  const toggleGroup = (groupId) => {
    setSelectedIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId],
    )
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      await roleApi.attachAddonGroupsToItem(item.item_id, {
        addon_group_ids: selectedIds,
      })
      toast.success('Add-on groups updated')
      onClose()
      await onChanged?.()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to attach add-on groups').message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Add-on Groups — ${item.name}`}
      description="Choose which add-on groups customers can customize on this item."
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={saving}>
            Save Attachment ({selectedIds.length})
          </Button>
        </>
      }
    >
      {addonGroups.length === 0 ? (
        <p className="text-sm text-[#845a3a] dark:text-[#bc9e82] py-4 text-center">
          No add-on groups created yet. Create them in the Add-on Groups tab first.
        </p>
      ) : (
        <div className="space-y-2.5">
          {addonGroups.map((group) => {
            const checked = selectedIds.includes(group.group_id)
            return (
              <label
                key={group.group_id}
                className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 cursor-pointer ${
                  checked
                    ? 'border-[#9c4a11] bg-[#fff7ed] dark:border-[#b85d19] dark:bg-[#332012]'
                    : 'border-[#e5d5c1] dark:border-[#433227]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleGroup(group.group_id)}
                    className="h-4 w-4 accent-[#9c4a11]"
                  />
                  <div className="min-w-0">
                    <p className="font-bold text-sm truncate">{group.name}</p>
                    <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">
                      Min {group.min_select} • Max {group.max_select} •{' '}
                      {group.addons?.length || 0} option(s)
                    </p>
                  </div>
                </div>
                <Badge tone={checked ? 'accent' : 'neutral'}>
                  {checked ? 'Attached' : 'Off'}
                </Badge>
              </label>
            )
          })}
        </div>
      )}
    </Modal>
  )
}

export function ItemAddonGroupsModal({
  open,
  onClose,
  item,
  addonGroups,
  roleApi,
  onChanged,
}) {
  if (!open || !item) return null
  return (
    <ItemAddonGroupsContent
      key={item.item_id}
      onClose={onClose}
      item={item}
      addonGroups={addonGroups}
      roleApi={roleApi}
      onChanged={onChanged}
    />
  )
}
