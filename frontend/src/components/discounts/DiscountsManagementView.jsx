import { useCallback, useEffect, useState } from 'react'
import { Edit2, Plus, Tag, Trash2 } from 'lucide-react'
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
import { useAuthStore } from '../../store/authStore'
import { parseApiError } from '../../utils/apiErrors'
import {
  formatCurrency,
  formatDateTime,
  fromDateTimeLocalValue,
  toDateTimeLocalValue,
} from '../../utils/formatters'

const EMPTY_DISCOUNT_FORM = {
  code: '',
  type: 'percent',
  value: '',
  min_order_amount: '0',
  max_discount: '',
  valid_from: '',
  valid_to: '',
  usage_limit: '',
  is_active: true,
}

export function DiscountsManagementView({ roleApi, canDelete = false }) {
  const cafe = useAuthStore((s) => s.cafe)
  const currency = cafe?.currency || 'INR'

  const [discounts, setDiscounts] = useState([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const limit = 25
  const [activeFilter, setActiveFilter] = useState('')

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(EMPTY_DISCOUNT_FORM)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const loadDiscounts = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = { limit, offset }
      if (activeFilter !== '') params.is_active = activeFilter
      const data = await roleApi.listDiscounts(params)
      setDiscounts(data.discounts || [])
      setTotal(data.total || 0)
    } catch (err) {
      setError(parseApiError(err, 'Failed to load discounts').message)
    } finally {
      setLoading(false)
    }
  }, [roleApi, offset, activeFilter])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadDiscounts()
    })
    return () => {
      active = false
    }
  }, [loadDiscounts])

  const openCreate = () => {
    setEditing(null)
    setForm(EMPTY_DISCOUNT_FORM)
    setFormError('')
    setFieldErrors({})
    setModalOpen(true)
  }

  const openEdit = (d) => {
    setEditing(d)
    setForm({
      code: d.code || '',
      type: d.type || 'percent',
      value: d.value != null ? String(d.value) : '',
      min_order_amount: d.min_order_amount != null ? String(d.min_order_amount) : '0',
      max_discount: d.max_discount != null ? String(d.max_discount) : '',
      valid_from: toDateTimeLocalValue(d.valid_from),
      valid_to: toDateTimeLocalValue(d.valid_to),
      usage_limit: d.usage_limit != null ? String(d.usage_limit) : '',
      is_active: Boolean(d.is_active),
    })
    setFormError('')
    setFieldErrors({})
    setModalOpen(true)
  }

  const handleSave = async (e) => {
    e.preventDefault()
    setFormError('')
    const nextErrors = {}
    if (!form.code.trim()) nextErrors.code = 'Promo code is required'
    if (!form.value || Number(form.value) <= 0) nextErrors.value = 'Discount value must be > 0'
    if (form.type === 'percent' && Number(form.value) > 100) {
      nextErrors.value = 'Percentage cannot exceed 100'
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      return
    }

    setFieldErrors({})
    setSaving(true)

    try {
      const payload = {
        code: form.code.trim().toUpperCase(),
        type: form.type,
        value: Number(form.value),
        min_order_amount: Number(form.min_order_amount || 0),
        max_discount: form.max_discount === '' ? null : Number(form.max_discount),
        valid_from: fromDateTimeLocalValue(form.valid_from),
        valid_to: fromDateTimeLocalValue(form.valid_to),
        usage_limit: form.usage_limit === '' ? null : Number(form.usage_limit),
        is_active: Boolean(form.is_active),
      }
      if (editing) {
        await roleApi.updateDiscount(editing.discount_id, payload)
        toast.success('Discount updated')
      } else {
        await roleApi.createDiscount(payload)
        toast.success('Discount created')
      }
      setModalOpen(false)
      await loadDiscounts()
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to save discount')
      setFormError(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget || !canDelete) return
    setDeleting(true)
    try {
      await roleApi.deleteDiscount(deleteTarget.discount_id)
      toast.success('Discount deleted')
      setDeleteTarget(null)
      await loadDiscounts()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to delete discount').message)
    } finally {
      setDeleting(false)
    }
  }

  const columns = [
    {
      key: 'code',
      header: 'Code',
      render: (d) => (
        <div>
          <span className="font-mono font-bold text-sm text-[#9c4a11] dark:text-[#fdba74]">
            {d.code}
          </span>
          <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">
            {d.type === 'percent'
              ? `${d.value}% off${d.max_discount != null ? ` (max ${formatCurrency(d.max_discount, currency)})` : ''}`
              : `${formatCurrency(d.value, currency)} flat off`}
          </p>
        </div>
      ),
    },
    {
      key: 'min_order_amount',
      header: 'Min Order',
      render: (d) => formatCurrency(d.min_order_amount, currency),
    },
    {
      key: 'usage',
      header: 'Usage',
      render: (d) =>
        d.usage_limit != null ? `${d.used_count} / ${d.usage_limit}` : `${d.used_count} / ∞`,
    },
    {
      key: 'validity',
      header: 'Validity Window',
      render: (d) => (
        <div className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">
          <p>From: {d.valid_from ? formatDateTime(d.valid_from) : 'Immediate'}</p>
          <p>To: {d.valid_to ? formatDateTime(d.valid_to) : 'No expiry'}</p>
        </div>
      ),
    },
    {
      key: 'is_active',
      header: 'Status',
      render: (d) => (
        <Badge tone={d.is_active ? 'success' : 'neutral'}>
          {d.is_active ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'text-right',
      cellClassName: 'text-right',
      render: (d) => (
        <div className="inline-flex items-center gap-1">
          <Button
            variant="outline"
            size="sm"
            onClick={(e) => {
              e.stopPropagation()
              openEdit(d)
            }}
            leftIcon={<Edit2 className="h-3.5 w-3.5" />}
          >
            Edit
          </Button>
          {canDelete && (
            <Button
              variant="ghost"
              size="icon"
              onClick={(e) => {
                e.stopPropagation()
                setDeleteTarget(d)
              }}
              aria-label={`Delete discount ${d.code}`}
              className="text-[#b91c1c] dark:text-[#fca5a5]"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Promo Discounts</h1>
          <p className="text-sm text-[#6d472c] dark:text-[#d6c2b0]">
            {canDelete
              ? 'Create, edit, activate, or delete promo codes.'
              : 'Create, inspect, and update promo codes (deletion is restricted to owners).'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Select
            value={activeFilter}
            onChange={(e) => {
              setOffset(0)
              setActiveFilter(e.target.value)
            }}
            aria-label="Filter discounts by status"
          >
            <option value="">All Discounts</option>
            <option value="true">Active Only</option>
            <option value="false">Inactive Only</option>
          </Select>

          <Button onClick={openCreate} leftIcon={<Plus className="h-4 w-4" />}>
            New Discount
          </Button>
        </div>
      </div>

      {error ? (
        <ErrorState title="Could not load discounts" message={error} onRetry={loadDiscounts} />
      ) : (
        <Table
          columns={columns}
          rows={discounts}
          rowKey={(d) => d.discount_id}
          loading={loading}
          pagination={{ total, limit, offset, onPageChange: setOffset }}
          emptyState={
            <EmptyState
              icon={Tag}
              title="No discounts configured"
              description="Create a percentage or flat promo code for customer checkout."
              action={<Button onClick={openCreate}>Create Discount</Button>}
            />
          }
        />
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Discount ${editing.code}` : 'Create Promo Discount'}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="discount-form" loading={saving}>
              {editing ? 'Save Changes' : 'Create Discount'}
            </Button>
          </>
        }
      >
        <form id="discount-form" onSubmit={handleSave} className="space-y-4">
          {formError && (
            <p className="text-xs font-semibold text-[#b91c1c]" role="alert">
              {formError}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input
              label="Code"
              value={form.code}
              onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
              placeholder="WELCOME10"
              error={fieldErrors.code}
              required
            />
            <Select
              label="Type"
              value={form.type}
              onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
              error={fieldErrors.type}
            >
              <option value="percent">Percent (%)</option>
              <option value="flat">Flat Amount</option>
            </Select>
            <Input
              label="Value"
              type="number"
              step="0.01"
              min="0.01"
              value={form.value}
              onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))}
              error={fieldErrors.value}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input
              label="Min Order Amount"
              type="number"
              step="0.01"
              min="0"
              value={form.min_order_amount}
              onChange={(e) => setForm((f) => ({ ...f, min_order_amount: e.target.value }))}
              error={fieldErrors.min_order_amount}
            />
            <Input
              label="Max Discount Cap (optional)"
              type="number"
              step="0.01"
              min="0"
              value={form.max_discount}
              onChange={(e) => setForm((f) => ({ ...f, max_discount: e.target.value }))}
              error={fieldErrors.max_discount}
            />
            <Input
              label="Usage Limit (optional)"
              type="number"
              min="1"
              value={form.usage_limit}
              onChange={(e) => setForm((f) => ({ ...f, usage_limit: e.target.value }))}
              error={fieldErrors.usage_limit}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Valid From (optional)"
              type="datetime-local"
              value={form.valid_from}
              onChange={(e) => setForm((f) => ({ ...f, valid_from: e.target.value }))}
              error={fieldErrors.valid_from}
            />
            <Input
              label="Valid To (optional)"
              type="datetime-local"
              value={form.valid_to}
              onChange={(e) => setForm((f) => ({ ...f, valid_to: e.target.value }))}
              error={fieldErrors.valid_to}
            />
          </div>

          <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
              className="h-4 w-4 accent-[#9c4a11]"
            />
            Discount is active
          </label>
        </form>
      </Modal>

      {canDelete && (
        <ConfirmDialog
          open={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleDelete}
          loading={deleting}
          title={`Delete discount "${deleteTarget?.code}"?`}
          message="Customers will no longer be able to apply this promo code. Existing orders keep their snapshots."
          confirmLabel="Delete Discount"
        />
      )}
    </div>
  )
}
