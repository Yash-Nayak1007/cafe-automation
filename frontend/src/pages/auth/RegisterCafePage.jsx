import { useState } from 'react'
import { ArrowRight, Coffee, Store } from 'lucide-react'
import toast from 'react-hot-toast'
import { Link, useNavigate } from 'react-router-dom'
import { authApi } from '../../api'
import { Button, Input, Select, Textarea, ThemeToggle } from '../../components'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { useAuthStore } from '../../store/authStore'
import { parseApiError } from '../../utils/apiErrors'

const CURRENCY_OPTIONS = ['INR', 'USD', 'EUR', 'GBP', 'AUD', 'CAD', 'SGD']

export function RegisterCafePage() {
  useDocumentTitle('Register Cafe')
  const navigate = useNavigate()
  const loginToPortal = useAuthStore((s) => s.loginToPortal)

  const [form, setForm] = useState({
    cafe_name: '',
    slug: '',
    owner_name: '',
    email: '',
    password: '',
    phone: '',
    cafe_email: '',
    address: '',
    currency: 'INR',
    tax_percent: '5.00',
  })
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setFormError('')

    const nextErrors = {}
    if (!form.cafe_name.trim()) nextErrors.cafe_name = 'Cafe name is required'
    if (!form.owner_name.trim()) nextErrors.owner_name = 'Owner name is required'
    if (!form.email.trim()) nextErrors.email = 'Owner login email is required'
    if (!form.password || form.password.length < 6) {
      nextErrors.password = 'Password must be at least 6 characters'
    }
    const taxNum = Number(form.tax_percent)
    if (Number.isNaN(taxNum) || taxNum < 0 || taxNum > 100) {
      nextErrors.tax_percent = 'Tax percent must be between 0 and 100'
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      return
    }

    setFieldErrors({})
    setSubmitting(true)

    try {
      const payload = {
        cafe_name: form.cafe_name.trim(),
        owner_name: form.owner_name.trim(),
        email: form.email.trim(),
        password: form.password,
        currency: form.currency,
        tax_percent: Number(form.tax_percent || 0),
      }
      if (form.slug.trim()) payload.slug = form.slug.trim()
      if (form.phone.trim()) payload.phone = form.phone.trim()
      if (form.cafe_email.trim()) payload.cafe_email = form.cafe_email.trim()
      if (form.address.trim()) payload.address = form.address.trim()

      const data = await authApi.registerCafe(payload)
      if (data.pending_approval) {
        toast.success(data.message || 'Cafe registered and awaiting admin approval.')
        navigate('/owner/login', { replace: true })
        return
      }
      loginToPortal('owner', {
        token: data.access_token,
        user: data.user,
        cafe: data.cafe,
      })
      toast.success(`Cafe "${data.cafe?.name}" registered!`)
      navigate('/owner', { replace: true })
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to register cafe')
      setFormError(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#fcf9f4] dark:bg-[#16100c] text-[#27160c] dark:text-[#f6efe4]">
      <header className="flex items-center justify-between px-6 py-4 max-w-6xl w-full mx-auto">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#9c4a11] text-white">
            <Coffee className="h-5 w-5" aria-hidden="true" />
          </div>
          <span className="font-bold text-lg">Cafe Automation</span>
        </Link>
        <div className="flex items-center gap-3">
          <Link
            to="/login"
            className="text-sm font-semibold text-[#6d472c] hover:text-[#9c4a11] dark:text-[#d6c2b0]"
          >
            Sign In
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-2xl rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-6 sm:p-8 shadow-lg">
          <div className="mb-6">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#f6efe4] dark:bg-[#2d2119] px-3 py-1 text-xs font-semibold text-[#9c4a11] dark:text-[#fdba74]">
              <Store className="h-3.5 w-3.5" aria-hidden="true" />
              New Cafe Onboarding
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight">Register your cafe</h1>
            <p className="mt-1 text-sm text-[#6d472c] dark:text-[#d6c2b0]">
              Creates your multi-tenant cafe profile and primary owner account.
            </p>
          </div>

          {formError && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-[#fca5a5] bg-[#fef2f2] dark:border-[#7f1d1d] dark:bg-[#3c1518] px-4 py-3 text-sm font-medium text-[#991b1b] dark:text-[#fca5a5]"
            >
              {formError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Cafe Name"
                value={form.cafe_name}
                onChange={(e) => updateField('cafe_name', e.target.value)}
                placeholder="e.g. Artisan Roastery"
                error={fieldErrors.cafe_name}
                required
              />
              <Input
                label="URL Slug (optional)"
                value={form.slug}
                onChange={(e) => updateField('slug', e.target.value)}
                placeholder="auto-generated if blank"
                error={fieldErrors.slug}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Owner Full Name"
                value={form.owner_name}
                onChange={(e) => updateField('owner_name', e.target.value)}
                placeholder="Your full name"
                error={fieldErrors.owner_name}
                required
              />
              <Input
                label="Owner Login Email"
                type="email"
                value={form.email}
                onChange={(e) => updateField('email', e.target.value)}
                placeholder="owner@yourcafe.com"
                error={fieldErrors.email}
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Password"
                type="password"
                value={form.password}
                onChange={(e) => updateField('password', e.target.value)}
                placeholder="Minimum 6 characters"
                error={fieldErrors.password}
                required
              />
              <Input
                label="Phone (optional)"
                value={form.phone}
                onChange={(e) => updateField('phone', e.target.value)}
                placeholder="+91-9876543210"
                error={fieldErrors.phone}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                label="Cafe Contact Email"
                type="email"
                value={form.cafe_email}
                onChange={(e) => updateField('cafe_email', e.target.value)}
                placeholder="Defaults to owner email"
                error={fieldErrors.cafe_email}
              />
              <Select
                label="Currency"
                value={form.currency}
                onChange={(e) => updateField('currency', e.target.value)}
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
                onChange={(e) => updateField('tax_percent', e.target.value)}
                error={fieldErrors.tax_percent}
              />
            </div>

            <Textarea
              label="Cafe Address (optional)"
              rows={2}
              value={form.address}
              onChange={(e) => updateField('address', e.target.value)}
              placeholder="Street, neighborhood, city"
              error={fieldErrors.address}
            />

            <Button
              type="submit"
              loading={submitting}
              size="lg"
              className="w-full"
              rightIcon={<ArrowRight className="h-4 w-4" />}
            >
              Create Cafe & Start Managing
            </Button>
          </form>

          <div className="mt-6 pt-5 border-t border-[#e5d5c1] dark:border-[#433227] text-center">
            <p className="text-sm text-[#6d472c] dark:text-[#d6c2b0]">
              Already have a cafe account?{' '}
              <Link
                to="/login"
                className="font-bold text-[#9c4a11] hover:underline dark:text-[#fdba74]"
              >
                Sign in
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  )
}
