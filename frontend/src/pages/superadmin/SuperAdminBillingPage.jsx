import { useCallback, useEffect, useState } from 'react'
import {
  CheckCircle2,
  Clock,
  CreditCard,
  Edit2,
  FileText,
  Plus,
  RefreshCw,
  Tag,
  Trash2,
  XCircle,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { superAdminApi } from '../../api'
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Select,
  Table,
  Textarea,
} from '../../components'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { parseApiError } from '../../utils/apiErrors'
import {
  formatCurrency,
  formatDateTime,
  fromDateTimeLocalValue,
  toDateTimeLocalValue,
} from '../../utils/formatters'

const TABS = [
  { id: 'plans', label: 'Subscription Plans', icon: CreditCard },
  { id: 'subscriptions', label: 'Tenant Subscriptions', icon: Clock },
  { id: 'invoices', label: 'GST Invoices', icon: FileText },
  { id: 'coupons', label: 'Coupons & Discounts', icon: Tag },
]

const SUB_STATUS_TONES = {
  active: 'success',
  trial: 'info',
  past_due: 'warning',
  expired: 'danger',
  cancelled: 'neutral',
}

const INVOICE_STATUS_TONES = {
  paid: 'success',
  pending: 'warning',
  failed: 'danger',
  void: 'neutral',
}

const EMPTY_PLAN_FORM = {
  plan_id: null,
  name: '',
  slug: '',
  description: '',
  price_monthly: '0.00',
  price_yearly: '0.00',
  commission_percent: '0.00',
  trial_days: '14',
  max_items: '50',
  max_staff: '10',
  max_outlets: '1',
  qr_ordering: true,
  custom_branding: false,
  food_court_enabled: false,
  analytics_export: true,
  is_active: true,
}

const EMPTY_COUPON_FORM = {
  coupon_id: null,
  code: '',
  type: 'percent',
  value: '20',
  usage_limit: '',
  valid_from: '',
  valid_to: '',
  is_active: true,
}

export function SuperAdminBillingPage() {
  useDocumentTitle('Plans & Billing — Super Admin')
  const [activeTab, setActiveTab] = useState('plans')

  const [plans, setPlans] = useState([])
  const [cafes, setCafes] = useState([])
  const [subscriptions, setSubscriptions] = useState([])
  const [subTotal, setSubTotal] = useState(0)
  const [subOffset, setSubOffset] = useState(0)
  const [subStatusFilter, setSubStatusFilter] = useState('')

  const [invoices, setInvoices] = useState([])
  const [invTotal, setInvTotal] = useState(0)
  const [invOffset, setInvOffset] = useState(0)
  const [invStatusFilter, setInvStatusFilter] = useState('')

  const [coupons, setCoupons] = useState([])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  // Plan modal
  const [planModalOpen, setPlanModalOpen] = useState(false)
  const [planForm, setPlanForm] = useState(EMPTY_PLAN_FORM)

  // Assign subscription modal
  const [assignOpen, setAssignOpen] = useState(false)
  const [assignForm, setAssignForm] = useState({
    cafe_id: '',
    plan_id: '',
    billing_cycle: 'monthly',
    start_as_trial: false,
    coupon_code: '',
    commission_percent: '',
    generate_invoice: true,
    billing_gstin: '',
  })

  // Change plan modal
  const [changePlanSub, setChangePlanSub] = useState(null)
  const [changePlanForm, setChangePlanForm] = useState({
    plan_id: '',
    billing_cycle: 'monthly',
    coupon_code: '',
    commission_percent: '',
    generate_invoice: true,
  })

  // Extend / Past Due modals
  const [extendSub, setExtendSub] = useState(null)
  const [extendDays, setExtendDays] = useState('30')
  const [pastDueSub, setPastDueSub] = useState(null)
  const [graceDays, setGraceDays] = useState('7')
  const [createFailedInvoice, setCreateFailedInvoice] = useState(true)

  // Invoice create + view modals
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false)
  const [invoiceForm, setInvoiceForm] = useState({
    cafe_id: '',
    plan_id: '',
    subtotal: '',
    gst_percent: '18.00',
    coupon_code: '',
    billing_gstin: '',
    status: 'pending',
    notes: '',
  })
  const [viewInvoice, setViewInvoice] = useState(null)

  // Coupon modal
  const [couponModalOpen, setCouponModalOpen] = useState(false)
  const [couponForm, setCouponForm] = useState(EMPTY_COUPON_FORM)

  const loadAll = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const subParams = { limit: 20, offset: subOffset }
      if (subStatusFilter) subParams.status = subStatusFilter
      const invParams = { limit: 20, offset: invOffset }
      if (invStatusFilter) invParams.status = invStatusFilter

      const [plansRes, cafesRes, subsRes, invRes, couponsRes] = await Promise.all([
        superAdminApi.listPlans(),
        superAdminApi.listCafes({ limit: 100 }),
        superAdminApi.listSubscriptions(subParams),
        superAdminApi.listInvoices(invParams),
        superAdminApi.listCoupons(),
      ])

      setPlans(plansRes.plans || [])
      setCafes(cafesRes.cafes || [])
      setSubscriptions(subsRes.subscriptions || [])
      setSubTotal(subsRes.total || 0)
      setInvoices(invRes.invoices || [])
      setInvTotal(invRes.total || 0)
      setCoupons(couponsRes.coupons || [])
    } catch (err) {
      setError(parseApiError(err, 'Failed to load billing workspace'))
    } finally {
      setLoading(false)
    }
  }, [subOffset, subStatusFilter, invOffset, invStatusFilter])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadAll()
    })
    return () => {
      active = false
    }
  }, [loadAll])

  // --- Plans handlers ---
  const openCreatePlan = () => {
    setPlanForm(EMPTY_PLAN_FORM)
    setPlanModalOpen(true)
  }

  const openEditPlan = (plan) => {
    setPlanForm({
      plan_id: plan.plan_id,
      name: plan.name || '',
      slug: plan.slug || '',
      description: plan.description || '',
      price_monthly: String(plan.price_monthly ?? 0),
      price_yearly: String(plan.price_yearly ?? 0),
      commission_percent: String(plan.commission_percent ?? 0),
      trial_days: String(plan.trial_days ?? 14),
      max_items:
        plan.limits?.max_items !== undefined && plan.limits?.max_items !== null
          ? String(plan.limits.max_items)
          : '',
      max_staff:
        plan.limits?.max_staff !== undefined && plan.limits?.max_staff !== null
          ? String(plan.limits.max_staff)
          : '',
      max_outlets:
        plan.limits?.max_outlets !== undefined && plan.limits?.max_outlets !== null
          ? String(plan.limits.max_outlets)
          : '',
      qr_ordering: Boolean(plan.feature_flags?.qr_ordering ?? true),
      custom_branding: Boolean(plan.feature_flags?.custom_branding),
      food_court_enabled: Boolean(plan.feature_flags?.food_court_enabled),
      analytics_export: Boolean(plan.feature_flags?.analytics_export ?? true),
      is_active: Boolean(plan.is_active),
    })
    setPlanModalOpen(true)
  }

  const handleSavePlan = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      const limits = {}
      if (planForm.max_items !== '') limits.max_items = Number(planForm.max_items)
      if (planForm.max_staff !== '') limits.max_staff = Number(planForm.max_staff)
      if (planForm.max_outlets !== '') limits.max_outlets = Number(planForm.max_outlets)

      const payload = {
        name: planForm.name.trim(),
        slug: planForm.slug.trim() || null,
        description: planForm.description.trim() || null,
        price_monthly: Number(planForm.price_monthly || 0),
        price_yearly: Number(planForm.price_yearly || 0),
        commission_percent: Number(planForm.commission_percent || 0),
        trial_days: Number(planForm.trial_days || 0),
        limits,
        feature_flags: {
          qr_ordering: planForm.qr_ordering,
          custom_branding: planForm.custom_branding,
          food_court_enabled: planForm.food_court_enabled,
          analytics_export: planForm.analytics_export,
        },
        is_active: planForm.is_active,
      }

      if (planForm.plan_id) {
        await superAdminApi.updatePlan(planForm.plan_id, payload)
        toast.success('Plan updated')
      } else {
        await superAdminApi.createPlan(payload)
        toast.success('Plan created')
      }
      setPlanModalOpen(false)
      loadAll()
    } catch (err) {
      toast.error(parseApiError(err, 'Unable to save plan'))
    } finally {
      setSaving(false)
    }
  }

  const handleDeletePlan = async (plan) => {
    try {
      const res = await superAdminApi.deletePlan(plan.plan_id)
      toast.success(res.message || 'Plan removed')
      loadAll()
    } catch (err) {
      toast.error(parseApiError(err, 'Unable to delete plan'))
    }
  }

  // --- Subscriptions handlers ---
  const openAssignModal = () => {
    setAssignForm({
      cafe_id: cafes[0]?.cafe_id ? String(cafes[0].cafe_id) : '',
      plan_id: plans[0]?.plan_id ? String(plans[0].plan_id) : '',
      billing_cycle: 'monthly',
      start_as_trial: false,
      coupon_code: '',
      commission_percent: '',
      generate_invoice: true,
      billing_gstin: '',
    })
    setAssignOpen(true)
  }

  const handleAssignSub = async (e) => {
    e.preventDefault()
    if (!assignForm.cafe_id || !assignForm.plan_id) {
      toast.error('Select a cafe and plan')
      return
    }
    setSaving(true)
    try {
      await superAdminApi.assignSubscription({
        cafe_id: Number(assignForm.cafe_id),
        plan_id: Number(assignForm.plan_id),
        billing_cycle: assignForm.billing_cycle,
        start_as_trial: assignForm.start_as_trial,
        coupon_code: assignForm.coupon_code.trim() || null,
        commission_percent:
          assignForm.commission_percent !== ''
            ? Number(assignForm.commission_percent)
            : null,
        generate_invoice: assignForm.generate_invoice,
        billing_gstin: assignForm.billing_gstin.trim() || null,
      })
      toast.success('Subscription assigned (invoice pending payment)')
      setAssignOpen(false)
      loadAll()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to assign subscription'))
    } finally {
      setSaving(false)
    }
  }

  const openChangePlan = (sub) => {
    setChangePlanSub(sub)
    setChangePlanForm({
      plan_id: String(sub.plan_id),
      billing_cycle: sub.billing_cycle || 'monthly',
      coupon_code: '',
      commission_percent: String(sub.commission_percent ?? ''),
      generate_invoice: true,
    })
  }

  const handleChangePlan = async (e) => {
    e.preventDefault()
    if (!changePlanSub) return
    setSaving(true)
    try {
      await superAdminApi.changeSubscriptionPlan(changePlanSub.subscription_id, {
        plan_id: Number(changePlanForm.plan_id),
        billing_cycle: changePlanForm.billing_cycle,
        coupon_code: changePlanForm.coupon_code.trim() || null,
        commission_percent:
          changePlanForm.commission_percent !== ''
            ? Number(changePlanForm.commission_percent)
            : null,
        generate_invoice: changePlanForm.generate_invoice,
      })
      toast.success('Plan change invoice created (pending payment)')
      setChangePlanSub(null)
      loadAll()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to change subscription plan'))
    } finally {
      setSaving(false)
    }
  }

  const handleExtend = async (e) => {
    e.preventDefault()
    if (!extendSub) return
    setSaving(true)
    try {
      await superAdminApi.extendSubscription(extendSub.subscription_id, {
        days: Number(extendDays || 30),
      })
      toast.success(`Extended subscription by ${extendDays} days`)
      setExtendSub(null)
      loadAll()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to extend subscription'))
    } finally {
      setSaving(false)
    }
  }

  const handlePastDue = async (e) => {
    e.preventDefault()
    if (!pastDueSub) return
    setSaving(true)
    try {
      await superAdminApi.markSubscriptionPastDue(pastDueSub.subscription_id, {
        grace_days: graceDays !== '' ? Number(graceDays) : null,
        create_failed_invoice: createFailedInvoice,
      })
      toast.success('Subscription marked past due with grace window')
      setPastDueSub(null)
      loadAll()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to mark past due'))
    } finally {
      setSaving(false)
    }
  }

  const handleCancelSub = async (sub, expire = false) => {
    try {
      await superAdminApi.cancelSubscription(sub.subscription_id, { expire })
      toast.success(expire ? 'Subscription expired immediately' : 'Subscription cancelled')
      loadAll()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to cancel subscription'))
    }
  }

  // --- Invoices handlers ---
  const handleCreateInvoice = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      await superAdminApi.createInvoice({
        cafe_id: Number(invoiceForm.cafe_id),
        plan_id: invoiceForm.plan_id ? Number(invoiceForm.plan_id) : null,
        subtotal: Number(invoiceForm.subtotal),
        gst_percent: invoiceForm.gst_percent !== '' ? Number(invoiceForm.gst_percent) : null,
        coupon_code: invoiceForm.coupon_code.trim() || null,
        billing_gstin: invoiceForm.billing_gstin.trim() || null,
        status: invoiceForm.status,
        notes: invoiceForm.notes.trim() || null,
      })
      toast.success('GST invoice created')
      setInvoiceModalOpen(false)
      loadAll()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to create invoice'))
    } finally {
      setSaving(false)
    }
  }

  const handleInvoiceStatus = async (inv, status) => {
    try {
      await superAdminApi.updateInvoice(inv.invoice_id, { status })
      toast.success(`Invoice marked as ${status}`)
      loadAll()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to update invoice status'))
    }
  }

  // --- Coupons handlers ---
  const openCreateCoupon = () => {
    setCouponForm(EMPTY_COUPON_FORM)
    setCouponModalOpen(true)
  }

  const openEditCoupon = (c) => {
    setCouponForm({
      coupon_id: c.coupon_id,
      code: c.code || '',
      type: c.type || 'percent',
      value: String(c.value ?? 0),
      usage_limit: c.usage_limit ? String(c.usage_limit) : '',
      valid_from: toDateTimeLocalValue(c.valid_from),
      valid_to: toDateTimeLocalValue(c.valid_to),
      is_active: Boolean(c.is_active),
    })
    setCouponModalOpen(true)
  }

  const handleSaveCoupon = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      const payload = {
        code: couponForm.code.trim().toUpperCase(),
        type: couponForm.type,
        value: Number(couponForm.value),
        usage_limit: couponForm.usage_limit ? Number(couponForm.usage_limit) : null,
        valid_from: fromDateTimeLocalValue(couponForm.valid_from),
        valid_to: fromDateTimeLocalValue(couponForm.valid_to),
        is_active: couponForm.is_active,
      }
      if (couponForm.coupon_id) {
        await superAdminApi.updateCoupon(couponForm.coupon_id, payload)
        toast.success('Coupon updated')
      } else {
        await superAdminApi.createCoupon(payload)
        toast.success('Coupon created')
      }
      setCouponModalOpen(false)
      loadAll()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to save coupon'))
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteCoupon = async (c) => {
    try {
      await superAdminApi.deleteCoupon(c.coupon_id)
      toast.success('Coupon deleted')
      loadAll()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to delete coupon'))
    }
  }

  const subColumns = [
    {
      key: 'cafe_name',
      header: 'Cafe',
      render: (s) => (
        <div>
          <p className="font-semibold">{s.cafe_name || `Cafe #${s.cafe_id}`}</p>
          <p className="text-xs text-[var(--text-muted)]">ID: {s.cafe_id}</p>
        </div>
      ),
    },
    {
      key: 'plan',
      header: 'Plan',
      render: (s) => (
        <div>
          <p className="font-semibold">{s.plan?.name || `Plan #${s.plan_id}`}</p>
          <p className="text-xs text-[var(--text-muted)] capitalize">
            {s.billing_cycle} · {s.commission_percent}% comm
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (s) => (
        <Badge tone={SUB_STATUS_TONES[s.status] || 'neutral'} dot>
          {s.status}
        </Badge>
      ),
    },
    {
      key: 'period',
      header: 'Period / Trial End',
      render: (s) => (
        <div className="text-xs space-y-0.5">
          {s.trial_ends_at && <p>Trial: {formatDateTime(s.trial_ends_at)}</p>}
          {s.current_period_end && <p>Ends: {formatDateTime(s.current_period_end)}</p>}
          {s.grace_until && (
            <p className="text-[#b45309] dark:text-[#fcd34d]">
              Grace: {formatDateTime(s.grace_until)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (s) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="outline" onClick={() => openChangePlan(s)}>
            Change Plan
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setExtendSub(s)
              setExtendDays('30')
            }}
          >
            Extend
          </Button>
          {s.status !== 'past_due' && s.status !== 'expired' && (
            <Button size="sm" variant="outline" onClick={() => setPastDueSub(s)}>
              Past Due
            </Button>
          )}
          {s.status !== 'expired' && (
            <Button
              size="sm"
              variant="ghost"
              className="text-[#b91c1c]"
              onClick={() => handleCancelSub(s, true)}
            >
              Expire
            </Button>
          )}
        </div>
      ),
    },
  ]

  const invoiceColumns = [
    {
      key: 'invoice_number',
      header: 'Invoice #',
      render: (inv) => (
        <div>
          <p className="font-mono text-xs font-bold">{inv.invoice_number}</p>
          <p className="text-xs text-[var(--text-muted)]">
            {formatDateTime(inv.created_at)}
          </p>
        </div>
      ),
    },
    {
      key: 'cafe_name',
      header: 'Tenant & Plan',
      render: (inv) => (
        <div>
          <p className="font-semibold">{inv.cafe_name || `Cafe #${inv.cafe_id}`}</p>
          <p className="text-xs text-[var(--text-muted)]">
            {inv.plan_name || 'Custom'} {inv.billing_gstin ? `· GSTIN: ${inv.billing_gstin}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'gst',
      header: 'GST Breakdown',
      render: (inv) => (
        <div className="text-xs">
          <p>Sub: {formatCurrency(inv.subtotal, inv.currency)}</p>
          <p className="text-[var(--text-muted)]">
            GST ({inv.gst_percent}%): {formatCurrency(inv.gst_amount, inv.currency)}
          </p>
        </div>
      ),
    },
    {
      key: 'total_amount',
      header: 'Total',
      render: (inv) => (
        <span className="font-bold">{formatCurrency(inv.total_amount, inv.currency)}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (inv) => (
        <Badge tone={INVOICE_STATUS_TONES[inv.status] || 'neutral'} dot>
          {inv.status}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (inv) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="outline" onClick={() => setViewInvoice(inv)}>
            GST Slip
          </Button>
          {inv.status !== 'paid' && (
            <Button
              size="sm"
              variant="success"
              leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
              onClick={() => handleInvoiceStatus(inv, 'paid')}
            >
              Paid
            </Button>
          )}
          {inv.status === 'pending' && (
            <Button
              size="sm"
              variant="danger"
              leftIcon={<XCircle className="h-3.5 w-3.5" />}
              onClick={() => handleInvoiceStatus(inv, 'failed')}
            >
              Failed
            </Button>
          )}
        </div>
      ),
    },
  ]

  const couponColumns = [
    {
      key: 'code',
      header: 'Code',
      render: (c) => <span className="font-mono font-bold">{c.code}</span>,
    },
    {
      key: 'value',
      header: 'Discount',
      render: (c) =>
        c.type === 'percent' ? `${c.value}% OFF` : `${formatCurrency(c.value, 'INR')} OFF`,
    },
    {
      key: 'usage',
      header: 'Usage',
      render: (c) => `${c.used_count} / ${c.usage_limit ?? '∞'}`,
    },
    {
      key: 'window',
      header: 'Validity Window',
      render: (c) => (
        <span className="text-xs text-[var(--text-muted)]">
          {c.valid_from ? formatDateTime(c.valid_from) : 'Anytime'} →{' '}
          {c.valid_to ? formatDateTime(c.valid_to) : 'No expiry'}
        </span>
      ),
    },
    {
      key: 'is_active',
      header: 'Status',
      render: (c) => (
        <Badge tone={c.is_active ? 'success' : 'neutral'}>
          {c.is_active ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (c) => (
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            leftIcon={<Edit2 className="h-3.5 w-3.5" />}
            onClick={() => openEditCoupon(c)}
          >
            Edit
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-[#b91c1c]"
            onClick={() => handleDeleteCoupon(c)}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Plans, Subscriptions & GST Billing</h1>
          <p className="text-sm text-[var(--text-muted)]">
            Manage SaaS tiers, plan limits, tenant billing cycles, GST invoices, and promotional coupons.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={loadAll}
          >
            Refresh
          </Button>
          {activeTab === 'plans' && (
            <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={openCreatePlan}>
              New Plan
            </Button>
          )}
          {activeTab === 'subscriptions' && (
            <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={openAssignModal}>
              Assign Subscription
            </Button>
          )}
          {activeTab === 'invoices' && (
            <Button
              size="sm"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => {
                setInvoiceForm((p) => ({
                  ...p,
                  cafe_id: cafes[0]?.cafe_id ? String(cafes[0].cafe_id) : '',
                }))
                setInvoiceModalOpen(true)
              }}
            >
              Create GST Invoice
            </Button>
          )}
          {activeTab === 'coupons' && (
            <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={openCreateCoupon}>
              New Coupon
            </Button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--surface-border)] pb-2">
        {TABS.map((t) => {
          const Icon = t.icon
          const selected = activeTab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
                selected
                  ? 'bg-[var(--bb-primary)] text-white'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-bg)]'
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          )
        })}
      </div>

      {error ? (
        <ErrorState message={error} onRetry={loadAll} />
      ) : (
        <>
          {activeTab === 'plans' && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {plans.length === 0 && !loading ? (
                <div className="col-span-full">
                  <EmptyState title="No plans created" description="Add a SaaS tier to start onboarding cafes." />
                </div>
              ) : (
                plans.map((p) => (
                  <div
                    key={p.plan_id}
                    className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 shadow-[var(--shadow-card)] flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h2 className="text-lg font-bold">{p.name}</h2>
                          <p className="text-xs font-mono text-[var(--text-muted)]">
                            {p.slug}
                          </p>
                        </div>
                        <Badge tone={p.is_active ? 'success' : 'neutral'}>
                          {p.is_active ? 'Active' : 'Inactive'}
                        </Badge>
                      </div>
                      {p.description && (
                        <p className="text-sm text-[var(--text-muted)]">
                          {p.description}
                        </p>
                      )}
                      <div className="rounded-xl bg-[var(--surface-bg)] border border-[var(--surface-border)] p-3 grid grid-cols-2 gap-2 text-sm">
                        <div>
                          <p className="text-xs text-[var(--text-muted)]">Monthly</p>
                          <p className="font-bold">{formatCurrency(p.price_monthly, 'INR')}</p>
                        </div>
                        <div>
                          <p className="text-xs text-[var(--text-muted)]">Yearly</p>
                          <p className="font-bold">{formatCurrency(p.price_yearly, 'INR')}</p>
                        </div>
                        <div>
                          <p className="text-xs text-[var(--text-muted)]">Commission</p>
                          <p className="font-semibold">{p.commission_percent}%</p>
                        </div>
                        <div>
                          <p className="text-xs text-[var(--text-muted)]">Trial Days</p>
                          <p className="font-semibold">{p.trial_days} days</p>
                        </div>
                      </div>

                      <div className="text-xs space-y-1 text-[var(--text-secondary)]">
                        <p className="font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          Plan Limits
                        </p>
                        <p>
                          Max Items: <strong>{p.limits?.max_items ?? 'Unlimited'}</strong> · Max Staff:{' '}
                          <strong>{p.limits?.max_staff ?? 'Unlimited'}</strong> · Max Outlets:{' '}
                          <strong>{p.limits?.max_outlets ?? 'Unlimited'}</strong>
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(p.feature_flags || {})
                          .filter(([, val]) => Boolean(val))
                          .map(([flag]) => (
                            <Badge key={flag} tone="info">
                              {flag}
                            </Badge>
                          ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--surface-border)]">
                      <Button
                        size="sm"
                        variant="outline"
                        leftIcon={<Edit2 className="h-3.5 w-3.5" />}
                        onClick={() => openEditPlan(p)}
                      >
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-[#b91c1c]"
                        onClick={() => handleDeletePlan(p)}
                      >
                        Deactivate / Delete
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'subscriptions' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <Select
                  containerClassName="w-56"
                  value={subStatusFilter}
                  onChange={(e) => {
                    setSubStatusFilter(e.target.value)
                    setSubOffset(0)
                  }}
                >
                  <option value="">All Subscription Statuses</option>
                  <option value="trial">Trial</option>
                  <option value="active">Active</option>
                  <option value="past_due">Past Due (Grace)</option>
                  <option value="expired">Expired (Read-only)</option>
                  <option value="cancelled">Cancelled</option>
                </Select>
              </div>
              <Table
                columns={subColumns}
                rows={subscriptions}
                rowKey={(s) => s.subscription_id}
                loading={loading}
                pagination={{
                  total: subTotal,
                  limit: 20,
                  offset: subOffset,
                  onPageChange: setSubOffset,
                }}
                emptyState={
                  <EmptyState
                    title="No subscriptions found"
                    description="Assign a subscription plan to a cafe to begin tracking billing cycles."
                  />
                }
              />
            </div>
          )}

          {activeTab === 'invoices' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <Select
                  containerClassName="w-56"
                  value={invStatusFilter}
                  onChange={(e) => {
                    setInvStatusFilter(e.target.value)
                    setInvOffset(0)
                  }}
                >
                  <option value="">All Invoice Statuses</option>
                  <option value="pending">Pending</option>
                  <option value="paid">Paid</option>
                  <option value="failed">Failed</option>
                  <option value="void">Void</option>
                </Select>
              </div>
              <Table
                columns={invoiceColumns}
                rows={invoices}
                rowKey={(inv) => inv.invoice_id}
                loading={loading}
                pagination={{
                  total: invTotal,
                  limit: 20,
                  offset: invOffset,
                  onPageChange: setInvOffset,
                }}
                emptyState={
                  <EmptyState
                    title="No invoices found"
                    description="Invoices are automatically generated on subscription assignment/upgrade or created manually."
                  />
                }
              />
            </div>
          )}

          {activeTab === 'coupons' && (
            <Table
              columns={couponColumns}
              rows={coupons}
              rowKey={(c) => c.coupon_id}
              loading={loading}
              emptyState={
                <EmptyState
                  title="No subscription coupons"
                  description="Create promotional percentage or flat discount codes for tenant onboarding."
                />
              }
            />
          )}
        </>
      )}

      {/* Plan Modal */}
      <Modal
        open={planModalOpen}
        onClose={() => setPlanModalOpen(false)}
        title={planForm.plan_id ? 'Edit Subscription Plan' : 'Create Subscription Plan'}
        size="lg"
      >
        <form onSubmit={handleSavePlan} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Plan Name"
              required
              value={planForm.name}
              onChange={(e) => setPlanForm((p) => ({ ...p, name: e.target.value }))}
            />
            <Input
              label="Slug (optional)"
              value={planForm.slug}
              onChange={(e) => setPlanForm((p) => ({ ...p, slug: e.target.value }))}
            />
            <Input
              label="Monthly Price (INR)"
              type="number"
              step="0.01"
              min="0"
              required
              value={planForm.price_monthly}
              onChange={(e) => setPlanForm((p) => ({ ...p, price_monthly: e.target.value }))}
            />
            <Input
              label="Yearly Price (INR)"
              type="number"
              step="0.01"
              min="0"
              required
              value={planForm.price_yearly}
              onChange={(e) => setPlanForm((p) => ({ ...p, price_yearly: e.target.value }))}
            />
            <Input
              label="Commission %"
              type="number"
              step="0.01"
              min="0"
              max="100"
              value={planForm.commission_percent}
              onChange={(e) => setPlanForm((p) => ({ ...p, commission_percent: e.target.value }))}
            />
            <Input
              label="Trial Days"
              type="number"
              min="0"
              value={planForm.trial_days}
              onChange={(e) => setPlanForm((p) => ({ ...p, trial_days: e.target.value }))}
            />
          </div>

          <Textarea
            label="Description"
            rows={2}
            value={planForm.description}
            onChange={(e) => setPlanForm((p) => ({ ...p, description: e.target.value }))}
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input
              label="Max Menu Items"
              type="number"
              min="0"
              placeholder="Blank = unlimited"
              value={planForm.max_items}
              onChange={(e) => setPlanForm((p) => ({ ...p, max_items: e.target.value }))}
            />
            <Input
              label="Max Staff"
              type="number"
              min="0"
              placeholder="Blank = unlimited"
              value={planForm.max_staff}
              onChange={(e) => setPlanForm((p) => ({ ...p, max_staff: e.target.value }))}
            />
            <Input
              label="Max Outlets"
              type="number"
              min="1"
              placeholder="Blank = unlimited"
              value={planForm.max_outlets}
              onChange={(e) => setPlanForm((p) => ({ ...p, max_outlets: e.target.value }))}
            />
          </div>

          <div className="rounded-xl border border-[var(--surface-border)] p-3 space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Feature Flags
            </p>
            <div className="grid grid-cols-2 gap-2 text-sm">
              {[
                ['qr_ordering', 'QR Ordering'],
                ['custom_branding', 'Custom Branding'],
                ['food_court_enabled', 'Food Court Ready'],
                ['analytics_export', 'Analytics CSV Export'],
                ['is_active', 'Plan Active'],
              ].map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(planForm[key])}
                    onChange={(e) => setPlanForm((p) => ({ ...p, [key]: e.target.checked }))}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setPlanModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save Plan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Assign Subscription Modal */}
      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="Assign Subscription to Cafe"
      >
        <form onSubmit={handleAssignSub} className="space-y-4">
          <Select
            label="Cafe"
            required
            value={assignForm.cafe_id}
            onChange={(e) => setAssignForm((p) => ({ ...p, cafe_id: e.target.value }))}
          >
            <option value="">Select cafe...</option>
            {cafes.map((c) => (
              <option key={c.cafe_id} value={c.cafe_id}>
                {c.name} (#{c.cafe_id})
              </option>
            ))}
          </Select>

          <Select
            label="Plan"
            required
            value={assignForm.plan_id}
            onChange={(e) => setAssignForm((p) => ({ ...p, plan_id: e.target.value }))}
          >
            <option value="">Select plan...</option>
            {plans.map((pl) => (
              <option key={pl.plan_id} value={pl.plan_id}>
                {pl.name} — {formatCurrency(pl.price_monthly)}/mo
              </option>
            ))}
          </Select>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label="Billing Cycle"
              value={assignForm.billing_cycle}
              onChange={(e) => setAssignForm((p) => ({ ...p, billing_cycle: e.target.value }))}
            >
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
            </Select>
            <Input
              label="Commission % Override"
              type="number"
              step="0.01"
              placeholder="Plan default"
              value={assignForm.commission_percent}
              onChange={(e) =>
                setAssignForm((p) => ({ ...p, commission_percent: e.target.value }))
              }
            />
            <Input
              label="Coupon Code (optional)"
              value={assignForm.coupon_code}
              onChange={(e) => setAssignForm((p) => ({ ...p, coupon_code: e.target.value }))}
            />
            <Input
              label="Billing GSTIN (optional)"
              value={assignForm.billing_gstin}
              onChange={(e) => setAssignForm((p) => ({ ...p, billing_gstin: e.target.value }))}
            />
          </div>

          <div className="flex flex-wrap gap-4 text-sm">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={assignForm.start_as_trial}
                onChange={(e) =>
                  setAssignForm((p) => ({ ...p, start_as_trial: e.target.checked }))
                }
              />
              Start as Trial
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={assignForm.generate_invoice}
                onChange={(e) =>
                  setAssignForm((p) => ({ ...p, generate_invoice: e.target.checked }))
                }
              />
              Generate GST Invoice
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setAssignOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Assign Subscription
            </Button>
          </div>
        </form>
      </Modal>

      {/* Change Plan Modal */}
      <Modal
        open={Boolean(changePlanSub)}
        onClose={() => setChangePlanSub(null)}
        title={`Change Plan — ${changePlanSub?.cafe_name || ''}`}
      >
        <form onSubmit={handleChangePlan} className="space-y-4">
          <Select
            label="Target Plan"
            required
            value={changePlanForm.plan_id}
            onChange={(e) => setChangePlanForm((p) => ({ ...p, plan_id: e.target.value }))}
          >
            {plans.map((pl) => (
              <option key={pl.plan_id} value={pl.plan_id}>
                {pl.name} ({formatCurrency(pl.price_monthly)}/mo · {formatCurrency(pl.price_yearly)}
                /yr)
              </option>
            ))}
          </Select>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label="Billing Cycle"
              value={changePlanForm.billing_cycle}
              onChange={(e) =>
                setChangePlanForm((p) => ({ ...p, billing_cycle: e.target.value }))
              }
            >
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
            </Select>
            <Input
              label="Commission % Override"
              type="number"
              step="0.01"
              value={changePlanForm.commission_percent}
              onChange={(e) =>
                setChangePlanForm((p) => ({ ...p, commission_percent: e.target.value }))
              }
            />
          </div>

          <Input
            label="Coupon Code (optional)"
            value={changePlanForm.coupon_code}
            onChange={(e) => setChangePlanForm((p) => ({ ...p, coupon_code: e.target.value }))}
          />

          <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={changePlanForm.generate_invoice}
              onChange={(e) =>
                setChangePlanForm((p) => ({ ...p, generate_invoice: e.target.checked }))
              }
            />
            Generate upgrade/renewal GST invoice
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setChangePlanSub(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Update Plan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Extend Subscription Modal */}
      <Modal
        open={Boolean(extendSub)}
        onClose={() => setExtendSub(null)}
        title={`Extend Subscription — ${extendSub?.cafe_name || ''}`}
        size="sm"
      >
        <form onSubmit={handleExtend} className="space-y-4">
          <Input
            label="Extend By Days"
            type="number"
            min="1"
            max="3650"
            required
            value={extendDays}
            onChange={(e) => setExtendDays(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setExtendSub(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Extend Period
            </Button>
          </div>
        </form>
      </Modal>

      {/* Mark Past Due Modal */}
      <Modal
        open={Boolean(pastDueSub)}
        onClose={() => setPastDueSub(null)}
        title={`Mark Past Due — ${pastDueSub?.cafe_name || ''}`}
        size="sm"
      >
        <form onSubmit={handlePastDue} className="space-y-4">
          <Input
            label="Grace Window (Days)"
            type="number"
            min="0"
            max="90"
            value={graceDays}
            onChange={(e) => setGraceDays(e.target.value)}
          />
          <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={createFailedInvoice}
              onChange={(e) => setCreateFailedInvoice(e.target.checked)}
            />
            Record a failed renewal GST invoice
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPastDueSub(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={saving}>
              Confirm Past Due
            </Button>
          </div>
        </form>
      </Modal>

      {/* Manual Invoice Modal */}
      <Modal
        open={invoiceModalOpen}
        onClose={() => setInvoiceModalOpen(false)}
        title="Create GST Invoice"
      >
        <form onSubmit={handleCreateInvoice} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label="Cafe"
              required
              value={invoiceForm.cafe_id}
              onChange={(e) => setInvoiceForm((p) => ({ ...p, cafe_id: e.target.value }))}
            >
              <option value="">Select cafe...</option>
              {cafes.map((c) => (
                <option key={c.cafe_id} value={c.cafe_id}>
                  {c.name} (#{c.cafe_id})
                </option>
              ))}
            </Select>
            <Select
              label="Plan (optional)"
              value={invoiceForm.plan_id}
              onChange={(e) => setInvoiceForm((p) => ({ ...p, plan_id: e.target.value }))}
            >
              <option value="">None / Custom</option>
              {plans.map((pl) => (
                <option key={pl.plan_id} value={pl.plan_id}>
                  {pl.name}
                </option>
              ))}
            </Select>
            <Input
              label="Subtotal (INR)"
              type="number"
              step="0.01"
              min="0"
              required
              value={invoiceForm.subtotal}
              onChange={(e) => setInvoiceForm((p) => ({ ...p, subtotal: e.target.value }))}
            />
            <Input
              label="GST %"
              type="number"
              step="0.01"
              min="0"
              value={invoiceForm.gst_percent}
              onChange={(e) => setInvoiceForm((p) => ({ ...p, gst_percent: e.target.value }))}
            />
            <Input
              label="Coupon Code (optional)"
              value={invoiceForm.coupon_code}
              onChange={(e) => setInvoiceForm((p) => ({ ...p, coupon_code: e.target.value }))}
            />
            <Input
              label="Billing GSTIN (optional)"
              value={invoiceForm.billing_gstin}
              onChange={(e) => setInvoiceForm((p) => ({ ...p, billing_gstin: e.target.value }))}
            />
            <Select
              label="Initial Status"
              value={invoiceForm.status}
              onChange={(e) => setInvoiceForm((p) => ({ ...p, status: e.target.value }))}
            >
              <option value="pending">Pending</option>
              <option value="paid">Paid</option>
              <option value="failed">Failed</option>
            </Select>
          </div>
          <Textarea
            label="Notes"
            rows={2}
            value={invoiceForm.notes}
            onChange={(e) => setInvoiceForm((p) => ({ ...p, notes: e.target.value }))}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setInvoiceModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Issue Invoice
            </Button>
          </div>
        </form>
      </Modal>

      {/* Invoice GST Breakdown Modal */}
      <Modal
        open={Boolean(viewInvoice)}
        onClose={() => setViewInvoice(null)}
        title={`Tax Invoice ${viewInvoice?.invoice_number || ''}`}
      >
        {viewInvoice && (
          <div className="space-y-4 text-sm">
            <div className="rounded-xl bg-[var(--surface-bg)] border border-[var(--surface-border)] p-4 grid grid-cols-2 gap-3">
              <div>
                <p className="text-xs text-[var(--text-muted)]">Billed To</p>
                <p className="font-bold">
                  {viewInvoice.cafe_name || `Cafe #${viewInvoice.cafe_id}`}
                </p>
                <p className="text-xs">GSTIN: {viewInvoice.billing_gstin || 'Unregistered'}</p>
              </div>
              <div className="text-right">
                <p className="text-xs text-[var(--text-muted)]">Invoice Status</p>
                <Badge tone={INVOICE_STATUS_TONES[viewInvoice.status] || 'neutral'}>
                  {viewInvoice.status.toUpperCase()}
                </Badge>
                <p className="mt-1 text-xs">{formatDateTime(viewInvoice.created_at)}</p>
              </div>
            </div>

            <div className="space-y-2 border-t border-b border-[var(--surface-border)] py-3">
              {viewInvoice.line_items?.length > 0 ? (
                viewInvoice.line_items.map((line, idx) => (
                  <div key={idx} className="flex justify-between gap-2">
                    <span>{line.label}</span>
                    <span>
                      {line.amount < 0
                        ? `-${formatCurrency(Math.abs(line.amount), viewInvoice.currency)}`
                        : formatCurrency(line.amount, viewInvoice.currency)}
                    </span>
                  </div>
                ))
              ) : (
                <div className="flex justify-between">
                  <span>Subscription / Plan Subtotal ({viewInvoice.plan_name || 'Service'})</span>
                  <span>{formatCurrency(viewInvoice.subtotal, viewInvoice.currency)}</span>
                </div>
              )}
              {Number(viewInvoice.discount_amount) > 0 && (
                <div className="flex justify-between text-[#15803d] dark:text-[#86efac]">
                  <span>Coupon Discount ({viewInvoice.coupon_code})</span>
                  <span>-{formatCurrency(viewInvoice.discount_amount, viewInvoice.currency)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>CGST ({Number(viewInvoice.gst_percent) / 2}%)</span>
                <span>{formatCurrency(viewInvoice.cgst_amount, viewInvoice.currency)}</span>
              </div>
              <div className="flex justify-between">
                <span>SGST ({Number(viewInvoice.gst_percent) / 2}%)</span>
                <span>{formatCurrency(viewInvoice.sgst_amount, viewInvoice.currency)}</span>
              </div>
              <div className="flex justify-between font-bold text-base pt-2 border-t border-[var(--surface-border)]">
                <span>Total Invoice Amount</span>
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

      {/* Coupon Modal */}
      <Modal
        open={couponModalOpen}
        onClose={() => setCouponModalOpen(false)}
        title={couponForm.coupon_id ? 'Edit Coupon' : 'Create Subscription Coupon'}
      >
        <form onSubmit={handleSaveCoupon} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Coupon Code"
              required
              placeholder="LAUNCH25"
              value={couponForm.code}
              onChange={(e) => setCouponForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
            />
            <Select
              label="Discount Type"
              value={couponForm.type}
              onChange={(e) => setCouponForm((p) => ({ ...p, type: e.target.value }))}
            >
              <option value="percent">Percent (%)</option>
              <option value="flat">Flat Amount (INR)</option>
            </Select>
            <Input
              label="Value"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={couponForm.value}
              onChange={(e) => setCouponForm((p) => ({ ...p, value: e.target.value }))}
            />
            <Input
              label="Usage Limit (blank = unlimited)"
              type="number"
              min="1"
              value={couponForm.usage_limit}
              onChange={(e) => setCouponForm((p) => ({ ...p, usage_limit: e.target.value }))}
            />
            <Input
              label="Valid From"
              type="datetime-local"
              value={couponForm.valid_from}
              onChange={(e) => setCouponForm((p) => ({ ...p, valid_from: e.target.value }))}
            />
            <Input
              label="Valid Until"
              type="datetime-local"
              value={couponForm.valid_to}
              onChange={(e) => setCouponForm((p) => ({ ...p, valid_to: e.target.value }))}
            />
          </div>

          <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={couponForm.is_active}
              onChange={(e) => setCouponForm((p) => ({ ...p, is_active: e.target.checked }))}
            />
            Coupon Active
          </label>

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCouponModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save Coupon
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

