import { useState } from 'react'
import { ArrowRight, Coffee, Lock } from 'lucide-react'
import toast from 'react-hot-toast'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { authApi } from '../../api'
import { Button, Input, ThemeToggle } from '../../components'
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
    subtitle: 'Manage cafe analytics, menus, discounts, QR tables, and staff.',
  },
  manager: {
    badge: 'Manager Portal',
    heading: 'Cafe Manager Sign In',
    subtitle: 'Manage live orders, shifts, menu availability, and roster.',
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
    heading: 'Sign in to your cafe',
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

  // Only redirect away from a portal-specific login page when THIS exact portal
  // already has a verified matching session. Never redirect based on another portal.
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
            to="/"
            className="text-sm font-semibold text-[#6d472c] hover:text-[#9c4a11] dark:text-[#d6c2b0]"
          >
            Customer Cafes
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-6 sm:p-8 shadow-lg">
          <div className="mb-6">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#f6efe4] dark:bg-[#2d2119] px-3 py-1 text-xs font-semibold text-[#9c4a11] dark:text-[#fdba74]">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              {copy.badge}
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight">{copy.heading}</h1>
            <p className="mt-1 text-sm text-[#6d472c] dark:text-[#d6c2b0]">{copy.subtitle}</p>
          </div>

          {formError && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-[#fca5a5] bg-[#fef2f2] dark:border-[#7f1d1d] dark:bg-[#3c1518] px-4 py-3 text-sm font-medium text-[#991b1b] dark:text-[#fca5a5]"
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
              placeholder="name@yourcafe.com"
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

          <div className="mt-6 pt-5 border-t border-[#e5d5c1] dark:border-[#433227] space-y-2 text-center">
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-[#845a3a] dark:text-[#bc9e82]">
              <Link to="/owner/login" className="hover:underline">Owner</Link>
              <span>•</span>
              <Link to="/stall/login" className="hover:underline">Stall</Link>
              <span>•</span>
              <Link to="/manager/login" className="hover:underline">Manager</Link>
              <span>•</span>
              <Link to="/foodcourt/manage/login" className="hover:underline">Food Court</Link>
              <span>•</span>
              <Link to="/superadmin/login" className="hover:underline">Super Admin</Link>
            </div>
            <p className="text-sm text-[#6d472c] dark:text-[#d6c2b0]">
              Opening a new cafe?{' '}
              <Link
                to="/register"
                className="font-bold text-[#9c4a11] hover:underline dark:text-[#fdba74]"
              >
                Register Cafe & Owner
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  )
}
