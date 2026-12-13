import { useEffect } from 'react'
import toast, { Toaster } from 'react-hot-toast'
import { BrowserRouter, useNavigate } from 'react-router-dom'
import { authApi, registerAuthFailureHandler } from './api'
import { AppRoutes } from './routes/AppRoutes'
import { useAuthStore } from './store/authStore'

function AppBootstrap() {
  const navigate = useNavigate()
  const { token, setSession, setHydrating, logout } = useAuthStore()

  useEffect(() => {
    registerAuthFailureHandler(() => {
      toast.error('Session expired. Please sign in again.')
      navigate('/login', { replace: true })
    })
    return () => registerAuthFailureHandler(null)
  }, [navigate])

  useEffect(() => {
    if (!token) {
      setHydrating(false)
      return undefined
    }

    let active = true
    setHydrating(true)
    authApi
      .getMe()
      .then((res) => {
        if (!active) return
        setSession({
          token: useAuthStore.getState().token,
          user: res.user,
          cafe: res.cafe ?? null,
          foodCourt: res.food_court ?? null,
        })
      })
      .catch(() => {
        if (!active) return
        logout()
      })

    return () => {
      active = false
    }
    // Hydrate once on mount if a persisted token exists
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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
