import { useCallback, useEffect, useState } from 'react'
import { QRCodeCanvas } from 'qrcode.react'
import { CheckCircle2, Copy, CreditCard, Download, RefreshCw, ShoppingBag, TrendingUp, Wallet } from 'lucide-react'
import toast from 'react-hot-toast'
import { stallApi } from '../../api'
import { Button, ErrorState, Input, Select, Skeleton, StatCard } from '../index'
import { PaymentGatewaySettingsCard } from '../payments/PaymentGatewaySettingsCard'
import { downloadBlob } from '../../utils/fileDownload'
import { parseApiError } from '../../utils/apiErrors'
import { formatCurrency } from '../../utils/formatters'

export function StallTodayTab({ stall, isOwner, onStallUpdated }) {
  const [todayData, setTodayData] = useState(null)
  const [qrData, setQrData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [downloadingQr, setDownloadingQr] = useState(false)
  const [savingSettings, setSavingSettings] = useState(false)

  const [settingsForm, setSettingsForm] = useState({
    token_prefix: stall?.token_prefix || 'A',
    online_incentive_type: stall?.online_incentive_type || 'none',
    online_incentive_value: String(stall?.online_incentive_value ?? 0),
    online_incentive_cap:
      stall?.online_incentive_cap !== null && stall?.online_incentive_cap !== undefined
        ? String(stall.online_incentive_cap)
        : '',
    prioritise_paid_orders: stall?.prioritise_paid_orders !== false,
  })

  const loadToday = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [summaryRes, qrRes] = await Promise.all([stallApi.getToday(), stallApi.getQr()])
      setTodayData(summaryRes)
      setQrData(qrRes)
    } catch (err) {
      setError(parseApiError(err, 'Failed to load today summary').message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadToday()
    })
    return () => {
      active = false
    }
  }, [loadToday])

  const handleDownloadQr = async () => {
    setDownloadingQr(true)
    try {
      const blob = await stallApi.downloadQrPngBlob()
      downloadBlob(blob, `stall-${stall?.cafe_id || 'qr'}.png`)
      toast.success('Stall QR PNG downloaded')
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to download PNG').message)
    } finally {
      setDownloadingQr(false)
    }
  }

  const handleSaveSettings = async (e) => {
    e.preventDefault()
    setSavingSettings(true)
    try {
      const res = await stallApi.updateCafe({
        token_prefix: settingsForm.token_prefix.trim().toUpperCase() || 'A',
        online_incentive_type: settingsForm.online_incentive_type,
        online_incentive_value: Number(settingsForm.online_incentive_value || 0),
        online_incentive_cap:
          settingsForm.online_incentive_cap.trim() !== ''
            ? Number(settingsForm.online_incentive_cap)
            : null,
        prioritise_paid_orders: Boolean(settingsForm.prioritise_paid_orders),
      })
      onStallUpdated?.(res.cafe)
      toast.success('Stall settings updated')
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to save stall settings').message)
    } finally {
      setSavingSettings(false)
    }
  }

  if (loading && !todayData) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-28 w-full rounded-[12px]" />
        ))}
      </div>
    )
  }

  if (error && !todayData) {
    return <ErrorState title="Could not load today metrics" message={error} onRetry={loadToday} />
  }

  const summary = todayData?.summary || {}
  const currency = stall?.currency || 'INR'

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold">Today&apos;s Stall Performance ({todayData?.date})</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Real-time orders, online vs counter collections, and per-stall QR access.
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={loadToday}
          leftIcon={<RefreshCw className="h-4 w-4" />}
        >
          Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Today's Sales"
          value={formatCurrency(summary.total_sales ?? 0, currency)}
          subValue={`${summary.order_count ?? 0} total active+served orders`}
          icon={TrendingUp}
        />
        <StatCard
          label="Orders Count"
          value={summary.order_count ?? 0}
          subValue={`${summary.active_count ?? 0} active • ${summary.served_count ?? 0} handed over`}
          icon={ShoppingBag}
        />
        <StatCard
          label="Paid Orders"
          value={formatCurrency(summary.paid_sales ?? 0, currency)}
          subValue={`${summary.paid_count ?? 0} paid (${summary.online_count ?? 0} online)`}
          icon={CreditCard}
          tone="success"
        />
        <StatCard
          label="Pay at Counter"
          value={`${summary.counter_count ?? 0} orders`}
          subValue={`Collected ${formatCurrency(summary.counter_collected_sales ?? 0, currency)} • Pending ${formatCurrency(summary.counter_pending_sales ?? 0, currency)}`}
          icon={Wallet}
          tone="warning"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 space-y-4 shadow-[var(--shadow-card)]">
          <h3 className="font-bold text-base">Per-Stall QR Code</h3>
          <div className="flex flex-col sm:flex-row items-center gap-5">
            <div className="rounded-[10px] border border-[var(--surface-border)] bg-white p-3 shrink-0">
              {qrData?.qr_url && (
                <QRCodeCanvas value={qrData.qr_url} size={136} level="M" fgColor="#18222F" />
              )}
            </div>
            <div className="space-y-3 min-w-0 flex-1 text-center sm:text-left">
              <p className="text-xs text-[var(--text-muted)]">
                Scan to order directly from <strong>{stall?.name}</strong>:
              </p>
              <p className="text-xs font-mono break-all text-[var(--bb-primary)]">
                {qrData?.qr_url || `/s/${stall?.cafe_id}`}
              </p>
              <div className="flex flex-wrap gap-2 justify-center sm:justify-start">
                <Button
                  size="sm"
                  loading={downloadingQr}
                  onClick={handleDownloadQr}
                  leftIcon={<Download className="h-3.5 w-3.5" />}
                >
                  Download PNG
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    if (qrData?.qr_url) {
                      navigator.clipboard?.writeText(qrData.qr_url)
                      toast.success('Stall QR link copied')
                    }
                  }}
                  leftIcon={<Copy className="h-3.5 w-3.5" />}
                >
                  Copy URL
                </Button>
              </div>
            </div>
          </div>
        </section>

        {isOwner && (
          <form
            onSubmit={handleSaveSettings}
            className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 space-y-4 shadow-[var(--shadow-card)]"
          >
            <h3 className="font-bold text-base">Tokens, Payment Incentive &amp; Priority</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Daily Token Prefix"
                maxLength={8}
                value={settingsForm.token_prefix}
                onChange={(e) =>
                  setSettingsForm((f) => ({ ...f, token_prefix: e.target.value.toUpperCase() }))
                }
                placeholder="A"
              />
              <Select
                label="Online Payment Incentive"
                value={settingsForm.online_incentive_type}
                onChange={(e) =>
                  setSettingsForm((f) => ({ ...f, online_incentive_type: e.target.value }))
                }
              >
                <option value="none">None</option>
                <option value="percent">Percent Off (%)</option>
                <option value="flat">Flat Off</option>
              </Select>
            </div>

            {settingsForm.online_incentive_type !== 'none' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label={
                    settingsForm.online_incentive_type === 'percent'
                      ? 'Discount (%)'
                      : `Flat Discount (${currency})`
                  }
                  type="number"
                  step="0.01"
                  min="0"
                  value={settingsForm.online_incentive_value}
                  onChange={(e) =>
                    setSettingsForm((f) => ({ ...f, online_incentive_value: e.target.value }))
                  }
                />
                <Input
                  label={`Max Discount Cap (${currency})`}
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Optional"
                  value={settingsForm.online_incentive_cap}
                  onChange={(e) =>
                    setSettingsForm((f) => ({ ...f, online_incentive_cap: e.target.value }))
                  }
                />
              </div>
            )}

            <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={settingsForm.prioritise_paid_orders}
                onChange={(e) =>
                  setSettingsForm((f) => ({ ...f, prioritise_paid_orders: e.target.checked }))
                }
              />
              Prioritise Paid online orders ahead of Pay-at-Counter in queue
            </label>

            <Button
              type="submit"
              loading={savingSettings}
              leftIcon={<CheckCircle2 className="h-4 w-4" />}
            >
              Save Stall Preferences
            </Button>
          </form>
        )}
      </div>

      {isOwner && (
        <PaymentGatewaySettingsCard
          gatewayApi={stallApi}
          cafeId={stall?.cafe_id}
          onUpdated={() => loadToday()}
        />
      )}
    </div>
  )
}
