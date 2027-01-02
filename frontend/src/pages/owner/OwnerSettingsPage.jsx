import { useCallback, useEffect, useState } from 'react'
import { Copy, KeyRound, QrCode, Save, Store } from 'lucide-react'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import { ownerApi } from '../../api'
import { Button, ErrorState, Input, Select, Skeleton, Textarea } from '../../components'
import { PaymentGatewaySettingsCard } from '../../components/payments/PaymentGatewaySettingsCard'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { useAuthStore } from '../../store/authStore'
import { parseApiError } from '../../utils/apiErrors'

const CURRENCY_OPTIONS = ['INR', 'USD', 'EUR', 'GBP', 'AUD', 'CAD', 'SGD']

export function OwnerSettingsPage() {
  useDocumentTitle('Cafe Settings')
  const updateCafeStore = useAuthStore((s) => s.updateCafe)

  const [cafe, setCafe] = useState(null)
  const [form, setForm] = useState({
    name: '',
    slug: '',
    owner_name: '',
    phone: '',
    email: '',
    address: '',
    currency: 'INR',
    tax_percent: '5.00',
    is_active: true,
    online_incentive_type: 'none',
    online_incentive_value: '0',
    online_incentive_cap: '',
    prioritise_paid_orders: true,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [qrTable, setQrTable] = useState('1')

  const loadCafe = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await ownerApi.getCafe()
      const c = res.cafe
      setCafe(c)
      updateCafeStore(c)
      setForm({
        name: c.name || '',
        slug: c.slug || '',
        owner_name: c.owner_name || '',
        phone: c.phone || '',
        email: c.email || '',
        address: c.address || '',
        currency: c.currency || 'INR',
        tax_percent: c.tax_percent != null ? String(c.tax_percent) : '0',
        is_active: Boolean(c.is_active),
        online_incentive_type: c.online_incentive_type || 'none',
        online_incentive_value:
          c.online_incentive_value != null ? String(c.online_incentive_value) : '0',
        online_incentive_cap:
          c.online_incentive_cap != null ? String(c.online_incentive_cap) : '',
        prioritise_paid_orders: c.prioritise_paid_orders !== false,
      })
    } catch (err) {
      setError(parseApiError(err, 'Failed to load cafe settings').message)
    } finally {
      setLoading(false)
    }
  }, [updateCafeStore])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadCafe()
    })
    return () => {
      active = false
    }
  }, [loadCafe])

  const handleSave = async (e) => {
    e.preventDefault()
    setFormError('')
    const nextErrors = {}
    if (!form.name.trim()) nextErrors.name = 'Cafe name is required'
    if (!form.slug.trim()) nextErrors.slug = 'Slug is required'
    if (!form.owner_name.trim()) nextErrors.owner_name = 'Owner name is required'
    const taxVal = Number(form.tax_percent)
    if (Number.isNaN(taxVal) || taxVal < 0 || taxVal > 100) {
      nextErrors.tax_percent = 'Tax percent must be between 0 and 100'
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      return
    }

    setFieldErrors({})
    setSaving(true)

    try {
      const res = await ownerApi.updateCafe({
        name: form.name.trim(),
        slug: form.slug.trim(),
        owner_name: form.owner_name.trim(),
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        address: form.address.trim() || null,
        currency: form.currency,
        tax_percent: taxVal,
        is_active: Boolean(form.is_active),
        online_incentive_type: form.online_incentive_type,
        online_incentive_value: Number(form.online_incentive_value || 0),
        online_incentive_cap:
          form.online_incentive_cap.trim() !== '' ? Number(form.online_incentive_cap) : null,
        prioritise_paid_orders: Boolean(form.prioritise_paid_orders),
      })
      setCafe(res.cafe)
      updateCafeStore(res.cafe)
      toast.success('Cafe settings updated')
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to save cafe settings')
      setFormError(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSaving(false)
    }
  }

  const qrUrl = cafe
    ? `${window.location.origin}/c/${cafe.cafe_id}/menu${qrTable.trim() ? `?table=${encodeURIComponent(qrTable.trim())}` : ''}`
    : ''

  const handleCopyQr = async () => {
    try {
      await navigator.clipboard.writeText(qrUrl)
      toast.success('QR menu link copied')
    } catch {
      toast.error('Unable to copy link')
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Cafe Settings</h1>
        <p className="text-sm text-[var(--text-muted)]">
          Configure cafe profile, currency, tax percentage, and table QR menu links.
        </p>
      </div>

      {loading ? (
        <Skeleton className="h-80 w-full rounded-2xl" />
      ) : error ? (
        <ErrorState title="Could not load settings" message={error} onRetry={loadCafe} />
      ) : (
        <>
          <form
            onSubmit={handleSave}
            className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 sm:p-6 space-y-4 shadow-[var(--shadow-card)]"
            noValidate
          >
            <div className="flex items-center gap-2 pb-1">
              <Store className="h-5 w-5 text-[var(--bb-primary)]" />
              <h2 className="text-lg font-bold">Profile & Tax Configuration</h2>
            </div>

            {formError && (
              <p className="text-xs font-semibold text-[#b91c1c]" role="alert">
                {formError}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Cafe Name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                error={fieldErrors.name}
                required
              />
              <Input
                label="URL Slug"
                value={form.slug}
                onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
                error={fieldErrors.slug}
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                label="Owner Name"
                value={form.owner_name}
                onChange={(e) => setForm((f) => ({ ...f, owner_name: e.target.value }))}
                error={fieldErrors.owner_name}
                required
              />
              <Input
                label="Phone"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                error={fieldErrors.phone}
              />
              <Input
                label="Contact Email"
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                error={fieldErrors.email}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                label="Currency"
                value={form.currency}
                onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))}
                error={fieldErrors.currency}
              >
                {CURRENCY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
              <Input
                label="Tax Percent (%)"
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={form.tax_percent}
                onChange={(e) => setForm((f) => ({ ...f, tax_percent: e.target.value }))}
                error={fieldErrors.tax_percent}
              />
            </div>

            <Textarea
              label="Address"
              rows={2}
              value={form.address}
              onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              error={fieldErrors.address}
            />

            <div className="rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-bg)] p-4 space-y-3">
              <p className="text-sm font-bold">Online Payment Incentive &amp; Queue Priority</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Select
                  label="Incentive Type"
                  value={form.online_incentive_type}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, online_incentive_type: e.target.value }))
                  }
                >
                  <option value="none">None</option>
                  <option value="percent">Percent Off (%)</option>
                  <option value="flat">Flat Discount</option>
                </Select>
                <Input
                  label="Value"
                  type="number"
                  step="0.01"
                  min="0"
                  disabled={form.online_incentive_type === 'none'}
                  value={form.online_incentive_value}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, online_incentive_value: e.target.value }))
                  }
                />
                <Input
                  label="Max Cap (optional)"
                  type="number"
                  step="0.01"
                  min="0"
                  disabled={form.online_incentive_type === 'none'}
                  value={form.online_incentive_cap}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, online_incentive_cap: e.target.value }))
                  }
                />
              </div>
              <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.prioritise_paid_orders}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, prioritise_paid_orders: e.target.checked }))
                  }
                />
                Prioritise paid online orders in queue
              </label>
            </div>

            <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
                className="h-4 w-4 accent-[var(--bb-primary)]"
              />
              Cafe is active (unchecking hides the cafe from customers and blocks portal login)
            </label>

            <div className="flex justify-end pt-2">
              <Button type="submit" loading={saving} leftIcon={<Save className="h-4 w-4" />}>
                Save Cafe Settings
              </Button>
            </div>
          </form>

          <PaymentGatewaySettingsCard
            gatewayApi={ownerApi}
            cafeId={cafe?.cafe_id}
            onUpdated={() => loadCafe()}
          />

          <section className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 space-y-3 shadow-[var(--shadow-card)]">
            <div className="flex items-center gap-2">
              <QrCode className="h-5 w-5 text-[var(--bb-primary)]" />
              <h2 className="text-lg font-bold">Customer Table QR Link Builder</h2>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 items-end">
              <Input
                label="Table Number"
                value={qrTable}
                onChange={(e) => setQrTable(e.target.value)}
                containerClassName="sm:w-36"
              />
              <Input
                label="Generated Customer URL"
                value={qrUrl}
                readOnly
                containerClassName="flex-1"
              />
              <Button onClick={handleCopyQr} leftIcon={<Copy className="h-4 w-4" />}>
                Copy
              </Button>
            </div>
          </section>
        </>
      )}

      <section className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 flex items-center justify-between gap-4 shadow-[var(--shadow-card)]">
        <div>
          <h2 className="font-bold text-base">Account Password</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Change your owner login password.
          </p>
        </div>
        <Link to="/change-password">
          <Button variant="outline" leftIcon={<KeyRound className="h-4 w-4" />}>
            Change Password
          </Button>
        </Link>
      </section>
    </div>
  )
}
