import { useCallback, useEffect, useState } from 'react'
import { Download, Edit2, Plus, Store, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { foodCourtApi } from '../../../api'
import { downloadBlob } from '../../../utils/fileDownload'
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
} from '../../../components'
import { useDocumentTitle } from '../../../hooks/useDocumentTitle'
import { parseApiError } from '../../../utils/apiErrors'

export function FcManagerStallsPage() {
  useDocumentTitle('Food Court Stalls')

  const [stalls, setStalls] = useState([])
  const [availableCafes, setAvailableCafes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [assignOpen, setAssignOpen] = useState(false)
  const [assignForm, setAssignForm] = useState({
    cafe_id: '',
    cuisine: '',
    logo_url: '',
    is_open: true,
  })
  const [assigning, setAssigning] = useState(false)

  const [editingStall, setEditingStall] = useState(null)
  const [editForm, setEditForm] = useState({ cuisine: '', logo_url: '', is_open: true })
  const [savingEdit, setSavingEdit] = useState(false)

  const [removeTarget, setRemoveTarget] = useState(null)
  const [removing, setRemoving] = useState(false)

  const loadStalls = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await foodCourtApi.listStalls({ include_unassigned: true })
      setStalls(data.stalls || [])
      setAvailableCafes(data.available_cafes || [])
    } catch (err) {
      setError(parseApiError(err, 'Failed to load food court stalls').message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadStalls()
    })
    return () => {
      active = false
    }
  }, [loadStalls])

  const handleAssign = async (e) => {
    e.preventDefault()
    if (!assignForm.cafe_id) {
      toast.error('Select a cafe to assign')
      return
    }
    setAssigning(true)
    try {
      await foodCourtApi.assignStall({
        cafe_id: Number(assignForm.cafe_id),
        cuisine: assignForm.cuisine.trim() || null,
        logo_url: assignForm.logo_url.trim() || null,
        is_open: Boolean(assignForm.is_open),
      })
      toast.success('Stall added to food court')
      setAssignOpen(false)
      setAssignForm({ cafe_id: '', cuisine: '', logo_url: '', is_open: true })
      await loadStalls()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to assign stall').message)
    } finally {
      setAssigning(false)
    }
  }

  const handleDownloadStallQr = async (stall) => {
    try {
      const blob = await foodCourtApi.downloadStallQrPngBlob(stall.cafe_id)
      downloadBlob(blob, `stall-${stall.cafe_id}-qr.png`)
      toast.success(`Downloaded ${stall.name} QR PNG`)
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to download stall QR').message)
    }
  }

  const openEdit = (stall) => {
    setEditingStall(stall)
    setEditForm({
      cuisine: stall.cuisine || '',
      logo_url: stall.logo_url || '',
      is_open: stall.is_open !== false,
    })
  }

  const handleSaveEdit = async (e) => {
    e.preventDefault()
    if (!editingStall) return
    setSavingEdit(true)
    try {
      await foodCourtApi.updateStall(editingStall.cafe_id, {
        cuisine: editForm.cuisine.trim() || null,
        logo_url: editForm.logo_url.trim() || null,
        is_open: Boolean(editForm.is_open),
      })
      toast.success('Stall updated')
      setEditingStall(null)
      await loadStalls()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to update stall').message)
    } finally {
      setSavingEdit(false)
    }
  }

  const handleRemove = async () => {
    if (!removeTarget) return
    setRemoving(true)
    try {
      await foodCourtApi.unassignStall(removeTarget.cafe_id)
      toast.success(`${removeTarget.name} removed from food court`)
      setRemoveTarget(null)
      await loadStalls()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to remove stall').message)
    } finally {
      setRemoving(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Stalls Directory</h1>
          <p className="text-sm text-[var(--text-muted)]">
            Manage participating kitchens, cuisine tags, logos, and open/closed status.
          </p>
        </div>

        <Button onClick={() => setAssignOpen(true)} leftIcon={<Plus className="h-4 w-4" />}>
          Assign Existing Cafe
        </Button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, idx) => (
            <Skeleton key={idx} className="h-48 w-full rounded-2xl" />
          ))}
        </div>
      ) : error ? (
        <ErrorState title="Could not load stalls" message={error} onRetry={loadStalls} />
      ) : stalls.length === 0 ? (
        <EmptyState
          icon={Store}
          title="No stalls assigned yet"
          description="Assign existing cafes to bring them into this food court."
          action={
            <Button onClick={() => setAssignOpen(true)} leftIcon={<Plus className="h-4 w-4" />}>
              Assign Stall
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {stalls.map((stall) => (
            <article
              key={stall.cafe_id}
              className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 flex flex-col justify-between gap-4 shadow-[var(--shadow-card)]"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    {stall.logo_url ? (
                      <img
                        src={stall.logo_url}
                        alt={stall.name}
                        className="h-11 w-11 rounded-[10px] object-cover border border-[var(--surface-border)]"
                      />
                    ) : (
                      <div className="flex h-11 w-11 items-center justify-center rounded-[10px] bg-[var(--bb-primary-soft)] text-[var(--bb-primary)] shrink-0">
                        <Store className="h-5 w-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <h2 className="font-bold text-base truncate">{stall.name}</h2>
                      <p className="text-xs text-[var(--text-muted)] truncate">
                        {stall.cuisine || 'General Cafe'}
                      </p>
                    </div>
                  </div>
                  <Badge tone={stall.is_open ? 'success' : 'danger'} dot>
                    {stall.is_open ? 'Open' : 'Closed'}
                  </Badge>
                </div>

                <div className="text-xs text-[var(--text-muted)] space-y-1">
                  <p>
                    Owner: <span className="font-semibold">{stall.owner_name}</span>
                  </p>
                  <p>
                    Token Prefix:{' '}
                    <span className="font-mono font-bold">{stall.token_prefix || 'A'}</span> •{' '}
                    Tax: <span className="font-semibold">{stall.tax_percent}%</span> • Currency:{' '}
                    <span className="font-semibold">{stall.currency}</span>
                  </p>
                  <p>
                    Account Status:{' '}
                    <Badge tone={stall.status === 'active' ? 'success' : 'warning'}>
                      {stall.status}
                    </Badge>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-[var(--surface-border)]">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleDownloadStallQr(stall)}
                  leftIcon={<Download className="h-3.5 w-3.5" />}
                >
                  QR PNG
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openEdit(stall)}
                  leftIcon={<Edit2 className="h-3.5 w-3.5" />}
                >
                  Edit Stall
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${stall.name}`}
                  onClick={() => setRemoveTarget(stall)}
                  className="text-[#b91c1c] dark:text-[#fca5a5]"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="Assign Cafe as Food Court Stall"
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAssignOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="assign-stall-form" loading={assigning}>
              Add Stall
            </Button>
          </>
        }
      >
        <form id="assign-stall-form" onSubmit={handleAssign} className="space-y-4">
          <Select
            label="Select Available Cafe"
            value={assignForm.cafe_id}
            onChange={(e) => setAssignForm((f) => ({ ...f, cafe_id: e.target.value }))}
            required
          >
            <option value="">Choose an unassigned cafe...</option>
            {availableCafes.map((c) => (
              <option key={c.cafe_id} value={c.cafe_id}>
                {c.name} (#{c.cafe_id})
              </option>
            ))}
          </Select>
          <Input
            label="Cuisine Tag"
            placeholder="e.g. South Indian, Artisan Coffee, Burgers"
            value={assignForm.cuisine}
            onChange={(e) => setAssignForm((f) => ({ ...f, cuisine: e.target.value }))}
          />
          <Input
            label="Logo URL (optional)"
            placeholder="https://..."
            value={assignForm.logo_url}
            onChange={(e) => setAssignForm((f) => ({ ...f, logo_url: e.target.value }))}
          />
          <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={assignForm.is_open}
              onChange={(e) => setAssignForm((f) => ({ ...f, is_open: e.target.checked }))}
              className="h-4 w-4 accent-[var(--bb-primary)]"
            />
            Stall is currently open for orders
          </label>
        </form>
      </Modal>

      <Modal
        open={Boolean(editingStall)}
        onClose={() => setEditingStall(null)}
        title={editingStall ? `Edit ${editingStall.name}` : 'Edit Stall'}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditingStall(null)}>
              Cancel
            </Button>
            <Button type="submit" form="edit-stall-form" loading={savingEdit}>
              Save Changes
            </Button>
          </>
        }
      >
        <form id="edit-stall-form" onSubmit={handleSaveEdit} className="space-y-4">
          <Input
            label="Cuisine Tag"
            value={editForm.cuisine}
            onChange={(e) => setEditForm((f) => ({ ...f, cuisine: e.target.value }))}
          />
          <Input
            label="Logo URL"
            value={editForm.logo_url}
            onChange={(e) => setEditForm((f) => ({ ...f, logo_url: e.target.value }))}
          />
          <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={editForm.is_open}
              onChange={(e) => setEditForm((f) => ({ ...f, is_open: e.target.checked }))}
              className="h-4 w-4 accent-[var(--bb-primary)]"
            />
            Stall is open for orders
          </label>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        onConfirm={handleRemove}
        loading={removing}
        title={removeTarget ? `Remove ${removeTarget.name}?` : 'Remove Stall'}
        message="This unlinks the cafe from the food court without deleting its menu or order history."
        confirmLabel="Remove Stall"
      />
    </div>
  )
}

