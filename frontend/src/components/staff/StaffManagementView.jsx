import { useCallback, useEffect, useMemo, useState } from 'react'
import { Edit2, Plus, Search, ShieldAlert, Trash2, Users } from 'lucide-react'
import toast from 'react-hot-toast'
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Select,
  Table,
} from '../index'
import { managerApi, ownerApi } from '../../api'
import { useDebounce } from '../../hooks/useDebounce'
import { parseApiError } from '../../utils/apiErrors'
import { formatDateTime } from '../../utils/formatters'

const EMPTY_STAFF_FORM = {
  name: '',
  email: '',
  password: '',
  role: 'staff',
  is_active: true,
}

export function StaffManagementView({ mode = 'manager' }) {
  const isOwnerMode = mode === 'owner'
  const roleApi = isOwnerMode ? ownerApi : managerApi

  const [users, setUsers] = useState([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const limit = 25

  const [roleFilter, setRoleFilter] = useState('')
  const [activeFilter, setActiveFilter] = useState('')
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search, 300)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyUserId, setBusyUserId] = useState(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(EMPTY_STAFF_FORM)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const loadStaff = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = { limit, offset }
      if (roleFilter) params.role = roleFilter
      if (activeFilter !== '') params.is_active = activeFilter
      if (debouncedSearch.trim()) params.search = debouncedSearch.trim()

      const data = await roleApi.listStaff(params)
      setUsers(data.users || [])
      setTotal(data.total || 0)
    } catch (err) {
      setError(parseApiError(err, 'Failed to load staff roster').message)
    } finally {
      setLoading(false)
    }
  }, [roleApi, offset, roleFilter, activeFilter, debouncedSearch])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadStaff()
    })
    return () => {
      active = false
    }
  }, [loadStaff])

  const activeOwnersCount = useMemo(
    () => users.filter((u) => u.role === 'owner' && u.is_active).length,
    [users],
  )

  const isProtectedLastOwner = (user) =>
    user.role === 'owner' && user.is_active && activeOwnersCount <= 1

  const handleManagerToggleStaffActive = async (user) => {
    setBusyUserId(user.user_id)
    try {
      await managerApi.toggleStaffActive(user.user_id, { is_active: !user.is_active })
      toast.success(`${user.name} ${!user.is_active ? 'activated' : 'deactivated'}`)
      await loadStaff()
    } catch (err) {
      toast.error(parseApiError(err, 'Unable to update staff status').message)
    } finally {
      setBusyUserId(null)
    }
  }

  const openCreate = () => {
    setEditing(null)
    setForm(EMPTY_STAFF_FORM)
    setFormError('')
    setFieldErrors({})
    setModalOpen(true)
  }

  const openEdit = (user) => {
    setEditing(user)
    setForm({
      name: user.name || '',
      email: user.email || '',
      password: '',
      role: user.role || 'staff',
      is_active: Boolean(user.is_active),
    })
    setFormError('')
    setFieldErrors({})
    setModalOpen(true)
  }

  const handleSaveOwnerUser = async (e) => {
    e.preventDefault()
    setFormError('')
    const nextErrors = {}
    if (!form.name.trim()) nextErrors.name = 'Name is required'
    if (!form.email.trim()) nextErrors.email = 'Email is required'
    if (!editing && (!form.password || form.password.length < 6)) {
      nextErrors.password = 'Password must be at least 6 characters'
    }
    if (editing && form.password && form.password.length < 6) {
      nextErrors.password = 'New password must be at least 6 characters'
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      return
    }

    setFieldErrors({})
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
        await ownerApi.updateStaff(editing.user_id, payload)
        toast.success('Team member updated')
      } else {
        await ownerApi.createStaff({
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
          role: form.role,
          is_active: Boolean(form.is_active),
        })
        toast.success('Team member created')
      }
      setModalOpen(false)
      await loadStaff()
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to save user')
      setFormError(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteUser = async () => {
    if (!deleteTarget || !isOwnerMode) return
    setDeleting(true)
    try {
      await ownerApi.deleteStaff(deleteTarget.user_id)
      toast.success('Team member removed')
      setDeleteTarget(null)
      await loadStaff()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to remove user').message)
    } finally {
      setDeleting(false)
    }
  }

  const columns = [
    {
      key: 'name',
      header: 'Team Member',
      render: (u) => (
        <div>
          <p className="font-bold">{u.name}</p>
          <p className="text-xs text-[var(--text-muted)]">{u.email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (u) => (
        <Badge tone={u.role === 'owner' ? 'accent' : u.role === 'manager' ? 'info' : 'neutral'}>
          {u.role}
        </Badge>
      ),
    },
    {
      key: 'is_active',
      header: 'Status',
      render: (u) => (
        <Badge tone={u.is_active ? 'success' : 'danger'} dot>
          {u.is_active ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    {
      key: 'created_at',
      header: 'Joined',
      render: (u) => (
        <span className="text-xs text-[var(--text-muted)]">
          {formatDateTime(u.created_at)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'text-right',
      cellClassName: 'text-right',
      render: (u) => {
        if (!isOwnerMode) {
          if (u.role !== 'staff') {
            return (
              <span className="text-xs text-[var(--text-muted)]">
                Owner managed
              </span>
            )
          }
          return (
            <Button
              variant={u.is_active ? 'outline' : 'success'}
              size="sm"
              loading={busyUserId === u.user_id}
              onClick={() => handleManagerToggleStaffActive(u)}
            >
              {u.is_active ? 'Deactivate' : 'Activate'}
            </Button>
          )
        }

        const lastOwner = isProtectedLastOwner(u)
        return (
          <div className="inline-flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => openEdit(u)}
              leftIcon={<Edit2 className="h-3.5 w-3.5" />}
            >
              Edit
            </Button>
            <Button
              variant="ghost"
              size="icon"
              disabled={lastOwner}
              title={
                lastOwner
                  ? 'Last active owner cannot be deleted'
                  : `Delete ${u.name}`
              }
              aria-label={`Delete ${u.name}`}
              onClick={() => setDeleteTarget(u)}
              className="text-[#b91c1c] dark:text-[#fca5a5]"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        )
      },
    },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {isOwnerMode ? 'Staff & Role Management' : 'Staff Roster'}
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            {isOwnerMode
              ? 'Create, edit, activate, or remove owners, managers, and kitchen staff.'
              : 'Read-only directory with activate/deactivate controls for staff accounts.'}
          </p>
        </div>

        {isOwnerMode && (
          <Button onClick={openCreate} leftIcon={<Plus className="h-4 w-4" />}>
            Add Team Member
          </Button>
        )}
      </div>

      <div className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] shadow-[var(--shadow-card)] p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search
            className="h-4 w-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setOffset(0)
              setSearch(e.target.value)
            }}
            placeholder="Search by name or email..."
            aria-label="Search staff"
            className="w-full rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-bg)] text-[var(--text-primary)] pl-10 pr-4 py-2 text-sm min-h-[42px] focus:border-[var(--bb-primary)] focus:outline-none"
          />
        </div>
        <Select
          value={roleFilter}
          onChange={(e) => {
            setOffset(0)
            setRoleFilter(e.target.value)
          }}
          aria-label="Filter by role"
        >
          <option value="">All Roles</option>
          <option value="owner">Owner</option>
          <option value="manager">Manager</option>
          <option value="staff">Staff</option>
        </Select>
        <Select
          value={activeFilter}
          onChange={(e) => {
            setOffset(0)
            setActiveFilter(e.target.value)
          }}
          aria-label="Filter by status"
        >
          <option value="">All Statuses</option>
          <option value="true">Active Only</option>
          <option value="false">Inactive Only</option>
        </Select>
      </div>

      {error ? (
        <ErrorState title="Could not load staff" message={error} onRetry={loadStaff} />
      ) : (
        <Table
          columns={columns}
          rows={users}
          rowKey={(u) => u.user_id}
          loading={loading}
          pagination={{ total, limit, offset, onPageChange: setOffset }}
          emptyState={
            <EmptyState
              icon={Users}
              title="No matching team members"
              description="Adjust your search or role filters."
            />
          }
        />
      )}

      {isOwnerMode && (
        <>
          <Modal
            open={modalOpen}
            onClose={() => setModalOpen(false)}
            title={editing ? `Edit ${editing.name}` : 'Add Team Member'}
            size="md"
            footer={
              <>
                <Button variant="ghost" onClick={() => setModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" form="owner-staff-form" loading={saving}>
                  {editing ? 'Save Changes' : 'Create User'}
                </Button>
              </>
            }
          >
            <form id="owner-staff-form" onSubmit={handleSaveOwnerUser} className="space-y-4">
              {formError && (
                <p className="text-xs font-semibold text-[#b91c1c]" role="alert">
                  {formError}
                </p>
              )}

              {editing && isProtectedLastOwner(editing) && (
                <div className="flex items-start gap-2 rounded-xl border border-[#fcd34d] bg-[#fefce8] dark:border-[#78350f] dark:bg-[#2d210b] p-3 text-xs text-[#92400e] dark:text-[#fcd34d]">
                  <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>
                    This is the last active owner. Role demotion and deactivation are blocked.
                  </span>
                </div>
              )}

              <Input
                label="Full Name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                error={fieldErrors.name}
                required
              />
              <Input
                label="Email Address"
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                error={fieldErrors.email}
                required
              />
              <Input
                label={editing ? 'New Password (leave blank to keep current)' : 'Password'}
                type="password"
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                placeholder="Minimum 6 characters"
                error={fieldErrors.password}
                required={!editing}
              />

              <Select
                label="Role"
                value={form.role}
                disabled={Boolean(editing && isProtectedLastOwner(editing))}
                onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
                error={fieldErrors.role}
              >
                <option value="staff">Staff (Kitchen)</option>
                <option value="manager">Manager</option>
                <option value="owner">Owner</option>
              </Select>

              <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  disabled={Boolean(editing && isProtectedLastOwner(editing))}
                  onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
                  className="h-4 w-4 accent-[var(--bb-primary)]"
                />
                Account is active
              </label>
            </form>
          </Modal>

          <ConfirmDialog
            open={Boolean(deleteTarget)}
            onClose={() => setDeleteTarget(null)}
            onConfirm={handleDeleteUser}
            loading={deleting}
            title={`Remove ${deleteTarget?.name}?`}
            message="This permanently deletes the user account from this cafe."
            confirmLabel="Delete User"
          />
        </>
      )}
    </div>
  )
}
