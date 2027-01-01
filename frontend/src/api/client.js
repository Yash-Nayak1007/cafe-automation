import axios from 'axios'
import { useAuthStore } from '../store/authStore'
import { getLoginRouteForPortal, getPortalForPath } from '../utils/roleRouting'

export const API_BASE_URL =
  import.meta.env?.VITE_API_BASE_URL || 'http://localhost:5000'

const PUBLIC_NO_AUTH_PATHS = [
  '/health',
  '/auth/login',
  '/auth/register',
  '/owner/login',
  '/owner/register',
  '/manager/login',
  '/admin/login',
  '/admin/register',
  '/stall/login',
  '/superadmin/login',
  '/foodcourt/manage/login',
]

function isNoAuthPath(url = '') {
  if (url.startsWith('/customer/')) return true
  if (url.startsWith('/api/')) return true
  if (url.startsWith('/foodcourt') && !url.startsWith('/foodcourt/manage')) return true
  return PUBLIC_NO_AUTH_PATHS.some((path) => url === path || url.startsWith(`${path}?`))
}

let onAuthFailure = null
export function registerAuthFailureHandler(handler) {
  onAuthFailure = handler
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
})

apiClient.interceptors.request.use(
  (config) => {
    const token = useAuthStore.getState().token
    const url = config.url || ''
    if (token && !isNoAuthPath(url) && !config.headers?.Authorization) {
      config.headers = config.headers || {}
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => Promise.reject(error),
)

let refreshPromise = null

function triggerLogoutAndRedirect() {
  const store = useAuthStore.getState()
  const portal =
    store.activePortal ||
    (typeof window !== 'undefined' ? getPortalForPath(window.location.pathname) : null)

  if (store.isImpersonating) {
    const hasSuperAdmin = store.exitImpersonation()
    const target = hasSuperAdmin ? '/superadmin/cafes' : '/superadmin/login'
    if (typeof onAuthFailure === 'function') {
      onAuthFailure(target, true)
    } else if (typeof window !== 'undefined') {
      window.location.assign(target)
    }
    return
  }

  store.logout(portal)
  const loginRoute = getLoginRouteForPortal(portal)
  if (typeof onAuthFailure === 'function') {
    onAuthFailure(loginRoute, false)
  } else if (typeof window !== 'undefined' && window.location.pathname !== loginRoute) {
    window.location.assign(loginRoute)
  }
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error?.config
    const status = error?.response?.status
    const url = originalRequest?.url || ''

    const shouldSkipRefresh =
      status !== 401 ||
      !originalRequest ||
      originalRequest._retry ||
      isNoAuthPath(url) ||
      url.startsWith('/auth/refresh') ||
      url === '/auth/me'

    if (shouldSkipRefresh) {
      return Promise.reject(error)
    }

    const { token: currentToken, isImpersonating } = useAuthStore.getState()
    if (!currentToken) {
      return Promise.reject(error)
    }

    if (isImpersonating) {
      triggerLogoutAndRedirect()
      return Promise.reject(error)
    }

    originalRequest._retry = true

    try {
      if (!refreshPromise) {
        refreshPromise = apiClient
          .post(
            '/auth/refresh',
            {},
            {
              headers: {
                Authorization: `Bearer ${currentToken}`,
              },
            },
          )
          .then((res) => {
            const nextToken = res.data?.access_token
            if (!nextToken) {
              throw new Error('Refresh response missing access_token')
            }
            useAuthStore.getState().updateToken(nextToken)
            if (res.data?.user) {
              useAuthStore.getState().setSession({
                token: nextToken,
                user: res.data.user,
              })
            }
            return nextToken
          })
          .finally(() => {
            refreshPromise = null
          })
      }

      const freshToken = await refreshPromise
      originalRequest.headers = originalRequest.headers || {}
      originalRequest.headers.Authorization = `Bearer ${freshToken}`
      return apiClient(originalRequest)
    } catch (refreshError) {
      triggerLogoutAndRedirect()
      return Promise.reject(refreshError)
    }
  },
)
