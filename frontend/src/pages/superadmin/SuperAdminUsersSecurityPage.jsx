import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  History,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Users,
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
} from '../../components'
import { useDebounce } from '../../hooks/useDebounce'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { useAuthStore } from '../../store/authStore'
import { parseApiError } from '../../utils/apiErrors'
import { formatDateTime } from '../../utils/formatters'

const TABS = [
  { id: 'users', label: 'All Users & Admins', icon: Users },
  { id: 'audit', label: 'Audit Logs', icon: Shield },
  { id: 'logins', label: 'Login History', icon: History },
  { id: 'sessions', label: 'Active Sessions', icon: Activity },
]

export function SuperAdminUsersSecurityPage() {
  useDocumentTitle('Users & Security — Super Admin')
  const { user: currentUser } = useAuthStore()
  const platformRole = currentUser?.platform_role || 'super_admin'
  const isSuper = platformRole === 'super_admin'

  const [activeTab, setActiveTab] = useState('users')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Users state
  const [users, setUsers] = useState([])
  const [userTotal, setUserTotal] = useState(0)
  const [userOffset, setUserOffset] = useState(0)
  const [userSearch, setUserSearch] = useState('')
  const debouncedUserSearch = useDebounce(userSearch, 300)
  const [roleFilter, setRoleFilter] = useState('')

  // Audit logs
  const [auditLogs, setAuditLogs] = useState([])
  const [auditTotal, setAuditTotal] = useState(0)
  const [auditOffset, setAuditOffset] = useState(0)
  const [auditActionFilter, setAuditActionFilter] = useState('')
  const debouncedAuditAction = useDebounce(auditActionFilter, 300)

  // Login history
  const [logins, setLogins] = useState([])
  const [loginTotal, setLoginTotal] = useState(0)
  const [loginOffset, setLoginOffset] = useState(0)
  const [loginEmailFilter, setLoginEmailFilter] = useState('')
  const debouncedLoginEmail = useDebounce(loginEmailFilter, 300)
  const [loginSuccessFilter, setLoginSuccessFilter] = useState('')

  // Sessions
  const [sessions, setSessions] = useState([])
  const [sessionTotal, setSessionTotal] = useState(0)
  const [sessionOffset, setSessionOffset] = useState(0)
  const [sessionRevokedFilter, setSessionRevokedFilter] = useState('false')

  // Create platform admin modal
  const [createAdminOpen, setCreateAdminOpen] = useState(false)
  const [adminForm, setAdminForm] = useState({
    name: '',
    email: '',
    password: '',
    platform_role: 'support_admin',
  })
  const [saving, setSaving] = useState(false)

  // Reset password modal
  const [resetTargetUser, setResetTargetUser] = useState(null)
  const [newPassword, setNewPassword] = useState('')

  const loadData = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      if (activeTab === 'users') {
        const params = { limit: 25, offset: userOffset }
        if (debouncedUserSearch.trim()) params.search = debouncedUserSearch.trim()
        if (roleFilter) params.role = roleFilter
        const res = await superAdminApi.listUsers(params)
        setUsers(res.users || [])
        setUserTotal(res.total || 0)
      } else if (activeTab === 'audit') {
        const params = { limit: 30, offset: auditOffset }
        if (debouncedAuditAction.trim()) params.action = debouncedAuditAction.trim()
        const res = await superAdminApi.listAuditLogs(params)
        setAuditLogs(res.audit_logs || [])
        setAuditTotal(res.total || 0)
      } else if (activeTab === 'logins') {
        const params = { limit: 30, offset: loginOffset }
        if (debouncedLoginEmail.trim()) params.email = debouncedLoginEmail.trim()
        if (loginSuccessFilter !== '') params.success = loginSuccessFilter
        const res = await superAdminApi.listLoginHistory(params)
        setLogins(res.login_history || [])
        setLoginTotal(res.total || 0)
      } else if (activeTab === 'sessions') {
        const params = { limit: 30, offset: sessionOffset }
        if (sessionRevokedFilter !== '') params.is_revoked = sessionRevokedFilter
        const res = await superAdminApi.listSessions(params)
        setSessions(res.sessions || [])
        setSessionTotal(res.total || 0)
      }
    } catch (err) {
      setError(parseApiError(err, 'Failed to load security data'))
    } finally {
      setLoading(false)
    }
  }, [
    activeTab,
    userOffset,
    debouncedUserSearch,
    roleFilter,
    auditOffset,
    debouncedAuditAction,
    loginOffset,
    debouncedLoginEmail,
    loginSuccessFilter,
    sessionOffset,
    sessionRevokedFilter,
  ])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadData()
    })
    return () => {
      active = false
    }
  }, [loadData])

  const handleCreateAdmin = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      await superAdminApi.createPlatformAdmin({
        name: adminForm.name.trim(),
        email: adminForm.email.trim(),
        password: adminForm.password,
        platform_role: adminForm.platform_role,
        is_active: true,
      })
      toast.success('Platform admin account created')
      setCreateAdminOpen(false)
      setAdminForm({ name: '', email: '', password: '', platform_role: 'support_admin' })
      loadData()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to create platform admin'))
    } finally {
      setSaving(false)
    }
  }

  const handleToggleActive = async (u) => {
    try {
      await superAdminApi.updateUser(u.user_id, { is_active: !u.is_active })
      toast.success(u.is_active ? 'User deactivated' : 'User reactivated')
      loadData()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to update user'))
    }
  }

  const handleResetPassword = async (e) => {
    e.preventDefault()
    if (!resetTargetUser) return
    setSaving(true)
    try {
      const res = await superAdminApi.resetUserPassword(resetTargetUser.user_id, {
        new_password: newPassword,
      })
      toast.success(res.message || 'Password reset and sessions revoked')
      setResetTargetUser(null)
      setNewPassword('')
      loadData()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to reset password'))
    } finally {
      setSaving(false)
    }
  }

  const handleForceLogout = async (u) => {
    try {
      const res = await superAdminApi.forceLogoutUser(u.user_id)
      toast.success(res.message || 'User forced offline')
      loadData()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to force logout user'))
    }
  }

  const handleRevokeSession = async (s) => {
    try {
      await superAdminApi.revokeSession(s.session_id)
      toast.success('Session revoked')
      loadData()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to revoke session'))
    }
  }

  const userColumns = [
    {
      key: 'name',
      header: 'User',
      render: (u) => (
        <div>
          <p className="font-semibold">{u.name}</p>
          <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">{u.email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (u) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={u.role === 'admin' ? 'accent' : 'info'}>{u.role}</Badge>
          {u.platform_role && <Badge tone="neutral">{u.platform_role}</Badge>}
        </div>
      ),
    },
    {
      key: 'tenant',
      header: 'Tenant Scope',
      render: (u) => (
        <span className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">
          {u.cafe_name || u.food_court_name || 'Platform Global'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (u) => (
        <div className="text-xs">
          <Badge tone={u.is_active ? 'success' : 'danger'}>
            {u.is_active ? 'Active' : 'Disabled'}
          </Badge>
          <p className="mt-1 text-[#845a3a] dark:text-[#bc9e82]">
            Last: {formatDateTime(u.last_login_at)}
          </p>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Security Actions',
      render: (u) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            leftIcon={<KeyRound className="h-3.5 w-3.5" />}
            onClick={() => {
              setResetTargetUser(u)
              setNewPassword('')
            }}
          >
            Reset PW
          </Button>
          <Button
            size="sm"
            variant="outline"
            leftIcon={<LogOut className="h-3.5 w-3.5" />}
            onClick={() => handleForceLogout(u)}
          >
            Revoke All
          </Button>
          {isSuper && u.user_id !== currentUser?.user_id && (
            <Button
              size="sm"
              variant={u.is_active ? 'ghost' : 'success'}
              className={u.is_active ? 'text-[#b91c1c]' : ''}
              onClick={() => handleToggleActive(u)}
            >
              {u.is_active ? 'Disable' : 'Enable'}
            </Button>
          )}
        </div>
      ),
    },
  ]

  const auditColumns = [
    {
      key: 'created_at',
      header: 'Timestamp',
      render: (l) => <span className="text-xs whitespace-nowrap">{formatDateTime(l.created_at)}</span>,
    },
    {
      key: 'actor_email',
      header: 'Actor',
      render: (l) => (
        <div>
          <p className="text-xs font-semibold">{l.actor_name || 'System'}</p>
          <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">{l.actor_email || '—'}</p>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      render: (l) => <Badge tone="accent">{l.action}</Badge>,
    },
    {
      key: 'target',
      header: 'Target / Cafe',
      render: (l) => (
        <span className="text-xs">
          {l.target_type ? `${l.target_type} #${l.target_id}` : '—'}
          {l.cafe_id ? ` (Cafe #${l.cafe_id})` : ''}
        </span>
      ),
    },
    {
      key: 'details',
      header: 'Details',
      render: (l) => (
        <code className="block max-w-xs truncate text-xs text-[#6d472c] dark:text-[#d6c2b0]">
          {JSON.stringify(l.details || {})}
        </code>
      ),
    },
  ]

  const loginColumns = [
    {
      key: 'created_at',
      header: 'Time',
      render: (h) => <span className="text-xs whitespace-nowrap">{formatDateTime(h.created_at)}</span>,
    },
    {
      key: 'email',
      header: 'Account',
      render: (h) => (
        <div>
          <p className="font-semibold text-xs">{h.email}</p>
          <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">
            {h.role || 'unknown'} {h.cafe_id ? `· Cafe #${h.cafe_id}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'success',
      header: 'Outcome',
      render: (h) => (
        <div>
          <Badge tone={h.success ? 'success' : 'danger'}>
            {h.success ? 'Success' : 'Failed'}
          </Badge>
          {h.failure_reason && (
            <p className="mt-1 text-xs text-[#b91c1c] dark:text-[#fca5a5]">{h.failure_reason}</p>
          )}
        </div>
      ),
    },
    {
      key: 'ip_address',
      header: 'IP / Client',
      render: (h) => (
        <div className="text-xs max-w-xs truncate">
          <p className="font-mono">{h.ip_address || '—'}</p>
          <p className="text-[#845a3a] dark:text-[#bc9e82] truncate">{h.user_agent || '—'}</p>
        </div>
      ),
    },
  ]

  const sessionColumns = [
    {
      key: 'user_email',
      header: 'User',
      render: (s) => (
        <div>
          <p className="font-semibold text-xs">{s.user_name || `User #${s.user_id}`}</p>
          <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">
            {s.user_email} · {s.user_role}
          </p>
        </div>
      ),
    },
    {
      key: 'ip_address',
      header: 'IP / Agent',
      render: (s) => (
        <div className="text-xs max-w-xs truncate">
          <p className="font-mono">{s.ip_address || '—'}</p>
          <p className="text-[#845a3a] dark:text-[#bc9e82] truncate">{s.user_agent || '—'}</p>
        </div>
      ),
    },
    {
      key: 'created_at',
      header: 'Issued / Expires',
      render: (s) => (
        <div className="text-xs">
          <p>In: {formatDateTime(s.created_at)}</p>
          <p className="text-[#845a3a] dark:text-[#bc9e82]">Exp: {formatDateTime(s.expires_at)}</p>
        </div>
      ),
    },
    {
      key: 'is_revoked',
      header: 'Status',
      render: (s) => (
        <Badge tone={s.is_revoked ? 'danger' : 'success'}>
          {s.is_revoked ? 'Revoked' : 'Active'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Action',
      render: (s) =>
        !s.is_revoked ? (
          <Button
            size="sm"
            variant="danger"
            onClick={() => handleRevokeSession(s)}
          >
            Revoke
          </Button>
        ) : (
          <span className="text-xs text-[#845a3a]">Revoked {formatDateTime(s.revoked_at)}</span>
        ),
    },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Users, Admins & Security</h1>
          <p className="text-sm text-[#6d472c] dark:text-[#d6c2b0]">
            Manage platform administrators, tenant staff passwords, active JWT sessions, login attempts, and immutable audit logs.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={loadData}
          >
            Refresh
          </Button>
          {isSuper && activeTab === 'users' && (
            <Button
              size="sm"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => setCreateAdminOpen(true)}
            >
              Add Platform Admin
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
        <ErrorState message={error} onRetry={loadData} />
      ) : (
        <>
          {activeTab === 'users' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-2 relative">
                  <Search className="h-4 w-4 text-[#845a3a] absolute left-3.5 top-3.5" />
                  <input
                    type="search"
                    value={userSearch}
                    onChange={(e) => {
                      setUserSearch(e.target.value)
                      setUserOffset(0)
                    }}
                    placeholder="Search users by name or email..."
                    className="w-full rounded-xl border border-[#dbc2a3] dark:border-[#433227] bg-white dark:bg-[#1a130e] pl-10 pr-4 py-2.5 text-sm min-h-[42px]"
                  />
                </div>
                <Select
                  value={roleFilter}
                  onChange={(e) => {
                    setRoleFilter(e.target.value)
                    setUserOffset(0)
                  }}
                >
                  <option value="">All Roles</option>
                  <option value="admin">Platform Admin</option>
                  <option value="food_court_manager">Food Court Manager</option>
                  <option value="owner">Cafe Owner</option>
                  <option value="manager">Cafe Manager</option>
                  <option value="staff">Kitchen Staff</option>
                </Select>
              </div>
              <Table
                columns={userColumns}
                rows={users}
                rowKey={(u) => u.user_id}
                loading={loading}
                pagination={{
                  total: userTotal,
                  limit: 25,
                  offset: userOffset,
                  onPageChange: setUserOffset,
                }}
                emptyState={<EmptyState title="No users matched your search" />}
              />
            </div>
          )}

          {activeTab === 'audit' && (
            <div className="space-y-4">
              <div className="max-w-md">
                <Input
                  placeholder="Filter by action (e.g. suspend_cafe, impersonate)..."
                  value={auditActionFilter}
                  onChange={(e) => {
                    setAuditActionFilter(e.target.value)
                    setAuditOffset(0)
                  }}
                />
              </div>
              <Table
                columns={auditColumns}
                rows={auditLogs}
                rowKey={(l) => l.log_id}
                loading={loading}
                pagination={{
                  total: auditTotal,
                  limit: 30,
                  offset: auditOffset,
                  onPageChange: setAuditOffset,
                }}
                emptyState={<EmptyState title="No audit log entries found" />}
              />
            </div>
          )}

          {activeTab === 'logins' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
                <Input
                  placeholder="Filter by email..."
                  value={loginEmailFilter}
                  onChange={(e) => {
                    setLoginEmailFilter(e.target.value)
                    setLoginOffset(0)
                  }}
                />
                <Select
                  value={loginSuccessFilter}
                  onChange={(e) => {
                    setLoginSuccessFilter(e.target.value)
                    setLoginOffset(0)
                  }}
                >
                  <option value="">All Outcomes</option>
                  <option value="true">Successful Logins</option>
                  <option value="false">Failed Attempts</option>
                </Select>
              </div>
              <Table
                columns={loginColumns}
                rows={logins}
                rowKey={(h) => h.history_id}
                loading={loading}
                pagination={{
                  total: loginTotal,
                  limit: 30,
                  offset: loginOffset,
                  onPageChange: setLoginOffset,
                }}
                emptyState={<EmptyState title="No login records recorded yet" />}
              />
            </div>
          )}

          {activeTab === 'sessions' && (
            <div className="space-y-4">
              <Select
                containerClassName="w-56"
                value={sessionRevokedFilter}
                onChange={(e) => {
                  setSessionRevokedFilter(e.target.value)
                  setSessionOffset(0)
                }}
              >
                <option value="false">Active Sessions Only</option>
                <option value="true">Revoked Sessions Only</option>
                <option value="">All Recorded Sessions</option>
              </Select>
              <Table
                columns={sessionColumns}
                rows={sessions}
                rowKey={(s) => s.session_id}
                loading={loading}
                pagination={{
                  total: sessionTotal,
                  limit: 30,
                  offset: sessionOffset,
                  onPageChange: setSessionOffset,
                }}
                emptyState={<EmptyState title="No sessions found" />}
              />
            </div>
          )}
        </>
      )}

      {/* Create Platform Admin Modal */}
      <Modal
        open={createAdminOpen}
        onClose={() => setCreateAdminOpen(false)}
        title="Create Platform Administrator"
      >
        <form onSubmit={handleCreateAdmin} className="space-y-4">
          <Input
            label="Full Name"
            required
            value={adminForm.name}
            onChange={(e) => setAdminForm((p) => ({ ...p, name: e.target.value }))}
          />
          <Input
            label="Email"
            type="email"
            required
            value={adminForm.email}
            onChange={(e) => setAdminForm((p) => ({ ...p, email: e.target.value }))}
          />
          <Input
            label="Password"
            type="password"
            minLength={6}
            required
            value={adminForm.password}
            onChange={(e) => setAdminForm((p) => ({ ...p, password: e.target.value }))}
          />
          <Select
            label="Platform Role"
            value={adminForm.platform_role}
            onChange={(e) => setAdminForm((p) => ({ ...p, platform_role: e.target.value }))}
          >
            <option value="super_admin">super_admin — Full platform access</option>
            <option value="billing_admin">billing_admin — Plans, subscriptions & GST invoices</option>
            <option value="support_admin">
              support_admin — Support, impersonation & password reset
            </option>
          </Select>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCreateAdminOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Create Admin
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reset User Password Modal */}
      <Modal
        open={Boolean(resetTargetUser)}
        onClose={() => setResetTargetUser(null)}
        title={`Reset Password — ${resetTargetUser?.email || ''}`}
        size="sm"
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <Input
            label="New Temporary Password"
            type="password"
            minLength={6}
            required
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">
            All active JWT sessions for this user will be immediately revoked.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setResetTargetUser(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Reset Password
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

