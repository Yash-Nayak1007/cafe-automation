import { useState } from 'react'
import { ArrowRight, Coffee, Lock } from 'lucide-react'
import toast from 'react-hot-toast'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { authApi } from '../../api'
import { Button, Input, ThemeToggle } from '../../components'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { useAuthStore } from '../../store/authStore'
import { parseApiError } from '../../utils/apiErrors'
import { getHomeRouteForRole } from '../../utils/roleRouting'

export function LoginPage() {
  useDocumentTitle('Staff & Owner Login')
  const navigate = useNavigate()
  const location = useLocation()
  const { token, user, setSession } = useAuthStore()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})

  if (token && user?.role) {
    return <Navigate to={getHomeRouteForRole(user.role)} replace />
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
      const data = await authApi.login({
        email: email.trim(),
        password,
      })
      setSession({
        token: data.access_token,
        user: data.user,
        cafe: data.cafe ?? null,
        foodCourt: data.food_court ?? null,
      })
      toast.success(`Welcome back, ${data.user?.name || 'User'}!`)

      const roleHome = getHomeRouteForRole(data.user?.role)
      const requested = location.state?.from?.pathname
      const safeRedirect =
        requested && requested !== '/login' && requested !== '/register'
          ? roleHome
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
              Team Portal Access
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight">Sign in to your cafe</h1>
            <p className="mt-1 text-sm text-[#6d472c] dark:text-[#d6c2b0]">
              Owners, managers, and kitchen staff sign in here.
            </p>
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

          <div className="mt-6 pt-5 border-t border-[#e5d5c1] dark:border-[#433227] text-center">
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
