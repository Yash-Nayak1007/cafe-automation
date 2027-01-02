import { useCallback, useEffect, useState } from 'react'
import {
  CheckCircle2,
  Copy,
  CreditCard,
  PowerOff,
  Save,
  ShieldCheck,
  Webhook,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { API_BASE_URL } from '../../api/client'
import { Badge, Button, ErrorState, Input, Skeleton } from '../index'
import { parseApiError } from '../../utils/apiErrors'
import { formatDateTime } from '../../utils/formatters'

export function PaymentGatewaySettingsCard({ gatewayApi, cafeId, onUpdated }) {
  const [gateway, setGateway] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [keyId, setKeyId] = useState('')
  const [keySecret, setKeySecret] = useState('')
  const [webhookSecret, setWebhookSecret] = useState('')
  const [isEnabled, setIsEnabled] = useState(true)

  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [disabling, setDisabling] = useState(false)

  const loadGateway = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await gatewayApi.getPaymentGateway()
      const gw = res.gateway || null
      setGateway(gw)
      setIsEnabled(gw?.gateway_id ? Boolean(gw.is_enabled) : true)
    } catch (err) {
      setError(parseApiError(err, 'Failed to load payment account').message)
    } finally {
      setLoading(false)
    }
  }, [gatewayApi])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadGateway()
    })
    return () => {
      active = false
    }
  }, [loadGateway])

  const resolvedCafeId = gateway?.cafe_id || cafeId
  const webhookUrl =
    gateway?.webhook_url ||
    (resolvedCafeId
      ? `${API_BASE_URL.replace(/\/+$/, '')}/customer/payments/razorpay/webhook/${resolvedCafeId}`
      : '')

  const handleSave = async (e) => {
    e.preventDefault()
    if (!keyId.trim()) {
      toast.error('Enter your Razorpay Key ID (e.g. rzp_live_... or rzp_test_...)')
      return
    }
    if (!gateway?.gateway_id && !keySecret.trim()) {
      toast.error('Enter your Razorpay Key Secret')
      return
    }

    setSaving(true)
    try {
      const payload = {
        key_id: keyId.trim(),
        is_enabled: Boolean(isEnabled),
      }
      if (keySecret.trim()) {
        payload.key_secret = keySecret.trim()
      }
      if (webhookSecret.trim()) {
        payload.webhook_secret = webhookSecret.trim()
      }
      const res = await gatewayApi.savePaymentGateway(payload)
      setGateway(res.gateway)
      setKeySecret('')
      setWebhookSecret('')
      toast.success('Payment account saved. Click "Test & Verify" to activate online payments.')
      onUpdated?.(res.gateway)
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to save payment account').message)
    } finally {
      setSaving(false)
    }
  }

  const handleTest = async () => {
    setTesting(true)
    try {
      const res = await gatewayApi.testPaymentGateway()
      setGateway(res.gateway)
      setIsEnabled(Boolean(res.gateway?.is_enabled))
      toast.success('Razorpay keys verified! Online payments are now live for your customers.')
      onUpdated?.(res.gateway)
    } catch (err) {
      toast.error(parseApiError(err, 'Razorpay key verification failed').message)
      await loadGateway()
    } finally {
      setTesting(false)
    }
  }

  const handleDisable = async () => {
    setDisabling(true)
    try {
      const res = await gatewayApi.disablePaymentGateway()
      setGateway(res.gateway)
      setIsEnabled(false)
      toast.success('Online payments disabled. Customers will use Pay at Counter.')
      onUpdated?.(res.gateway)
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to disable online payments').message)
    } finally {
      setDisabling(false)
    }
  }

  const handleCopyWebhook = async () => {
    if (!webhookUrl) return
    try {
      await navigator.clipboard.writeText(webhookUrl)
      toast.success('Webhook URL copied')
    } catch {
      toast.error('Unable to copy webhook URL')
    }
  }

  const statusBadge = gateway?.configured ? (
    <Badge tone="success" dot>
      Verified &amp; Active ({gateway.environment === 'live' ? 'Live' : 'Test'})
    </Badge>
  ) : gateway?.gateway_id && !gateway?.is_enabled ? (
    <Badge tone="warning">Disabled</Badge>
  ) : gateway?.gateway_id ? (
    <Badge tone="warning">Saved — Unverified</Badge>
  ) : (
    <Badge tone="neutral">Not Configured</Badge>
  )

  return (
    <section className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 sm:p-6 space-y-5 shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <CreditCard className="h-5 w-5 text-[var(--bb-primary)] shrink-0 mt-0.5" />
          <div>
            <h2 className="text-lg font-bold">Payment Account (Direct to Your Razorpay)</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Customer online payments settle directly into your own Razorpay account. Secrets are
              encrypted at rest and never shown again.
            </p>
          </div>
        </div>
        {!loading && statusBadge}
      </div>

      {loading ? (
        <Skeleton className="h-48 w-full rounded-xl" />
      ) : error ? (
        <ErrorState title="Could not load payment account" message={error} onRetry={loadGateway} />
      ) : (
        <>
          {gateway?.gateway_id && (
            <div className="rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-bg)] p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <p className="text-[var(--text-muted)]">Saved Key ID</p>
                <p className="font-mono font-bold mt-0.5">{gateway.key_id_masked}</p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">Verification</p>
                <p className="font-semibold mt-0.5">
                  {gateway.verified_at
                    ? `Verified ${formatDateTime(gateway.verified_at)}`
                    : 'Not verified yet — click Test & Verify'}
                </p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">Webhook Secret</p>
                <p className="font-semibold mt-0.5">
                  {gateway.webhook_configured ? 'Configured' : 'Not set yet'}
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Razorpay Key ID"
                value={keyId}
                onChange={(e) => setKeyId(e.target.value)}
                placeholder={gateway?.key_id_masked || 'rzp_live_... or rzp_test_...'}
                hint="Found under Razorpay Dashboard -> Account & Settings -> API Keys"
                required
              />
              <Input
                label={gateway?.gateway_id ? 'Razorpay Key Secret (leave blank to keep)' : 'Razorpay Key Secret'}
                type="password"
                value={keySecret}
                onChange={(e) => setKeySecret(e.target.value)}
                placeholder={gateway?.gateway_id ? '••••••••••••' : 'Enter Razorpay Key Secret'}
                required={!gateway?.gateway_id}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <Input
                label={
                  gateway?.webhook_configured
                    ? 'Razorpay Webhook Secret (leave blank to keep)'
                    : 'Razorpay Webhook Secret (recommended)'
                }
                type="password"
                value={webhookSecret}
                onChange={(e) => setWebhookSecret(e.target.value)}
                placeholder={gateway?.webhook_configured ? '••••••••••••' : 'Paste webhook signing secret'}
              />

              <label className="flex items-center gap-2 text-sm font-medium pb-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isEnabled}
                  onChange={(e) => setIsEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[var(--bb-primary)]"
                />
                Enable online payments once verified
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Button type="submit" loading={saving} leftIcon={<Save className="h-4 w-4" />}>
                Save Keys
              </Button>
              {gateway?.gateway_id && (
                <Button
                  type="button"
                  variant="secondary"
                  loading={testing}
                  onClick={handleTest}
                  leftIcon={<ShieldCheck className="h-4 w-4" />}
                >
                  Test &amp; Verify Connection
                </Button>
              )}
              {gateway?.is_enabled && (
                <Button
                  type="button"
                  variant="outline"
                  loading={disabling}
                  onClick={handleDisable}
                  leftIcon={<PowerOff className="h-4 w-4" />}
                >
                  Disable Online Payments
                </Button>
              )}
            </div>
          </form>

          {webhookUrl && (
            <div className="rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-bg)] p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Webhook className="h-4 w-4 text-[var(--bb-primary)]" />
                Razorpay Webhook URL (Paste into Razorpay Dashboard)
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                Add this endpoint under Razorpay Dashboard → Webhooks and enable events:{' '}
                <code>payment.captured</code>, <code>order.paid</code>,{' '}
                <code>payment.failed</code>, <code>payment.refunded</code>.
              </p>
              <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                <Input
                  value={webhookUrl}
                  readOnly
                  containerClassName="flex-1"
                  aria-label="Razorpay Webhook URL"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCopyWebhook}
                  leftIcon={<Copy className="h-4 w-4" />}
                >
                  Copy URL
                </Button>
              </div>
              {gateway?.configured && (
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803d] dark:text-[#86efac]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Customers can now pay online directly to your Razorpay account.
                </p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}
