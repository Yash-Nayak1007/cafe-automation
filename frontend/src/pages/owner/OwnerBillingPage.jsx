import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  FileText,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { ownerApi } from '../../api'
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Select,
  Skeleton,
  Table,
} from '../../components'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { paymentService } from '../../services/paymentService'
import { useAuthStore } from '../../store/authStore'
import { parseApiError } from '../../utils/apiErrors'
import { formatCurrency, formatDateTime } from '../../utils/formatters'

const SUB_STATUS_TONES = {
  active: 'success',
  trial: 'info',
  past_due: 'warning',
  expired: 'danger',
  cancelled: 'neutral',
}

const INV_STATUS_TONES = {
  paid: 'success',
  pending: 'warning',
  failed: 'danger',
  void: 'neutral',
}

export function OwnerBillingPage({ embedded = false }) {
  useDocumentTitle('Subscription & Billing')
  const { user, cafe } = useAuthStore()

  const [billing, setBilling] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [payingInvoiceId, setPayingInvoiceId] = useState(null)
  const [renewLoading, setRenewLoading] = useState(false)
  const [viewInvoice, setViewInvoice] = useState(null)

  const [selectedPlanId, setSelectedPlanId] = useState('')
  const [selectedCycle, setSelectedCycle] = useState('monthly')
  const [effectiveMode, setEffectiveMode] = useState('auto')
  const [couponCode, setCouponCode] = useState('')
  const [billingGstin, setBillingGstin] = useState('')

  const loadBilling = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await ownerApi.getBilling()
      setBilling(data)
      if (data.subscription?.plan_id) {
        setSelectedPlanId(String(data.subscription.plan_id))
        setSelectedCycle(data.subscription.billing_cycle || 'monthly')
      } else if (data.plans?.length > 0) {
        setSelectedPlanId(String(data.plans[0].plan_id))
      }
    } catch (err) {
      setError(parseApiError(err, 'Failed to load billing details').message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadBilling()
    })
    return () => {
      active = false
    }
  }, [loadBilling])

  const handlePayInvoice = async (invoice) => {
    if (!invoice) return
    setPayingInvoiceId(invoice.invoice_id)
    const result = await paymentService.initiateSubscriptionInvoicePayment({
      invoice,
      cafe,
      owner: user,
    })
    setPayingInvoiceId(null)

    if (result.status === 'paid') {
      toast.success('Subscription payment verified! Plan updated.')
      await loadBilling()
    } else if (result.status === 'failed') {
      toast.error(result.reason || 'Payment failed')
      await loadBilling()
    } else if (result.status === 'cancelled_by_user') {
      toast('Payment cancelled')
    } else if (result.reason) {
      toast.error(result.reason)
    }
  }

  const handleRenewCurrent = async () => {
    setRenewLoading(true)
    try {
      const res = await ownerApi.renewOrChangePlan({
        effective: 'renewal',
        coupon_code: couponCode.trim() || undefined,
        billing_gstin: billingGstin.trim() || undefined,
      })
      const inv = res.invoice
      await loadBilling()
      if (inv && inv.status !== 'paid') {
        await handlePayInvoice(inv)
      } else {
        toast.success('Subscription renewed!')
      }
    } catch (err) {
      toast.error(parseApiError(err, 'Unable to create renewal invoice').message)
    } finally {
      setRenewLoading(false)
    }
  }

  const handleSwitchOrSubscribe = async (e) => {
    e.preventDefault()
    if (!selectedPlanId) {
      toast.error('Select a plan first')
      return
    }
    setRenewLoading(true)
    try {
      const res = await ownerApi.renewOrChangePlan({
        plan_id: Number(selectedPlanId),
        billing_cycle: selectedCycle,
        effective: effectiveMode,
        coupon_code: couponCode.trim() || undefined,
        billing_gstin: billingGstin.trim() || undefined,
      })
      const inv = res.invoice
      await loadBilling()
      if (inv && inv.status !== 'paid') {
        await handlePayInvoice(inv)
      } else {
        toast.success('Plan updated!')
      }
    } catch (err) {
      toast.error(parseApiError(err, 'Unable to process plan change').message)
    } finally {
      setRenewLoading(false)
    }
  }

  const sub = billing?.subscription
  const invoices = billing?.invoices || []
  const plans = billing?.plans || []
  const openInvoice = invoices.find((inv) => inv.status === 'pending' || inv.status === 'failed')

  const invoiceColumns = [
    {
      key: 'invoice_number',
      header: 'Invoice #',
      render: (inv) => (
        <div>
          <p className="font-mono text-xs font-bold">{inv.invoice_number}</p>
          <p className="text-xs text-[var(--text-muted)]">{formatDateTime(inv.created_at)}</p>
        </div>
      ),
    },
    {
      key: 'plan_name',
      header: 'Details',
      render: (inv) => (
        <div className="text-xs space-y-0.5">
          <p className="font-semibold text-sm text-[var(--text-primary)]">
            {inv.plan_name || 'Platform Fee'} ({inv.invoice_type})
          </p>
          {Number(inv.commission_amount) > 0 && (
            <p className="text-[var(--text-secondary)]">
              Includes {inv.commission_percent}% online commission on {inv.commission_orders_count} order(s):{' '}
              {formatCurrency(inv.commission_amount, inv.currency)}
            </p>
          )}
          {Number(inv.proration_credit) > 0 && (
            <p className="text-[#15803d] dark:text-[#86efac]">
              Proration credit: -{formatCurrency(inv.proration_credit, inv.currency)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'total_amount',
      header: 'Total (incl. GST)',
      render: (inv) => (
        <div>
          <p className="font-bold">{formatCurrency(inv.total_amount, inv.currency)}</p>
          <p className="text-[11px] text-[var(--text-muted)]">
            GST ({inv.gst_percent}%): {formatCurrency(inv.gst_amount, inv.currency)}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (inv) => (
        <div className="space-y-1">
          <Badge tone={INV_STATUS_TONES[inv.status] || 'neutral'} dot>
            {inv.status}
          </Badge>
          {inv.razorpay_payment_id && (
            <p className="text-[10px] font-mono text-[var(--text-muted)]">
              {inv.razorpay_payment_id}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (inv) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            leftIcon={<FileText className="h-3.5 w-3.5" />}
            onClick={() => setViewInvoice(inv)}
          >
            Breakdown
          </Button>
          {(inv.status === 'pending' || inv.status === 'failed') && (
            <Button
              size="sm"
              loading={payingInvoiceId === inv.invoice_id}
              onClick={() => handlePayInvoice(inv)}
              leftIcon={<CreditCard className="h-3.5 w-3.5" />}
            >
              {inv.status === 'failed' ? 'Retry Pay' : 'Pay Now'}
            </Button>
          )}
        </div>
      ),
    },
  ]

  return (
    <div className={`space-y-6 ${embedded ? '' : 'max-w-5xl'}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Platform Billing &amp; Plan</h1>
          <p className="text-sm text-[var(--text-muted)]">
            Manage your BiteByte subscription, view platform GST invoices, and renew online.
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={loadBilling}
          leftIcon={<RefreshCw className="h-4 w-4" />}
        >
          Refresh
        </Button>
      </div>

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-44 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      ) : error ? (
        <ErrorState title="Could not load billing" message={error} onRetry={loadBilling} />
      ) : (
        <>
          {billing?.is_read_only && (
            <div
              role="alert"
              className="rounded-[12px] border border-[#fecaca] bg-[#fef2f2] dark:border-[#7f1d1d] dark:bg-[#3b1518] p-4 flex items-start gap-3 text-sm text-[#b91c1c] dark:text-[#fca5a5]"
            >
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Account is currently in Read-Only mode</p>
                <p className="text-xs mt-0.5">
                  Your subscription has expired or has an unpaid initial invoice. Complete payment
                  below to unlock menu, discount, and staff edits.
                </p>
              </div>
            </div>
          )}

          {/* Current Subscription Card */}
          <section className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 sm:p-6 space-y-4 shadow-[var(--shadow-card)]">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold">
                    {sub?.plan?.name || 'No Active Plan'}
                  </h2>
                  {sub && (
                    <Badge tone={SUB_STATUS_TONES[sub.status] || 'neutral'} dot>
                      {sub.status}
                    </Badge>
                  )}
                  {sub?.pending_plan && (
                    <Badge tone="info">
                      Next cycle: {sub.pending_plan.name} ({sub.pending_billing_cycle})
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                  {sub?.plan?.description || 'Choose a subscription plan below to activate full access.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {openInvoice && (
                  <Button
                    loading={payingInvoiceId === openInvoice.invoice_id}
                    onClick={() => handlePayInvoice(openInvoice)}
                    leftIcon={<CreditCard className="h-4 w-4" />}
                  >
                    Pay Now ({formatCurrency(openInvoice.total_amount, openInvoice.currency)})
                  </Button>
                )}
                {sub && (
                  <Button
                    variant={openInvoice ? 'outline' : 'primary'}
                    loading={renewLoading}
                    onClick={handleRenewCurrent}
                    leftIcon={<ShieldCheck className="h-4 w-4" />}
                  >
                    Renew Current Plan
                  </Button>
                )}
              </div>
            </div>

            {sub && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-[var(--surface-border)] text-sm">
                <div>
                  <p className="text-xs text-[var(--text-muted)]">Billing Cycle</p>
                  <p className="font-bold capitalize mt-0.5">{sub.billing_cycle}</p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-muted)]">
                    {sub.status === 'trial' ? 'Trial Ends' : 'Expires On'}
                  </p>
                  <p className="font-bold mt-0.5">
                    {sub.status === 'trial' && sub.trial_ends_at
                      ? formatDateTime(sub.trial_ends_at)
                      : sub.current_period_end
                        ? formatDateTime(sub.current_period_end)
                        : 'Pending initial payment'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-muted)]">Days Remaining</p>
                  <p className="font-bold mt-0.5">{billing?.days_remaining ?? 0} day(s)</p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-muted)]">Online Order Commission</p>
                  <p className="font-bold mt-0.5">{sub.commission_percent ?? 0}%</p>
                </div>
              </div>
            )}

            {sub?.grace_until && sub.status === 'past_due' && (
              <div className="rounded-[10px] border border-[#fcd34d] bg-[#fefce8] dark:border-[#78350f] dark:bg-[#2d210b] px-4 py-2.5 text-xs text-[#92400e] dark:text-[#fcd34d]">
                <strong>Grace Period Active:</strong> Renew by {formatDateTime(sub.grace_until)} to
                prevent your account from entering read-only mode.
              </div>
            )}
          </section>

          {/* Plan Selection / Upgrade / Change */}
          {plans.length > 0 && (
            <form
              onSubmit={handleSwitchOrSubscribe}
              className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 sm:p-6 space-y-4 shadow-[var(--shadow-card)]"
            >
              <div>
                <h2 className="text-lg font-bold">
                  {sub ? 'Change Plan or Renew Early' : 'Choose a Subscription Plan'}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Upgrades prorate your remaining active balance automatically; downgrades or
                  next-cycle changes apply at renewal without losing days.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Select
                  label="Plan"
                  value={selectedPlanId}
                  onChange={(e) => setSelectedPlanId(e.target.value)}
                >
                  {plans.map((p) => (
                    <option key={p.plan_id} value={p.plan_id}>
                      {p.name} ({formatCurrency(p.price_monthly, 'INR')}/mo · {p.commission_percent}% comm)
                    </option>
                  ))}
                </Select>
                <Select
                  label="Billing Cycle"
                  value={selectedCycle}
                  onChange={(e) => setSelectedCycle(e.target.value)}
                >
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                </Select>
                {sub && (
                  <Select
                    label="When to Apply"
                    value={effectiveMode}
                    onChange={(e) => setEffectiveMode(e.target.value)}
                  >
                    <option value="auto">Auto (Prorate upgrade / Next cycle downgrade)</option>
                    <option value="immediate">Immediate (Prorate difference)</option>
                    <option value="next_cycle">From Next Cycle</option>
                  </Select>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Promo Coupon (optional)"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  placeholder="e.g. LAUNCH20"
                />
                <Input
                  label="Billing GSTIN (optional)"
                  value={billingGstin}
                  onChange={(e) => setBillingGstin(e.target.value.toUpperCase())}
                  placeholder="e.g. 29ABCDE1234F1Z5"
                />
              </div>

              <div className="flex justify-end">
                <Button type="submit" loading={renewLoading} leftIcon={<CheckCircle2 className="h-4 w-4" />}>
                  {sub ? 'Proceed to Payment' : 'Subscribe & Pay'}
                </Button>
              </div>
            </form>
          )}

          {/* Invoices Table */}
          <section className="space-y-3">
            <h2 className="text-lg font-bold">Platform Invoices</h2>
            <Table
              columns={invoiceColumns}
              rows={invoices}
              rowKey={(inv) => inv.invoice_id}
              loading={loading}
              emptyState={
                <EmptyState
                  title="No invoices yet"
                  description="Your subscription and commission invoices will appear here."
                />
              }
            />
          </section>
        </>
      )}

      {/* Invoice Breakdown Modal */}
      <Modal
        open={Boolean(viewInvoice)}
        onClose={() => setViewInvoice(null)}
        title={`Invoice ${viewInvoice?.invoice_number || ''}`}
      >
        {viewInvoice && (
          <div className="space-y-4 text-sm">
            <div className="rounded-xl bg-[var(--surface-bg)] border border-[var(--surface-border)] p-3.5 flex items-center justify-between">
              <div>
                <p className="text-xs text-[var(--text-muted)]">Invoice Type</p>
                <p className="font-bold capitalize">{viewInvoice.invoice_type}</p>
              </div>
              <Badge tone={INV_STATUS_TONES[viewInvoice.status] || 'neutral'}>
                {viewInvoice.status.toUpperCase()}
              </Badge>
            </div>

            <div className="space-y-2 border-t border-b border-[var(--surface-border)] py-3">
              {(viewInvoice.line_items || []).map((line, idx) => (
                <div key={idx} className="flex justify-between gap-3">
                  <span>{line.label}</span>
                  <span className="font-semibold tabular-nums">
                    {line.amount < 0
                      ? `-${formatCurrency(Math.abs(line.amount), viewInvoice.currency)}`
                      : formatCurrency(line.amount, viewInvoice.currency)}
                  </span>
                </div>
              ))}
              {Number(viewInvoice.discount_amount) > 0 && (
                <div className="flex justify-between text-[#15803d] dark:text-[#86efac]">
                  <span>Coupon Discount ({viewInvoice.coupon_code})</span>
                  <span>-{formatCurrency(viewInvoice.discount_amount, viewInvoice.currency)}</span>
                </div>
              )}
              <div className="flex justify-between text-[var(--text-muted)]">
                <span>CGST ({Number(viewInvoice.gst_percent) / 2}%)</span>
                <span>{formatCurrency(viewInvoice.cgst_amount, viewInvoice.currency)}</span>
              </div>
              <div className="flex justify-between text-[var(--text-muted)]">
                <span>SGST ({Number(viewInvoice.gst_percent) / 2}%)</span>
                <span>{formatCurrency(viewInvoice.sgst_amount, viewInvoice.currency)}</span>
              </div>
              <div className="flex justify-between font-bold text-base pt-2 border-t border-[var(--surface-border)]">
                <span>Total Amount</span>
                <span>{formatCurrency(viewInvoice.total_amount, viewInvoice.currency)}</span>
              </div>
            </div>

            {viewInvoice.razorpay_payment_id && (
              <p className="text-xs font-mono text-[var(--text-muted)]">
                Razorpay Payment ID: {viewInvoice.razorpay_payment_id}
              </p>
            )}
            {viewInvoice.notes && (
              <p className="text-xs text-[var(--text-muted)]">Notes: {viewInvoice.notes}</p>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
