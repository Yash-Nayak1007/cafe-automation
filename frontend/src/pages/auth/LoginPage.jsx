import { useState } from 'react'
import { ArrowRight, Coffee, Lock } from 'lucide-react'
import toast from 'react-hot-toast'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { authApi } from '../../api'
import { Badge, Button, Input, ThemeToggle } from '../../components'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { readPortalSession, useAuthStore } from '../../store/authStore'
import { parseApiError } from '../../utils/apiErrors'
import {
  getHomeRouteForRole,
  getPortalConfig,
  getPortalForRole,
  isUserAllowedForPortal,
} from '../../utils/roleRouting'

const PORTAL_COPY = {
  superadmin: {
    badge: 'Platform Console',
    heading: 'Super Admin Sign In',
    subtitle: 'Platform administrators, billing admins, and support staff only.',
  },
  owner: {
    badge: 'Owner Portal',
    heading: 'Cafe Owner Sign In',
    subtitle: 'Manage POS register, analytics, menus, discounts, QR tables, and staff.',
  },
  manager: {
    badge: 'Manager Portal',
    heading: 'Cafe Manager Sign In',
    subtitle: 'Manage POS orders, shifts, menu availability, and staff roster.',
  },
  stall: {
    badge: 'Food Court Stall',
    heading: 'Stall Console Sign In',
    subtitle: 'Sign in with your stall owner or stall staff account.',
  },
  fc_manager: {
    badge: 'Food Court Console',
    heading: 'Food Court Manager Sign In',
    subtitle: 'Manage food court stalls, tables, QR sheets, and reports.',
  },
  kitchen: {
    badge: 'Kitchen Display',
    heading: 'Kitchen Staff Sign In',
    subtitle: 'Sign in to view the live kitchen prep queue.',
  },
}

export function LoginPage({ portal = null }) {
  const portalCfg = getPortalConfig(portal)
  const copy = PORTAL_COPY[portal] || {
    badge: 'Team Portal Access',
    heading: 'Sign in to Bite Byte',
    subtitle: 'Owners, managers, stall teams, and platform staff sign in here.',
  }

  useDocumentTitle(copy.heading)
  const navigate = useNavigate()
  const location = useLocation()
  const { isHydrating, loginToPortal } = useAuthStore()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})

  if (portal && !isHydrating) {
    const existing = readPortalSession(portal)
    if (existing.token && isUserAllowedForPortal(portal, existing.user, existing.cafe)) {
      return <Navigate to={portalCfg.homeRoute} replace />
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setFormError('')
    const nextErrors = {}
    if (!email.trim()) nextErrors.email = 'Email is required'
    if (!password) nextErrors.password = 'Password is required'
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      return
    }
    setFieldErrors({})
    setSubmitting(true)

    try {
      const payload = { email: email.trim(), password }
      const data = portal
        ? await authApi.loginForPortal(portal, payload)
        : await authApi.login(payload)

      const targetPortal = portal || getPortalForRole(data.user?.role, data.cafe ?? null)
      loginToPortal(targetPortal, {
        token: data.access_token,
        user: data.user,
        cafe: data.cafe ?? null,
        foodCourt: data.food_court ?? null,
      })

      toast.success(`Welcome back, ${data.user?.name || 'User'}!`)

      const roleHome = portal
        ? getPortalConfig(portal)?.homeRoute || getHomeRouteForRole(data.user?.role, data.cafe)
        : getHomeRouteForRole(data.user?.role, data.cafe)

      const requested = location.state?.from?.pathname
      const safeRedirect =
        portal && requested && requested.startsWith(portalCfg?.homeRoute || roleHome)
          ? requested
          : roleHome
      navigate(safeRedirect, { replace: true })
    } catch (err) {
      const parsed = parseApiError(err, 'Invalid email or password')
      setFormError(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--surface-bg)] text-[var(--text-primary)]">
      <header className="flex items-center justify-between px-6 py-4 max-w-6xl w-full mx-auto">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[var(--bb-primary)] text-white shadow-xs">
            <Coffee className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <span className="font-bold text-lg text-[var(--text-primary)]">Bite Byte</span>
            <p className="text-[11px] text-[var(--text-secondary)]">bitebyte.in</p>
          </div>
        </Link>
        <div className="flex items-center gap-3">
          <Link
            to="/"
            className="text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--bb-primary)]"
          >
            Customer Cafes
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-6 sm:p-8 shadow-[var(--shadow-elevated)]">
          <div className="mb-6">
            <Badge tone="accent">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              {copy.badge}
            </Badge>
            <h1 className="mt-3 text-2xl font-bold tracking-tight">{copy.heading}</h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">{copy.subtitle}</p>
          </div>

          {formError && (
            <div
              role="alert"
              className="mb-4 rounded-[var(--radius-control)] border border-[#fecaca] bg-[#fef2f2] dark:border-[#7f1d1d] dark:bg-[#3b1518] px-4 py-3 text-sm font-medium text-[#b91c1c] dark:text-[#fca5a5]"
            >
              {formError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <Input
              label="Email address"
              type="email"
              name="email"
              autoComplete="email"
              placeholder="name@bitebyte.in"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={fieldErrors.email}
              required
            />

            <Input
              label="Password"
              type="password"
              name="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={fieldErrors.password}
              required
            />

            <Button
              type="submit"
              loading={submitting}
              className="w-full mt-2"
              size="lg"
              rightIcon={<ArrowRight className="h-4 w-4" />}
            >
              Sign In
            </Button>
          </form>

          <div className="mt-6 pt-5 border-t border-[var(--surface-border)] space-y-2 text-center">
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
              <Link to="/owner/login" className="hover:text-[var(--bb-primary)] hover:underline">
                Owner
              </Link>
              <span>•</span>
              <Link to="/stall/login" className="hover:text-[var(--bb-primary)] hover:underline">
                Stall
              </Link>
              <span>•</span>
              <Link to="/manager/login" className="hover:text-[var(--bb-primary)] hover:underline">
                Manager
              </Link>
              <span>•</span>
              <Link to="/kitchen/login" className="hover:text-[var(--bb-primary)] hover:underline">
                Kitchen
              </Link>
              <span>•</span>
              <Link
                to="/foodcourt/manage/login"
                className="hover:text-[var(--bb-primary)] hover:underline"
              >
                Food Court
              </Link>
              <span>•</span>
              <Link
                to="/superadmin/login"
                className="hover:text-[var(--bb-primary)] hover:underline"
              >
                Super Admin
              </Link>
            </div>
            <p className="text-sm text-[var(--text-secondary)]">
              Opening a new cafe?{' '}
              <Link
                to="/register"
                className="font-bold text-[var(--bb-primary)] hover:underline"
              >
                Register Cafe &amp; Owner
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  )
}
