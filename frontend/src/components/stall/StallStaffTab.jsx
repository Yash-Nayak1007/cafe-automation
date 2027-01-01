import { useCallback, useEffect, useState } from 'react'
import { Edit2, Plus, Trash2, Users } from 'lucide-react'
import toast from 'react-hot-toast'
import { stallApi } from '../../api'
import {
  Badge,
  Button,
  ConfirmDialog,
  ErrorState,
  Input,
  Modal,
  Select,
  Skeleton,
} from '../index'
import { parseApiError } from '../../utils/apiErrors'

const EMPTY_STAFF = { name: '', email: '', password: '', role: 'staff', is_active: true }

export function StallStaffTab() {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(EMPTY_STAFF)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const maxUsers = 3

  const loadUsers = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await stallApi.listStaff({ limit: 50 })
      setUsers(res.users || [])
    } catch (err) {
      setError(parseApiError(err, 'Failed to load stall team').message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadUsers()
    })
    return () => {
      active = false
    }
  }, [loadUsers])

  const openCreate = () => {
    setEditing(null)
    setForm(EMPTY_STAFF)
    setFormError('')
    setModalOpen(true)
  }

  const openEdit = (u) => {
    setEditing(u)
    setForm({
      name: u.name || '',
      email: u.email || '',
      password: '',
      role: u.role || 'staff',
      is_active: u.is_active !== false,
    })
    setFormError('')
    setModalOpen(true)
  }

  const handleSave = async (e) => {
    e.preventDefault()
    setFormError('')
    setSaving(true)
    try {
      if (editing) {
        const payload = {
          name: form.name.trim(),
          email: form.email.trim(),
          role: form.role,
          is_active: Boolean(form.is_active),
        }
        if (form.password) payload.password = form.password
        await stallApi.updateStaff(editing.user_id, payload)
        toast.success('Team member updated')
      } else {
        await stallApi.createStaff({
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
          role: form.role,
          is_active: Boolean(form.is_active),
        })
        toast.success('Stall staff added')
      }
      setModalOpen(false)
      await loadUsers()
    } catch (err) {
      setFormError(parseApiError(err, 'Unable to save team member').message)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await stallApi.deleteStaff(deleteTarget.user_id)
      toast.success('Team member removed')
      setDeleteTarget(null)
      await loadUsers()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to remove team member').message)
    } finally {
      setDeleting(false)
    }
  }

  const limitReached = users.length >= maxUsers

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Users className="h-5 w-5 text-[var(--bb-primary)]" />
            Stall Team (Owner + Staff)
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Stalls allow up to 3 user accounts (1 owner + up to 2 staff). Currently{' '}
            <strong>
              {users.length} / {maxUsers}
            </strong>{' '}
            used.
          </p>
        </div>

        <Button
          onClick={openCreate}
          disabled={limitReached}
          leftIcon={<Plus className="h-4 w-4" />}
        >
          {limitReached ? 'Limit Reached (3/3)' : 'Add Staff'}
        </Button>
      </div>

      {loading ? (
        <Skeleton className="h-48 w-full rounded-[12px]" />
      ) : error ? (
        <ErrorState title="Could not load stall team" message={error} onRetry={loadUsers} />
      ) : (
        <div className="space-y-2.5">
          {users.map((u) => (
            <div
              key={u.user_id}
              className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] shadow-[var(--shadow-card)] p-4 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm">{u.name}</span>
                  <Badge tone={u.role === 'owner' ? 'accent' : 'info'}>{u.role}</Badge>
                  <Badge tone={u.is_active ? 'success' : 'danger'}>
                    {u.is_active ? 'Active' : 'Inactive'}
                  </Badge>
                </div>
                <p className="text-xs text-[var(--text-muted)]">{u.email}</p>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openEdit(u)}
                  leftIcon={<Edit2 className="h-3.5 w-3.5" />}
                >
                  Edit
                </Button>
                {u.role !== 'owner' && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-[#b91c1c]"
                    onClick={() => setDeleteTarget(u)}
                    leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                  >
                    Remove
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Add Stall Staff Member'}
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="stall-staff-form" loading={saving}>
              Save
            </Button>
          </>
        }
      >
        <form id="stall-staff-form" onSubmit={handleSave} className="space-y-3.5">
          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-[#fca5a5] bg-[#fef2f2] px-3 py-2 text-xs font-semibold text-[#991b1b]"
            >
              {formError}
            </div>
          )}
          <Input
            label="Full Name"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            required
          />
          <Input
            label="Email Address"
            type="email"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            required
          />
          <Input
            label={editing ? 'New Password (leave blank to keep)' : 'Password'}
            type="password"
            value={form.password}
            onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
            required={!editing}
          />
          <Select
            label="Role"
            value={form.role}
            onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
          >
            <option value="staff">Staff</option>
            <option value="manager">Manager</option>
          </Select>
          <label className="inline-flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
            />
            Account active
          </label>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title={deleteTarget ? `Remove ${deleteTarget.name}?` : 'Remove Staff'}
        message="This team member will lose access to the Stall Console."
        confirmLabel="Remove"
      />
    </div>
  )
}
