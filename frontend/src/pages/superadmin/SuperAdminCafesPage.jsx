import { useCallback, useEffect, useState } from 'react'
import {
  Ban,
  CheckCircle2,
  Download,
  Edit2,
  KeyRound,
  LogIn,
  LogOut,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Store,
  Trash2,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useNavigate } from 'react-router-dom'
import { superAdminApi } from '../../api'
import { QrCode } from 'lucide-react'
import { Badge, Button, Drawer, EmptyState, ErrorState, Input, Modal, Select, Table, Textarea } from '../../components'
import { downloadBlob } from '../../utils/fileDownload'
import { useDebounce } from '../../hooks/useDebounce'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { useAuthStore } from '../../store/authStore'
import { parseApiError } from '../../utils/apiErrors'
import { formatDateTime } from '../../utils/formatters'

export function SuperAdminCafesPage() {
  useDocumentTitle('Cafes & Tenants — Super Admin')
  const navigate = useNavigate()
  const { user: currentUser, startImpersonation } = useAuthStore()
  const platformRole = currentUser?.platform_role || 'super_admin'
  const isSuper = platformRole === 'super_admin'
  const canSupport = platformRole === 'super_admin' || platformRole === 'support_admin'

  const [cafes, setCafes] = useState([])
  const [plans, setPlans] = useState([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const limit = 20

  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search, 300)
  const [statusFilter, setStatusFilter] = useState('')
  const [subFilter, setSubFilter] = useState('')

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Create/Edit Modal
  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState({
    cafe_name: '',
    owner_name: '',
    email: '',
    password: '',
    phone: '',
    address: '',
    cuisine: '',
    currency: 'INR',
    tax_percent: '5.00',
    plan_id: '',
  })
  const [creating, setCreating] = useState(false)

  // Detail Drawer
  const [detailData, setDetailData] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [editForm, setEditForm] = useState(null)
  const [savingEdit, setSavingEdit] = useState(false)

  // Actions state
  const [suspendBlockOrders, setSuspendBlockOrders] = useState(false)
  const [suspendReason, setSuspendReason] = useState('')
  const [newOwnerPassword, setNewOwnerPassword] = useState('')
  const [noteInput, setNoteInput] = useState('')
  const [busyAction, setBusyAction] = useState('')

  const loadCafes = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = { limit, offset }
      if (debouncedSearch.trim()) params.search = debouncedSearch.trim()
      if (statusFilter) params.status = statusFilter
      if (subFilter) params.subscription_status = subFilter
      const [cafeRes, planRes] = await Promise.all([
        superAdminApi.listCafes(params),
        superAdminApi.listPlans().catch(() => ({ plans: [] })),
      ])
      setCafes(cafeRes.cafes || [])
      setTotal(cafeRes.total || 0)
      setPlans(planRes.plans || [])
    } catch (err) {
      setError(parseApiError(err, 'Failed to load cafes').message)
    } finally {
      setLoading(false)
    }
  }, [offset, debouncedSearch, statusFilter, subFilter])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadCafes()
    })
    return () => {
      active = false
    }
  }, [loadCafes])

  const openDetail = async (cafeId) => {
    setDetailLoading(true)
    try {
      const res = await superAdminApi.getCafe(cafeId)
      setDetailData(res)
      setEditForm({
        name: res.cafe.name || '',
        owner_name: res.cafe.owner_name || '',
        phone: res.cafe.phone || '',
        email: res.cafe.email || '',
        cuisine: res.cafe.cuisine || '',
        address: res.cafe.address || '',
        tax_percent: String(res.cafe.tax_percent ?? 5),
        block_customer_orders: Boolean(res.cafe.block_customer_orders),
        feature_overrides: res.cafe.feature_overrides || {},
      })
      setSuspendBlockOrders(Boolean(res.cafe.block_customer_orders))
      setSuspendReason(res.cafe.suspension_reason || '')
      setNewOwnerPassword('')
      setNoteInput('')
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to load cafe details').message)
    } finally {
      setDetailLoading(false)
    }
  }

  const handleCreateCafe = async (e) => {
    e.preventDefault()
    setCreating(true)
    try {
      const payload = {
        cafe_name: createForm.cafe_name.trim(),
        owner_name: createForm.owner_name.trim(),
        email: createForm.email.trim(),
        password: createForm.password,
        phone: createForm.phone.trim() || null,
        address: createForm.address.trim() || null,
        cuisine: createForm.cuisine.trim() || null,
        currency: createForm.currency,
        tax_percent: Number(createForm.tax_percent || 5),
      }
      if (createForm.plan_id) payload.plan_id = Number(createForm.plan_id)
      await superAdminApi.createCafe(payload)
      toast.success('Cafe created')
      setCreateOpen(false)
      setCreateForm({
        cafe_name: '',
        owner_name: '',
        email: '',
        password: '',
        phone: '',
        address: '',
        cuisine: '',
        currency: 'INR',
        tax_percent: '5.00',
        plan_id: '',
      })
      await loadCafes()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to create cafe').message)
    } finally {
      setCreating(false)
    }
  }

  const handleSaveEdit = async (e) => {
    e.preventDefault()
    if (!detailData?.cafe) return
    setSavingEdit(true)
    try {
      await superAdminApi.updateCafe(detailData.cafe.cafe_id, {
        name: editForm.name.trim(),
        owner_name: editForm.owner_name.trim(),
        phone: editForm.phone.trim() || null,
        email: editForm.email.trim() || null,
        cuisine: editForm.cuisine.trim() || null,
        address: editForm.address.trim() || null,
        tax_percent: Number(editForm.tax_percent || 0),
        block_customer_orders: Boolean(editForm.block_customer_orders),
        feature_overrides: editForm.feature_overrides,
      })
      toast.success('Cafe updated')
      await Promise.all([openDetail(detailData.cafe.cafe_id), loadCafes()])
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to update cafe').message)
    } finally {
      setSavingEdit(false)
    }
  }

  const runCafeAction = async (actionKey, fn, successMsg) => {
    if (!detailData?.cafe) return
    setBusyAction(actionKey)
    try {
      await fn()
      toast.success(successMsg)
      await Promise.all([openDetail(detailData.cafe.cafe_id), loadCafes()])
    } catch (err) {
      toast.error(parseApiError(err, 'Action failed').message)
    } finally {
      setBusyAction('')
    }
  }

  const handleImpersonate = async () => {
    if (!detailData?.cafe) return
    setBusyAction('impersonate')
    try {
      const res = await superAdminApi.impersonateCafeOwner(detailData.cafe.cafe_id)
      const targetPortal = startImpersonation({
        token: res.access_token,
        user: res.user,
        cafe: res.cafe,
        impersonatedBy: res.impersonated_by,
      })
      toast.success(`Viewing as ${res.cafe?.name || res.user.email}`)
      navigate(targetPortal === 'stall' ? '/stall/console' : '/owner', { replace: true })
    } catch (err) {
      toast.error(parseApiError(err, 'Impersonation failed').message)
    } finally {
      setBusyAction('')
    }
  }

  const handleExport = async () => {
    if (!detailData?.cafe) return
    try {
      const res = await superAdminApi.exportCafeData(detailData.cafe.cafe_id)
      const blob = new Blob([JSON.stringify(res.export, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `cafe-${detailData.cafe.cafe_id}-export.json`
      a.click()
      URL.revokeObjectURL(url)
      toast.success('Cafe data exported')
    } catch (err) {
      toast.error(parseApiError(err, 'Export failed').message)
    }
  }

  const columns = [
    {
      key: 'name',
      header: 'Cafe',
      render: (r) => (
        <div>
          <p className="font-bold">{r.name}</p>
          <p className="text-xs text-[var(--text-muted)]">
            {r.owner_name} • /{r.slug}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <Badge
          tone={
            r.status === 'active'
              ? 'success'
              : r.status === 'suspended'
                ? 'warning'
                : r.status === 'pending_approval'
                  ? 'info'
                  : 'danger'
          }
          dot
        >
          {r.status}
        </Badge>
      ),
    },
    {
      key: 'subscription',
      header: 'Plan / Sub',
      render: (r) =>
        r.subscription ? (
          <div className="space-y-0.5">
            <span className="font-semibold text-xs">{r.subscription.plan?.name}</span>
            <div>
              <Badge
                tone={
                  r.subscription.status === 'active'
                    ? 'success'
                    : r.subscription.status === 'trial'
                      ? 'info'
                      : 'warning'
                }
              >
                {r.subscription.status}
              </Badge>
            </div>
          </div>
        ) : (
          <span className="text-xs text-[var(--text-muted)]">No Plan</span>
        ),
    },
    {
      key: 'counts',
      header: 'Usage',
      render: (r) => (
        <span className="text-xs text-[var(--text-muted)]">
          {r.items_count ?? 0} items • {r.staff_count ?? 0} staff • {r.orders_count ?? 0} orders
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Inspect',
      headerClassName: 'text-right',
      cellClassName: 'text-right',
      render: (r) => (
        <Button variant="outline" size="sm" onClick={() => openDetail(r.cafe_id)}>
          Manage
        </Button>
      ),
    },
  ]

  const cafe = detailData?.cafe

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Cafes & Tenants</h1>
          <p className="text-sm text-[var(--text-muted)]">
            Approve registrations, suspend/reactivate tenants, impersonate owners, and export data.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={loadCafes}
            leftIcon={<RefreshCw className="h-4 w-4" />}
          >
            Refresh
          </Button>
          {isSuper && (
            <Button size="sm" onClick={() => setCreateOpen(true)} leftIcon={<Plus className="h-4 w-4" />}>
              Create Cafe
            </Button>
          )}
        </div>
      </div>

      <section className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] shadow-[var(--shadow-card)] p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="h-4 w-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setOffset(0)
              setSearch(e.target.value)
            }}
            placeholder="Search name, owner, slug, email..."
            className="w-full rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-bg)] text-[var(--text-primary)] pl-10 pr-4 py-2 text-sm min-h-[42px] focus:border-[var(--bb-primary)] focus:outline-none"
          />
        </div>
        <Select
          value={statusFilter}
          onChange={(e) => {
            setOffset(0)
            setStatusFilter(e.target.value)
          }}
        >
          <option value="">All Cafe Statuses</option>
          <option value="active">Active</option>
          <option value="pending_approval">Pending Approval</option>
          <option value="suspended">Suspended</option>
          <option value="rejected">Rejected</option>
          <option value="deleted">Soft Deleted</option>
        </Select>
        <Select
          value={subFilter}
          onChange={(e) => {
            setOffset(0)
            setSubFilter(e.target.value)
          }}
        >
          <option value="">All Subscription Statuses</option>
          <option value="active">Active Sub</option>
          <option value="trial">Trial</option>
          <option value="past_due">Past Due</option>
          <option value="expired">Expired</option>
        </Select>
      </section>

      {error ? (
        <ErrorState title="Could not load cafes" message={error} onRetry={loadCafes} />
      ) : (
        <Table
          columns={columns}
          rows={cafes}
          rowKey={(r) => r.cafe_id}
          loading={loading}
          pagination={{ total, limit, offset, onPageChange: setOffset }}
          emptyState={<EmptyState icon={Store} title="No matching cafes found" />}
        />
      )}

      {/* Create Cafe Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Tenant Cafe"
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="sa-create-cafe" loading={creating}>
              Create Cafe
            </Button>
          </>
        }
      >
        <form id="sa-create-cafe" onSubmit={handleCreateCafe} className="space-y-3.5">
          <Input
            label="Cafe Name"
            value={createForm.cafe_name}
            onChange={(e) => setCreateForm((f) => ({ ...f, cafe_name: e.target.value }))}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Owner Name"
              value={createForm.owner_name}
              onChange={(e) => setCreateForm((f) => ({ ...f, owner_name: e.target.value }))}
              required
            />
            <Input
              label="Owner Login Email"
              type="email"
              value={createForm.email}
              onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Initial Password"
              type="password"
              value={createForm.password}
              onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))}
              required
            />
            <Select
              label="Assign Initial Plan (optional)"
              value={createForm.plan_id}
              onChange={(e) => setCreateForm((f) => ({ ...f, plan_id: e.target.value }))}
            >
              <option value="">No plan</option>
              {plans.map((p) => (
                <option key={p.plan_id} value={p.plan_id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Cuisine"
              value={createForm.cuisine}
              onChange={(e) => setCreateForm((f) => ({ ...f, cuisine: e.target.value }))}
            />
            <Input
              label="Phone"
              value={createForm.phone}
              onChange={(e) => setCreateForm((f) => ({ ...f, phone: e.target.value }))}
            />
          </div>
          <Textarea
            label="Address"
            rows={2}
            value={createForm.address}
            onChange={(e) => setCreateForm((f) => ({ ...f, address: e.target.value }))}
          />
        </form>
      </Modal>

      {/* Cafe Detail Drawer */}
      <Drawer
        open={Boolean(detailData) || detailLoading}
        onClose={() => setDetailData(null)}
        title={cafe ? `${cafe.name} (#${cafe.cafe_id})` : 'Loading Cafe...'}
        subtitle={cafe ? `/${cafe.slug} • Status: ${cafe.status}` : ''}
        width="xl"
      >
        {cafe && (
          <div className="space-y-6">
            {/* Quick Actions */}
            {canSupport && (
              <div className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-bg)] p-4 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Tenant Actions
                </p>
                <div className="flex flex-wrap gap-2">
                  {cafe.status === 'pending_approval' && (
                    <>
                      <Button
                        size="sm"
                        variant="success"
                        loading={busyAction === 'approve'}
                        onClick={() =>
                          runCafeAction(
                            'approve',
                            () => superAdminApi.approveCafe(cafe.cafe_id),
                            'Cafe approved',
                          )
                        }
                        leftIcon={<CheckCircle2 className="h-4 w-4" />}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        loading={busyAction === 'reject'}
                        onClick={() =>
                          runCafeAction(
                            'reject',
                            () => superAdminApi.rejectCafe(cafe.cafe_id),
                            'Cafe rejected',
                          )
                        }
                      >
                        Reject
                      </Button>
                    </>
                  )}

                  {cafe.status !== 'suspended' && cafe.status !== 'deleted' && (
                    <Button
                      size="sm"
                      variant="outline"
                      loading={busyAction === 'suspend'}
                      onClick={() =>
                        runCafeAction(
                          'suspend',
                          () =>
                            superAdminApi.suspendCafe(cafe.cafe_id, {
                              reason: suspendReason,
                              block_customer_orders: suspendBlockOrders,
                            }),
                          'Cafe suspended',
                        )
                      }
                      leftIcon={<Ban className="h-4 w-4" />}
                    >
                      Suspend
                    </Button>
                  )}

                  {(cafe.status === 'suspended' || !cafe.is_active) && cafe.status !== 'deleted' && (
                    <Button
                      size="sm"
                      variant="success"
                      loading={busyAction === 'reactivate'}
                      onClick={() =>
                        runCafeAction(
                          'reactivate',
                          () => superAdminApi.reactivateCafe(cafe.cafe_id),
                          'Cafe reactivated',
                        )
                      }
                      leftIcon={<CheckCircle2 className="h-4 w-4" />}
                    >
                      Reactivate
                    </Button>
                  )}

                  {isSuper && cafe.status !== 'deleted' && (
                    <Button
                      size="sm"
                      variant="danger"
                      loading={busyAction === 'delete'}
                      onClick={() =>
                        runCafeAction(
                          'delete',
                          () => superAdminApi.softDeleteCafe(cafe.cafe_id, { retention_days: 30 }),
                          'Cafe soft-deleted (30d retention)',
                        )
                      }
                      leftIcon={<Trash2 className="h-4 w-4" />}
                    >
                      Soft Delete
                    </Button>
                  )}

                  {isSuper && cafe.status === 'deleted' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={busyAction === 'restore'}
                      onClick={() =>
                        runCafeAction(
                          'restore',
                          () => superAdminApi.restoreCafe(cafe.cafe_id),
                          'Cafe restored',
                        )
                      }
                      leftIcon={<RotateCcw className="h-4 w-4" />}
                    >
                      Restore
                    </Button>
                  )}

                  <Button
                    size="sm"
                    variant="outline"
                    loading={busyAction === 'logout'}
                    onClick={() =>
                      runCafeAction(
                        'logout',
                        () => superAdminApi.forceLogoutCafe(cafe.cafe_id),
                        'Forced logout for cafe staff',
                      )
                    }
                    leftIcon={<LogOut className="h-4 w-4" />}
                  >
                    Force Logout
                  </Button>

                  {cafe.status === 'active' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={busyAction === 'impersonate'}
                      onClick={handleImpersonate}
                      leftIcon={<LogIn className="h-4 w-4" />}
                    >
                      Impersonate Owner
                    </Button>
                  )}

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      try {
                        const blob = await superAdminApi.downloadCafeQrPngBlob(cafe.cafe_id)
                        downloadBlob(
                          blob,
                          `${cafe.outlet_type === 'stall' ? 'stall' : 'cafe'}-${cafe.cafe_id}-qr.png`,
                        )
                        toast.success('QR PNG downloaded')
                      } catch (err) {
                        toast.error(parseApiError(err, 'Failed to download QR').message)
                      }
                    }}
                    leftIcon={<QrCode className="h-4 w-4" />}
                  >
                    QR PNG
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleExport}
                    leftIcon={<Download className="h-4 w-4" />}
                  >
                    Export JSON
                  </Button>
                </div>

                {cafe.status !== 'suspended' && (
                  <div className="pt-2 border-t border-[var(--surface-border)] space-y-2">
                    <Input
                      placeholder="Optional suspension reason..."
                      value={suspendReason}
                      onChange={(e) => setSuspendReason(e.target.value)}
                    />
                    <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={suspendBlockOrders}
                        onChange={(e) => setSuspendBlockOrders(e.target.checked)}
                        className="h-4 w-4 accent-[var(--bb-primary)]"
                      />
                      Also block customer ordering when suspended (unchecked keeps customer QR ordering active)
                    </label>
                  </div>
                )}
              </div>
            )}

            {/* Reset Owner Password */}
            {canSupport && (
              <div className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-4 space-y-3">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-[var(--bb-primary)]" />
                  Reset Owner Password
                </h3>
                <div className="flex gap-2">
                  <Input
                    type="password"
                    placeholder="New password (min 6 chars)"
                    value={newOwnerPassword}
                    onChange={(e) => setNewOwnerPassword(e.target.value)}
                    containerClassName="flex-1"
                  />
                  <Button
                    size="sm"
                    loading={busyAction === 'reset_pw'}
                    onClick={() => {
                      if (newOwnerPassword.length < 6) {
                        toast.error('Password must be at least 6 characters')
                        return
                      }
                      runCafeAction(
                        'reset_pw',
                        () =>
                          superAdminApi.resetOwnerPassword(cafe.cafe_id, {
                            new_password: newOwnerPassword,
                          }),
                        'Owner password reset',
                      )
                    }}
                  >
                    Reset
                  </Button>
                </div>
              </div>
            )}

            {/* Edit Cafe & Feature Flags */}
            {isSuper && editForm && (
              <form
                onSubmit={handleSaveEdit}
                className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-4 space-y-3"
              >
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Edit2 className="h-4 w-4 text-[var(--bb-primary)]" />
                  Edit Profile & Feature Overrides
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="Cafe Name"
                    value={editForm.name}
                    onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                  />
                  <Input
                    label="Owner Name"
                    value={editForm.owner_name}
                    onChange={(e) => setEditForm((f) => ({ ...f, owner_name: e.target.value }))}
                  />
                  <Input
                    label="Cuisine"
                    value={editForm.cuisine}
                    onChange={(e) => setEditForm((f) => ({ ...f, cuisine: e.target.value }))}
                  />
                  <Input
                    label="Tax %"
                    type="number"
                    step="0.01"
                    value={editForm.tax_percent}
                    onChange={(e) => setEditForm((f) => ({ ...f, tax_percent: e.target.value }))}
                  />
                </div>
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editForm.feature_overrides?.discounts !== false}
                    onChange={(e) =>
                      setEditForm((f) => ({
                        ...f,
                        feature_overrides: {
                          ...f.feature_overrides,
                          discounts: e.target.checked,
                        },
                      }))
                    }
                    className="h-4 w-4 accent-[var(--bb-primary)]"
                  />
                  Enable Promo Discounts Feature
                </label>
                <div className="flex justify-end">
                  <Button type="submit" size="sm" loading={savingEdit}>
                    Save Profile Changes
                  </Button>
                </div>
              </form>
            )}

            {/* Internal Support Notes */}
            {canSupport && (
              <div className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-4 space-y-3">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <MessageSquarePlus className="h-4 w-4 text-[var(--bb-primary)]" />
                  Internal Cafe Notes
                </h3>
                <div className="flex gap-2">
                  <Input
                    placeholder="Add internal support note..."
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    containerClassName="flex-1"
                  />
                  <Button
                    size="sm"
                    loading={busyAction === 'add_note'}
                    onClick={() => {
                      if (!noteInput.trim()) return
                      runCafeAction(
                        'add_note',
                        () =>
                          superAdminApi.createCafeNote(cafe.cafe_id, {
                            content: noteInput.trim(),
                          }),
                        'Note added',
                      )
                    }}
                  >
                    Add
                  </Button>
                </div>
                <div className="space-y-2">
                  {(detailData.notes || []).map((n) => (
                    <div
                      key={n.note_id}
                      className="rounded-[10px] bg-[var(--surface-bg)] border border-[var(--surface-border)] p-3 text-xs flex justify-between gap-2"
                    >
                      <div>
                        <p className="font-medium">{n.content}</p>
                        <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                          {n.author_name || 'Admin'} • {formatDateTime(n.created_at)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          runCafeAction(
                            'del_note',
                            () => superAdminApi.deleteCafeNote(cafe.cafe_id, n.note_id),
                            'Note deleted',
                          )
                        }
                        className="text-[#b91c1c] hover:underline shrink-0 cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  )
}

