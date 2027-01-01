import { useCallback, useEffect, useState } from 'react'
import { Plus, QrCode, Store, Trash2, UserPlus, UtensilsCrossed } from 'lucide-react'
import toast from 'react-hot-toast'
import { superAdminApi } from '../../api'
import {
  Badge,
  Button,
  Drawer,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Select,
  Skeleton,
  Textarea,
} from '../../components'
import { QrManagementView } from '../../components/qr/QrManagementView'
import { StallQrSheetView } from '../../components/qr/StallQrSheetView'
import { downloadBlob } from '../../utils/fileDownload'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { useAuthStore } from '../../store/authStore'
import { parseApiError } from '../../utils/apiErrors'
import { formatCurrency } from '../../utils/formatters'

export function SuperAdminFoodCourtsPage() {
  useDocumentTitle('Food Courts — Super Admin')
  const platformRole = useAuthStore((s) => s.user?.platform_role || 'super_admin')
  const isSuper = platformRole === 'super_admin'

  const [foodCourts, setFoodCourts] = useState([])
  const [cafes, setCafes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState({
    name: '',
    address: '',
    contact_phone: '',
    contact_email: '',
    logo_url: '',
  })
  const [creating, setCreating] = useState(false)

  const [selectedFc, setSelectedFc] = useState(null)
  const [fcDetail, setFcDetail] = useState(null)
  const [detailTab, setDetailTab] = useState('stalls') // 'stalls' | 'qr' | 'reports'

  const [stallCafeId, setStallCafeId] = useState('')
  const [stallCuisine, setStallCuisine] = useState('')
  const [mgrForm, setMgrForm] = useState({ name: '', email: '', password: '' })
  const [busy, setBusy] = useState(false)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [fcRes, cafeRes] = await Promise.all([
        superAdminApi.listFoodCourts(),
        superAdminApi.listCafes({ limit: 100 }),
      ])
      setFoodCourts(fcRes.food_courts || [])
      setCafes(cafeRes.cafes || [])
    } catch (err) {
      setError(parseApiError(err, 'Failed to load food courts').message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadData()
    })
    return () => {
      active = false
    }
  }, [loadData])

  const openFoodCourt = async (fcId, initialTab = 'stalls') => {
    setDetailTab(initialTab)
    try {
      const res = await superAdminApi.getFoodCourt(fcId)
      setSelectedFc(res.food_court)
      setFcDetail(res)
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to load food court details').message)
    }
  }

  const handleCreateFc = async (e) => {
    e.preventDefault()
    setCreating(true)
    try {
      await superAdminApi.createFoodCourt({
        name: createForm.name.trim(),
        address: createForm.address.trim() || null,
        contact_phone: createForm.contact_phone.trim() || null,
        contact_email: createForm.contact_email.trim() || null,
        logo_url: createForm.logo_url.trim() || null,
      })
      toast.success('Food court created')
      setCreateOpen(false)
      setCreateForm({ name: '', address: '', contact_phone: '', contact_email: '', logo_url: '' })
      await loadData()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to create food court').message)
    } finally {
      setCreating(false)
    }
  }

  const handleAddStall = async (e) => {
    e.preventDefault()
    if (!selectedFc || !stallCafeId) return
    setBusy(true)
    try {
      await superAdminApi.addFoodCourtStall(selectedFc.food_court_id, {
        cafe_id: Number(stallCafeId),
        cuisine: stallCuisine.trim() || null,
      })
      toast.success('Stall added')
      setStallCafeId('')
      setStallCuisine('')
      await Promise.all([openFoodCourt(selectedFc.food_court_id, 'stalls'), loadData()])
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to add stall').message)
    } finally {
      setBusy(false)
    }
  }

  const handleRemoveStall = async (cafeId) => {
    if (!selectedFc) return
    try {
      await superAdminApi.removeFoodCourtStall(selectedFc.food_court_id, cafeId)
      toast.success('Stall removed')
      await Promise.all([openFoodCourt(selectedFc.food_court_id, 'stalls'), loadData()])
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to remove stall').message)
    }
  }

  const handleAssignManager = async (e) => {
    e.preventDefault()
    if (!selectedFc) return
    setBusy(true)
    try {
      await superAdminApi.assignFoodCourtManager(selectedFc.food_court_id, {
        name: mgrForm.name.trim(),
        email: mgrForm.email.trim(),
        password: mgrForm.password,
      })
      toast.success('Food Court Manager assigned')
      setMgrForm({ name: '', email: '', password: '' })
      await openFoodCourt(selectedFc.food_court_id, 'stalls')
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to assign manager').message)
    } finally {
      setBusy(false)
    }
  }

  const unassignedCafes = cafes.filter((c) => !c.food_court_id && c.status !== 'deleted')

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Food Courts</h1>
          <p className="text-sm text-[var(--text-muted)]">
            Manage food courts, stalls, manager accounts, reports, and table QR sheets.
          </p>
        </div>

        {isSuper && (
          <Button size="sm" onClick={() => setCreateOpen(true)} leftIcon={<Plus className="h-4 w-4" />}>
            Create Food Court
          </Button>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-48 w-full rounded-2xl" />
          ))}
        </div>
      ) : error ? (
        <ErrorState title="Could not load food courts" message={error} onRetry={loadData} />
      ) : foodCourts.length === 0 ? (
        <EmptyState icon={UtensilsCrossed} title="No food courts yet" />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {foodCourts.map((fc) => (
            <article
              key={fc.food_court_id}
              className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 flex flex-col justify-between gap-4 shadow-[var(--shadow-card)]"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-bold text-lg">{fc.name}</h2>
                    <p className="text-xs font-mono text-[var(--text-muted)]">
                      /fc/{fc.food_court_id}
                    </p>
                  </div>
                  <Badge tone={fc.is_active ? 'success' : 'danger'}>
                    {fc.is_active ? 'Active' : 'Inactive'}
                  </Badge>
                </div>
                {fc.address && (
                  <p className="text-xs text-[var(--text-muted)]">{fc.address}</p>
                )}
                <p className="text-xs font-semibold">
                  Stalls: {fc.stalls?.length || 0} • Managers: {fc.managers?.length || 0}
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--surface-border)]">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openFoodCourt(fc.food_court_id, 'qr')}
                  leftIcon={<QrCode className="h-3.5 w-3.5" />}
                >
                  QR Codes
                </Button>
                <Button size="sm" onClick={() => openFoodCourt(fc.food_court_id, 'stalls')}>
                  Manage
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Food Court"
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="sa-create-fc" loading={creating}>
              Create
            </Button>
          </>
        }
      >
        <form id="sa-create-fc" onSubmit={handleCreateFc} className="space-y-3.5">
          <Input
            label="Food Court Name"
            value={createForm.name}
            onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Contact Phone"
              value={createForm.contact_phone}
              onChange={(e) => setCreateForm((f) => ({ ...f, contact_phone: e.target.value }))}
            />
            <Input
              label="Contact Email"
              type="email"
              value={createForm.contact_email}
              onChange={(e) => setCreateForm((f) => ({ ...f, contact_email: e.target.value }))}
            />
          </div>
          <Input
            label="Logo URL"
            value={createForm.logo_url}
            onChange={(e) => setCreateForm((f) => ({ ...f, logo_url: e.target.value }))}
          />
          <Textarea
            label="Address"
            rows={2}
            value={createForm.address}
            onChange={(e) => setCreateForm((f) => ({ ...f, address: e.target.value }))}
          />
        </form>
      </Modal>

      <Drawer
        open={Boolean(selectedFc)}
        onClose={() => {
          setSelectedFc(null)
          setFcDetail(null)
        }}
        title={selectedFc?.name || 'Food Court'}
        subtitle={selectedFc ? `/fc/${selectedFc.food_court_id}` : ''}
        width="xl"
      >
        {selectedFc && fcDetail && (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-2 border-b border-[var(--surface-border)] pb-3">
              {[
                { id: 'stalls', label: 'Stalls & Managers' },
                { id: 'stall_qrs', label: 'Stall QRs (A4 Sheet)' },
                { id: 'qr', label: 'Table QR Generator' },
                { id: 'reports', label: '30d Sales Report' },
              ].map((t) => (
                <Button
                  key={t.id}
                  variant={detailTab === t.id ? 'primary' : 'outline'}
                  size="sm"
                  onClick={() => setDetailTab(t.id)}
                >
                  {t.label}
                </Button>
              ))}
            </div>

            {detailTab === 'stalls' && (
              <div className="space-y-6">
                <section className="space-y-3">
                  <h3 className="font-bold text-sm flex items-center gap-2">
                    <Store className="h-4 w-4 text-[var(--bb-primary)]" />
                    Assigned Stalls ({fcDetail.stalls?.length || 0})
                  </h3>
                  <div className="space-y-2">
                    {(fcDetail.stalls || []).map((s) => (
                      <div
                        key={s.cafe_id}
                        className="rounded-[10px] border border-[var(--surface-border)] p-3 flex items-center justify-between gap-2 text-sm"
                      >
                        <div>
                          <p className="font-bold">{s.name}</p>
                          <p className="text-xs text-[var(--text-muted)]">
                            {s.cuisine || 'General'} • Token {s.token_prefix || 'A'} • #{s.cafe_id}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={async () => {
                              try {
                                const blob = await superAdminApi.downloadCafeQrPngBlob(s.cafe_id)
                                downloadBlob(blob, `stall-${s.cafe_id}-qr.png`)
                                toast.success(`Downloaded QR for ${s.name}`)
                              } catch (err) {
                                toast.error(parseApiError(err, 'Failed to download QR').message)
                              }
                            }}
                          >
                            QR PNG
                          </Button>
                          {isSuper && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleRemoveStall(s.cafe_id)}
                              className="text-[#b91c1c]"
                              aria-label={`Remove ${s.name}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {isSuper && (
                    <form onSubmit={handleAddStall} className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                      <Select
                        value={stallCafeId}
                        onChange={(e) => setStallCafeId(e.target.value)}
                        required
                      >
                        <option value="">Select unassigned cafe...</option>
                        {unassignedCafes.map((c) => (
                          <option key={c.cafe_id} value={c.cafe_id}>
                            {c.name}
                          </option>
                        ))}
                      </Select>
                      <Input
                        placeholder="Cuisine tag"
                        value={stallCuisine}
                        onChange={(e) => setStallCuisine(e.target.value)}
                      />
                      <Button type="submit" size="sm" loading={busy}>
                        Add Stall
                      </Button>
                    </form>
                  )}
                </section>

                <section className="space-y-3 pt-4 border-t border-[var(--surface-border)]">
                  <h3 className="font-bold text-sm flex items-center gap-2">
                    <UserPlus className="h-4 w-4 text-[var(--bb-primary)]" />
                    Food Court Managers ({fcDetail.managers?.length || 0})
                  </h3>
                  <div className="space-y-2">
                    {(fcDetail.managers || []).map((m) => (
                      <div
                        key={m.user_id}
                        className="rounded-[10px] bg-[var(--surface-bg)] border border-[var(--surface-border)] p-3 text-xs flex justify-between"
                      >
                        <span className="font-bold">{m.name}</span>
                        <span>{m.email}</span>
                      </div>
                    ))}
                  </div>

                  {isSuper && (
                    <form onSubmit={handleAssignManager} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <Input
                        placeholder="Manager Name"
                        value={mgrForm.name}
                        onChange={(e) => setMgrForm((f) => ({ ...f, name: e.target.value }))}
                        required
                      />
                      <Input
                        type="email"
                        placeholder="Email"
                        value={mgrForm.email}
                        onChange={(e) => setMgrForm((f) => ({ ...f, email: e.target.value }))}
                        required
                      />
                      <Input
                        type="password"
                        placeholder="Password"
                        value={mgrForm.password}
                        onChange={(e) => setMgrForm((f) => ({ ...f, password: e.target.value }))}
                        required
                      />
                      <Button type="submit" size="sm" loading={busy}>
                        Create Manager
                      </Button>
                    </form>
                  )}
                </section>
              </div>
            )}

            {detailTab === 'stall_qrs' && (
              <StallQrSheetView foodCourtId={selectedFc.food_court_id} />
            )}

            {detailTab === 'qr' && (
              <QrManagementView
                apiPrefix={`/superadmin/food-courts/${selectedFc.food_court_id}`}
                entityName={selectedFc.name}
                entityType="food_court"
                entityId={selectedFc.food_court_id}
                readOnly={!isSuper}
              />
            )}

            {detailTab === 'reports' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                  <div className="rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-bg)] p-3">
                    <p className="text-xs text-[var(--text-muted)]">30d Revenue</p>
                    <p className="font-bold text-lg">
                      {formatCurrency(fcDetail.report?.summary?.total_revenue)}
                    </p>
                  </div>
                  <div className="rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-bg)] p-3">
                    <p className="text-xs text-[var(--text-muted)]">30d Orders</p>
                    <p className="font-bold text-lg">
                      {fcDetail.report?.summary?.total_orders ?? 0}
                    </p>
                  </div>
                  <div className="rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-bg)] p-3">
                    <p className="text-xs text-[var(--text-muted)]">Unique Guests</p>
                    <p className="font-bold text-lg">
                      {fcDetail.report?.summary?.unique_customers ?? 0}
                    </p>
                  </div>
                </div>
                <div className="space-y-2">
                  {(fcDetail.report?.stalls || []).map((st) => (
                    <div
                      key={st.cafe_id}
                      className="rounded-[10px] border border-[var(--surface-border)] p-3 flex justify-between text-sm"
                    >
                      <span className="font-bold">{st.name}</span>
                      <span>
                        {st.total_orders} orders • {formatCurrency(st.revenue)}
                      </span>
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

