import { useCallback, useEffect, useState } from 'react'
import {
  BellRing,
  CheckCircle2,
  LifeBuoy,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Sliders,
  Trash2,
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
import { useAuthStore } from '../../store/authStore'
import { parseApiError } from '../../utils/apiErrors'
import {
  formatDateTime,
  fromDateTimeLocalValue,
  toDateTimeLocalValue,
} from '../../utils/formatters'

const TABS = [
  { id: 'announcements', label: 'Global Announcements', icon: BellRing },
  { id: 'tickets', label: 'Support Tickets', icon: LifeBuoy },
  { id: 'settings', label: 'Platform Settings', icon: Sliders },
]

const SEVERITY_TONES = {
  info: 'info',
  warning: 'warning',
  critical: 'danger',
}

const TICKET_STATUS_TONES = {
  open: 'warning',
  in_progress: 'info',
  resolved: 'success',
  closed: 'neutral',
}

export function SuperAdminSystemPage() {
  useDocumentTitle('System & Support — Super Admin')
  const { user: currentUser } = useAuthStore()
  const isSuper = (currentUser?.platform_role || 'super_admin') === 'super_admin'

  const [activeTab, setActiveTab] = useState('announcements')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  // Announcements
  const [announcements, setAnnouncements] = useState([])
  const [annModalOpen, setAnnModalOpen] = useState(false)
  const [annForm, setAnnForm] = useState({
    announcement_id: null,
    title: '',
    message: '',
    severity: 'info',
    target_audience: 'all',
    is_active: true,
    starts_at: '',
    ends_at: '',
  })

  // Support tickets
  const [tickets, setTickets] = useState([])
  const [ticketTotal, setTicketTotal] = useState(0)
  const [ticketOffset, setTicketOffset] = useState(0)
  const [ticketStatusFilter, setTicketStatusFilter] = useState('')
  const [cafes, setCafes] = useState([])
  const [ticketCreateOpen, setTicketCreateOpen] = useState(false)
  const [ticketForm, setTicketForm] = useState({
    cafe_id: '',
    subject: '',
    description: '',
    priority: 'medium',
  })
  const [editingTicket, setEditingTicket] = useState(null)
  const [ticketUpdateForm, setTicketUpdateForm] = useState({
    status: 'open',
    priority: 'medium',
    resolution_notes: '',
  })

  // Platform settings
  const [gatewayStatus, setGatewayStatus] = useState(null)
  const [settingsForm, setSettingsForm] = useState({
    default_tax_percent: '5.0',
    default_gst_percent: '18.0',
    require_cafe_approval: false,
    soft_delete_retention_days: '30',
    grace_period_days: '7',
    support_email: 'support@cafeautomation.local',
    support_phone: '+91-8000000000',
    email_welcome: '',
    email_suspension: '',
    whatsapp_order_ready: '',
  })

  const loadAll = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const tParams = { limit: 25, offset: ticketOffset }
      if (ticketStatusFilter) tParams.status = ticketStatusFilter

      const [annRes, ticketsRes, cafesRes, settingsRes] = await Promise.all([
        superAdminApi.listAnnouncements(),
        superAdminApi.listTickets(tParams),
        superAdminApi.listCafes({ limit: 100 }),
        superAdminApi.getSettings(),
      ])

      setAnnouncements(annRes.announcements || [])
      setTickets(ticketsRes.tickets || [])
      setTicketTotal(ticketsRes.total || 0)
      setCafes(cafesRes.cafes || [])

      const s = settingsRes.settings || {}
      setGatewayStatus(s._gateway_env_status || null)
      setSettingsForm({
        default_tax_percent: String(s.default_tax_percent?.value ?? 5.0),
        default_gst_percent: String(s.default_gst_percent?.value ?? 18.0),
        require_cafe_approval: Boolean(s.require_cafe_approval?.enabled),
        soft_delete_retention_days: String(s.soft_delete_retention_days?.days ?? 30),
        grace_period_days: String(s.grace_period_days?.days ?? 7),
        support_email: s.support_contact?.email || '',
        support_phone: s.support_contact?.phone || '',
        email_welcome: s.email_templates?.welcome || '',
        email_suspension: s.email_templates?.suspension || '',
        whatsapp_order_ready: s.whatsapp_templates?.order_ready || '',
      })
    } catch (err) {
      setError(parseApiError(err, 'Failed to load system & support settings'))
    } finally {
      setLoading(false)
    }
  }, [ticketOffset, ticketStatusFilter])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadAll()
    })
    return () => {
      active = false
    }
  }, [loadAll])

  const openCreateAnnouncement = () => {
    setAnnForm({
      announcement_id: null,
      title: '',
      message: '',
      severity: 'info',
      target_audience: 'all',
      is_active: true,
      starts_at: '',
      ends_at: '',
    })
    setAnnModalOpen(true)
  }

  const handleSaveAnnouncement = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      const payload = {
        title: annForm.title.trim(),
        message: annForm.message.trim(),
        severity: annForm.severity,
        target_audience: annForm.target_audience,
        is_active: annForm.is_active,
        starts_at: fromDateTimeLocalValue(annForm.starts_at),
        ends_at: fromDateTimeLocalValue(annForm.ends_at),
      }
      if (annForm.announcement_id) {
        await superAdminApi.updateAnnouncement(annForm.announcement_id, payload)
        toast.success('Announcement updated')
      } else {
        await superAdminApi.createAnnouncement(payload)
        toast.success('Announcement published')
      }
      setAnnModalOpen(false)
      loadAll()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to save announcement'))
    } finally {
      setSaving(false)
    }
  }

  const handleToggleAnnouncement = async (a) => {
    try {
      await superAdminApi.updateAnnouncement(a.announcement_id, { is_active: !a.is_active })
      toast.success(a.is_active ? 'Announcement paused' : 'Announcement activated')
      loadAll()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to update announcement'))
    }
  }

  const handleDeleteAnnouncement = async (a) => {
    try {
      await superAdminApi.deleteAnnouncement(a.announcement_id)
      toast.success('Announcement deleted')
      loadAll()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to delete announcement'))
    }
  }

  const handleCreateTicket = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      await superAdminApi.createTicket({
        cafe_id: ticketForm.cafe_id ? Number(ticketForm.cafe_id) : null,
        subject: ticketForm.subject.trim(),
        description: ticketForm.description.trim(),
        priority: ticketForm.priority,
      })
      toast.success('Support ticket logged')
      setTicketCreateOpen(false)
      setTicketForm({ cafe_id: '', subject: '', description: '', priority: 'medium' })
      loadAll()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to create ticket'))
    } finally {
      setSaving(false)
    }
  }

  const handleUpdateTicket = async (e) => {
    e.preventDefault()
    if (!editingTicket) return
    setSaving(true)
    try {
      await superAdminApi.updateTicket(editingTicket.ticket_id, {
        status: ticketUpdateForm.status,
        priority: ticketUpdateForm.priority,
        resolution_notes: ticketUpdateForm.resolution_notes.trim() || null,
      })
      toast.success('Support ticket updated')
      setEditingTicket(null)
      loadAll()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to update ticket'))
    } finally {
      setSaving(false)
    }
  }

  const handleSaveSettings = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      await superAdminApi.updateSettings({
        default_tax_percent: { value: Number(settingsForm.default_tax_percent || 5) },
        default_gst_percent: { value: Number(settingsForm.default_gst_percent || 18) },
        require_cafe_approval: { enabled: settingsForm.require_cafe_approval },
        soft_delete_retention_days: {
          days: Number(settingsForm.soft_delete_retention_days || 30),
        },
        grace_period_days: { days: Number(settingsForm.grace_period_days || 7) },
        support_contact: {
          email: settingsForm.support_email.trim(),
          phone: settingsForm.support_phone.trim(),
        },
        email_templates: {
          welcome: settingsForm.email_welcome,
          suspension: settingsForm.email_suspension,
        },
        whatsapp_templates: {
          order_ready: settingsForm.whatsapp_order_ready,
        },
      })
      toast.success('Platform settings saved')
      loadAll()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to save platform settings'))
    } finally {
      setSaving(false)
    }
  }

  const ticketColumns = [
    {
      key: 'subject',
      header: 'Ticket',
      render: (t) => (
        <div>
          <p className="font-semibold">
            #{t.ticket_id} · {t.subject}
          </p>
          <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0] line-clamp-1">
            {t.description}
          </p>
        </div>
      ),
    },
    {
      key: 'cafe_name',
      header: 'Tenant',
      render: (t) => (
        <span className="text-xs">{t.cafe_name || (t.cafe_id ? `Cafe #${t.cafe_id}` : 'Platform')}</span>
      ),
    },
    {
      key: 'priority',
      header: 'Priority',
      render: (t) => (
        <Badge tone={t.priority === 'urgent' || t.priority === 'high' ? 'danger' : 'neutral'}>
          {t.priority}
        </Badge>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (t) => (
        <Badge tone={TICKET_STATUS_TONES[t.status] || 'neutral'} dot>
          {t.status}
        </Badge>
      ),
    },
    {
      key: 'updated_at',
      header: 'Updated',
      render: (t) => <span className="text-xs">{formatDateTime(t.updated_at)}</span>,
    },
    {
      key: 'actions',
      header: 'Action',
      render: (t) => (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setEditingTicket(t)
            setTicketUpdateForm({
              status: t.status,
              priority: t.priority,
              resolution_notes: t.resolution_notes || '',
            })
          }}
        >
          Manage
        </Button>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">System, Announcements & Support</h1>
          <p className="text-sm text-[#6d472c] dark:text-[#d6c2b0]">
            Broadcast staff announcements, triage tenant support tickets, and manage global defaults.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={loadAll}
          >
            Refresh
          </Button>
          {activeTab === 'announcements' && isSuper && (
            <Button
              size="sm"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={openCreateAnnouncement}
            >
              New Announcement
            </Button>
          )}
          {activeTab === 'tickets' && (
            <Button
              size="sm"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => setTicketCreateOpen(true)}
            >
              New Ticket
            </Button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#e5d5c1] dark:border-[#433227] pb-2">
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
                  ? 'bg-[#9c4a11] text-white dark:bg-[#b85d19]'
                  : 'text-[#553520] hover:bg-[#f6efe4] dark:text-[#ebdcca] dark:hover:bg-[#2d2119]'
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
          {activeTab === 'announcements' && (
            <div className="space-y-3">
              {announcements.length === 0 && !loading ? (
                <EmptyState
                  title="No announcements yet"
                  description="Create an announcement to notify cafe owners, managers, and food court staff in real time."
                />
              ) : (
                announcements.map((a) => (
                  <div
                    key={a.announcement_id}
                    className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-4 flex flex-wrap items-start justify-between gap-4 shadow-xs"
                  >
                    <div className="space-y-1.5 flex-1 min-w-[240px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={SEVERITY_TONES[a.severity] || 'info'}>
                          {a.severity.toUpperCase()}
                        </Badge>
                        <Badge tone="neutral">Audience: {a.target_audience}</Badge>
                        <Badge tone={a.is_active ? 'success' : 'neutral'}>
                          {a.is_active ? 'Active' : 'Paused'}
                        </Badge>
                      </div>
                      <h3 className="font-bold text-base">{a.title}</h3>
                      <p className="text-sm text-[#553520] dark:text-[#ebdcca]">{a.message}</p>
                      <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">
                        Created {formatDateTime(a.created_at)}
                        {a.starts_at ? ` · Starts ${formatDateTime(a.starts_at)}` : ''}
                        {a.ends_at ? ` · Ends ${formatDateTime(a.ends_at)}` : ''}
                      </p>
                    </div>

                    {isSuper && (
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setAnnForm({
                              announcement_id: a.announcement_id,
                              title: a.title,
                              message: a.message,
                              severity: a.severity,
                              target_audience: a.target_audience,
                              is_active: a.is_active,
                              starts_at: toDateTimeLocalValue(a.starts_at),
                              ends_at: toDateTimeLocalValue(a.ends_at),
                            })
                            setAnnModalOpen(true)
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleToggleAnnouncement(a)}
                        >
                          {a.is_active ? 'Pause' : 'Activate'}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-[#b91c1c]"
                          onClick={() => handleDeleteAnnouncement(a)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'tickets' && (
            <div className="space-y-4">
              <Select
                containerClassName="w-56"
                value={ticketStatusFilter}
                onChange={(e) => {
                  setTicketStatusFilter(e.target.value)
                  setTicketOffset(0)
                }}
              >
                <option value="">All Ticket Statuses</option>
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
              </Select>
              <Table
                columns={ticketColumns}
                rows={tickets}
                rowKey={(t) => t.ticket_id}
                loading={loading}
                pagination={{
                  total: ticketTotal,
                  limit: 25,
                  offset: ticketOffset,
                  onPageChange: setTicketOffset,
                }}
                emptyState={<EmptyState title="No support tickets" />}
              />
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="space-y-6 max-w-4xl">
              {/* Env Gateway Status */}
              <div className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-[#fcf9f4] dark:bg-[#1a130e] p-5 space-y-2">
                <div className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-[#9c4a11]" />
                  <h2 className="font-bold text-base">Payment Gateway Security Status</h2>
                </div>
                <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">
                  Gateway credentials are strictly loaded from backend environment variables (
                  <code>RAZORPAY_KEY_ID</code>, <code>RAZORPAY_KEY_SECRET</code>) and are never
                  persisted in plain text inside the database.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Badge tone={gatewayStatus?.razorpay_configured ? 'success' : 'warning'}>
                    {gatewayStatus?.razorpay_configured
                      ? `Live Keys Configured (${gatewayStatus?.key_prefix})`
                      : 'Gateway Keys Unset'}
                  </Badge>
                  <Badge tone={gatewayStatus?.razorpay_mock_mode ? 'info' : 'neutral'}>
                    Mock Mode: {gatewayStatus?.razorpay_mock_mode ? 'Enabled' : 'Disabled'}
                  </Badge>
                </div>
              </div>

              <form
                onSubmit={handleSaveSettings}
                className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 space-y-5 shadow-xs"
              >
                <h2 className="font-bold text-base">Tax, Onboarding & Grace Defaults</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <Input
                    label="Default Cafe Tax %"
                    type="number"
                    step="0.01"
                    disabled={!isSuper}
                    value={settingsForm.default_tax_percent}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, default_tax_percent: e.target.value }))
                    }
                  />
                  <Input
                    label="Default GST % (Billing)"
                    type="number"
                    step="0.01"
                    disabled={!isSuper}
                    value={settingsForm.default_gst_percent}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, default_gst_percent: e.target.value }))
                    }
                  />
                  <Input
                    label="Soft-Delete Retention (Days)"
                    type="number"
                    min="1"
                    disabled={!isSuper}
                    value={settingsForm.soft_delete_retention_days}
                    onChange={(e) =>
                      setSettingsForm((p) => ({
                        ...p,
                        soft_delete_retention_days: e.target.value,
                      }))
                    }
                  />
                  <Input
                    label="Billing Grace Period (Days)"
                    type="number"
                    min="0"
                    disabled={!isSuper}
                    value={settingsForm.grace_period_days}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, grace_period_days: e.target.value }))
                    }
                  />
                </div>

                <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isSuper}
                    checked={settingsForm.require_cafe_approval}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, require_cafe_approval: e.target.checked }))
                    }
                  />
                  Require Super Admin approval before newly registered cafes go live
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#efe5d8] dark:border-[#362820]">
                  <Input
                    label="Platform Support Email"
                    type="email"
                    disabled={!isSuper}
                    value={settingsForm.support_email}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, support_email: e.target.value }))
                    }
                  />
                  <Input
                    label="Platform Support Phone"
                    disabled={!isSuper}
                    value={settingsForm.support_phone}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, support_phone: e.target.value }))
                    }
                  />
                </div>

                <div className="space-y-4 pt-2 border-t border-[#efe5d8] dark:border-[#362820]">
                  <Textarea
                    label="Welcome Email Template"
                    rows={2}
                    disabled={!isSuper}
                    value={settingsForm.email_welcome}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, email_welcome: e.target.value }))
                    }
                  />
                  <Textarea
                    label="Suspension Email Template"
                    rows={2}
                    disabled={!isSuper}
                    value={settingsForm.email_suspension}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, email_suspension: e.target.value }))
                    }
                  />
                  <Textarea
                    label="WhatsApp Order Ready Template"
                    rows={2}
                    disabled={!isSuper}
                    value={settingsForm.whatsapp_order_ready}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, whatsapp_order_ready: e.target.value }))
                    }
                  />
                </div>

                {isSuper && (
                  <div className="flex justify-end">
                    <Button type="submit" loading={saving} leftIcon={<Save className="h-4 w-4" />}>
                      Save Platform Settings
                    </Button>
                  </div>
                )}
              </form>
            </div>
          )}
        </>
      )}

      {/* Announcement Modal */}
      <Modal
        open={annModalOpen}
        onClose={() => setAnnModalOpen(false)}
        title={annForm.announcement_id ? 'Edit Announcement' : 'Publish Announcement'}
      >
        <form onSubmit={handleSaveAnnouncement} className="space-y-4">
          <Input
            label="Title"
            required
            value={annForm.title}
            onChange={(e) => setAnnForm((p) => ({ ...p, title: e.target.value }))}
          />
          <Textarea
            label="Message"
            rows={3}
            required
            value={annForm.message}
            onChange={(e) => setAnnForm((p) => ({ ...p, message: e.target.value }))}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label="Severity"
              value={annForm.severity}
              onChange={(e) => setAnnForm((p) => ({ ...p, severity: e.target.value }))}
            >
              <option value="info">Info</option>
              <option value="warning">Warning</option>
              <option value="critical">Critical</option>
            </Select>
            <Select
              label="Target Audience"
              value={annForm.target_audience}
              onChange={(e) => setAnnForm((p) => ({ ...p, target_audience: e.target.value }))}
            >
              <option value="all">All Portals</option>
              <option value="cafes">Cafes Only</option>
              <option value="food_courts">Food Courts Only</option>
              <option value="staff">Staff Only</option>
            </Select>
            <Input
              label="Starts At (optional)"
              type="datetime-local"
              value={annForm.starts_at}
              onChange={(e) => setAnnForm((p) => ({ ...p, starts_at: e.target.value }))}
            />
            <Input
              label="Ends At (optional)"
              type="datetime-local"
              value={annForm.ends_at}
              onChange={(e) => setAnnForm((p) => ({ ...p, ends_at: e.target.value }))}
            />
          </div>
          <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={annForm.is_active}
              onChange={(e) => setAnnForm((p) => ({ ...p, is_active: e.target.checked }))}
            />
            Active immediately
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAnnModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save Announcement
            </Button>
          </div>
        </form>
      </Modal>

      {/* Create Ticket Modal */}
      <Modal
        open={ticketCreateOpen}
        onClose={() => setTicketCreateOpen(false)}
        title="Log Support Ticket"
      >
        <form onSubmit={handleCreateTicket} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label="Related Cafe (optional)"
              value={ticketForm.cafe_id}
              onChange={(e) => setTicketForm((p) => ({ ...p, cafe_id: e.target.value }))}
            >
              <option value="">Platform-wide</option>
              {cafes.map((c) => (
                <option key={c.cafe_id} value={c.cafe_id}>
                  {c.name} (#{c.cafe_id})
                </option>
              ))}
            </Select>
            <Select
              label="Priority"
              value={ticketForm.priority}
              onChange={(e) => setTicketForm((p) => ({ ...p, priority: e.target.value }))}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </Select>
          </div>
          <Input
            label="Subject"
            required
            value={ticketForm.subject}
            onChange={(e) => setTicketForm((p) => ({ ...p, subject: e.target.value }))}
          />
          <Textarea
            label="Description"
            rows={4}
            required
            value={ticketForm.description}
            onChange={(e) => setTicketForm((p) => ({ ...p, description: e.target.value }))}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setTicketCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Create Ticket
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Ticket Modal */}
      <Modal
        open={Boolean(editingTicket)}
        onClose={() => setEditingTicket(null)}
        title={`Ticket #${editingTicket?.ticket_id || ''} — ${editingTicket?.subject || ''}`}
      >
        {editingTicket && (
          <form onSubmit={handleUpdateTicket} className="space-y-4">
            <p className="rounded-xl bg-[#fcf9f4] dark:bg-[#1a130e] border border-[#efe5d8] dark:border-[#362820] p-3 text-sm">
              {editingTicket.description}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                label="Status"
                value={ticketUpdateForm.status}
                onChange={(e) => setTicketUpdateForm((p) => ({ ...p, status: e.target.value }))}
              >
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
              </Select>
              <Select
                label="Priority"
                value={ticketUpdateForm.priority}
                onChange={(e) => setTicketUpdateForm((p) => ({ ...p, priority: e.target.value }))}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </div>
            <Textarea
              label="Resolution Notes"
              rows={3}
              value={ticketUpdateForm.resolution_notes}
              onChange={(e) =>
                setTicketUpdateForm((p) => ({ ...p, resolution_notes: e.target.value }))
              }
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setEditingTicket(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                loading={saving}
                leftIcon={<CheckCircle2 className="h-4 w-4" />}
              >
                Update Ticket
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  )
}

