import { useEffect } from 'react'
import toast, { Toaster } from 'react-hot-toast'
import { BrowserRouter, useLocation, useNavigate } from 'react-router-dom'
import { authApi, registerAuthFailureHandler } from './api'
import { Skeleton } from './components'
import { AppRoutes } from './routes/AppRoutes'
import { initCrossTabStorageListener, resolvePortalForPath, useAuthStore } from './store/authStore'
import { getPortalForPath, isUserAllowedForPortal } from './utils/roleRouting'

function AppBootstrap() {
  const navigate = useNavigate()
  const location = useLocation()
  const activePortal = useAuthStore((s) => s.activePortal)
  const syncPortal = useAuthStore((s) => s.syncPortal)
  const setSession = useAuthStore((s) => s.setSession)
  const setHydrating = useAuthStore((s) => s.setHydrating)
  const logout = useAuthStore((s) => s.logout)

  const expectedPortal = getPortalForPath(location.pathname)
  const resolvedPortal = resolvePortalForPath(location.pathname)
  const waitingForPortalSync = Boolean(expectedPortal && resolvedPortal && activePortal !== resolvedPortal)

  useEffect(() => {
    registerAuthFailureHandler((targetRoute, wasImpersonation) => {
      if (wasImpersonation) {
        toast.error('Impersonation session expired.')
      } else {
        toast.error('Session expired. Please sign in again.')
      }
      navigate(targetRoute || '/login', { replace: true })
    })
    return () => registerAuthFailureHandler(null)
  }, [navigate])

  useEffect(() => initCrossTabStorageListener(), [])

  useEffect(() => {
    const portal = resolvePortalForPath(location.pathname)
    const loaded = syncPortal(location.pathname)

    if (!portal || !loaded?.token) {
      setHydrating(false)
      return undefined
    }

    let active = true
    setHydrating(true)
    authApi
      .getMe(loaded.token)
      .then((res) => {
        if (!active) return
        if (!isUserAllowedForPortal(portal, res.user, res.cafe ?? null)) {
          // Stale or mismatched role in this portal slot: clear ONLY this portal.
          if (useAuthStore.getState().isImpersonating) {
            useAuthStore.getState().exitImpersonation()
          } else {
            logout(portal)
          }
          return
        }
        setSession({
          portal,
          token: loaded.token,
          user: res.user,
          cafe: res.cafe ?? null,
          foodCourt: res.food_court ?? null,
        })
      })
      .catch(() => {
        if (!active) return
        if (useAuthStore.getState().isImpersonating) {
          useAuthStore.getState().exitImpersonation()
        } else {
          logout(portal)
        }
      })

    return () => {
      active = false
    }
  }, [location.pathname, syncPortal, setSession, setHydrating, logout])

  if (waitingForPortalSync) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#fcf9f4] dark:bg-[#16100c] p-6">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-6">
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-10 w-full" />
        </div>
      </div>
    )
  }

  return <AppRoutes />
}

export default function App() {
  return (
    <BrowserRouter>
      <AppBootstrap />
      <Toaster
        position="top-right"
        toastOptions={{
          duration: 3500,
          style: {
            borderRadius: '14px',
            background: '#27160c',
            color: '#fcf9f4',
            fontSize: '14px',
          },
        }}
      />
    </BrowserRouter>
  )
}
