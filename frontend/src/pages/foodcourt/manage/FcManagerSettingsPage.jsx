import { useCallback, useEffect, useState } from 'react'
import { KeyRound, Save, Store } from 'lucide-react'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import { foodCourtApi } from '../../../api'
import { Button, ErrorState, Input, Skeleton, Textarea } from '../../../components'
import { useDocumentTitle } from '../../../hooks/useDocumentTitle'
import { useAuthStore } from '../../../store/authStore'
import { parseApiError } from '../../../utils/apiErrors'

export function FcManagerSettingsPage() {
  useDocumentTitle('Food Court Profile')
  const updateFoodCourtStore = useAuthStore((s) => s.updateFoodCourt)

  const [form, setForm] = useState({
    name: '',
    slug: '',
    address: '',
    logo_url: '',
    contact_phone: '',
    contact_email: '',
    is_active: true,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const loadProfile = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await foodCourtApi.getProfile()
      const fc = res.food_court
      updateFoodCourtStore(fc)
      setForm({
        name: fc.name || '',
        slug: fc.slug || '',
        address: fc.address || '',
        logo_url: fc.logo_url || '',
        contact_phone: fc.contact_phone || '',
        contact_email: fc.contact_email || '',
        is_active: Boolean(fc.is_active),
      })
    } catch (err) {
      setError(parseApiError(err, 'Failed to load food court profile').message)
    } finally {
      setLoading(false)
    }
  }, [updateFoodCourtStore])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadProfile()
    })
    return () => {
      active = false
    }
  }, [loadProfile])

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await foodCourtApi.updateProfile({
        name: form.name.trim(),
        slug: form.slug.trim(),
        address: form.address.trim() || null,
        logo_url: form.logo_url.trim() || null,
        contact_phone: form.contact_phone.trim() || null,
        contact_email: form.contact_email.trim() || null,
        is_active: Boolean(form.is_active),
      })
      updateFoodCourtStore(res.food_court)
      toast.success('Food court profile saved')
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to save profile').message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Food Court Settings</h1>
        <p className="text-sm text-[var(--text-muted)]">
          Configure food court details, logo, contact information, and your account password.
        </p>
      </div>

      {loading ? (
        <Skeleton className="h-72 w-full rounded-2xl" />
      ) : error ? (
        <ErrorState title="Could not load profile" message={error} onRetry={loadProfile} />
      ) : (
        <form
          onSubmit={handleSave}
          className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-6 space-y-4 shadow-[var(--shadow-card)]"
        >
          <div className="flex items-center gap-2 pb-1">
            <Store className="h-5 w-5 text-[var(--bb-primary)]" />
            <h2 className="text-lg font-bold">Profile Details</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Food Court Name"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
            <Input
              label="URL Slug"
              value={form.slug}
              onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Contact Phone"
              value={form.contact_phone}
              onChange={(e) => setForm((f) => ({ ...f, contact_phone: e.target.value }))}
            />
            <Input
              label="Contact Email"
              type="email"
              value={form.contact_email}
              onChange={(e) => setForm((f) => ({ ...f, contact_email: e.target.value }))}
            />
          </div>

          <Input
            label="Logo URL"
            value={form.logo_url}
            onChange={(e) => setForm((f) => ({ ...f, logo_url: e.target.value }))}
          />

          <Textarea
            label="Address"
            rows={2}
            value={form.address}
            onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
          />

          <div className="flex justify-end pt-2">
            <Button type="submit" loading={saving} leftIcon={<Save className="h-4 w-4" />}>
              Save Profile
            </Button>
          </div>
        </form>
      )}

      <section className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 flex items-center justify-between gap-4 shadow-[var(--shadow-card)]">
        <div>
          <h2 className="font-bold text-base">Account Password</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Update your Food Court Manager login password.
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

