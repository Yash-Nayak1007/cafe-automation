import axios from 'axios'
import { useAuthStore } from '../store/authStore'

export const API_BASE_URL =
  import.meta.env?.VITE_API_BASE_URL || 'http://localhost:5000'

const PUBLIC_NO_AUTH_PATHS = [
  '/health',
  '/auth/login',
  '/auth/register',
  '/owner/login',
  '/owner/register',
  '/manager/login',
]

function isNoAuthPath(url = '') {
  if (url.startsWith('/customer/')) return true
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
  useAuthStore.getState().logout()
  if (typeof onAuthFailure === 'function') {
    onAuthFailure()
  } else if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
    window.location.assign('/login')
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
      url.startsWith('/auth/refresh')

    if (shouldSkipRefresh) {
      return Promise.reject(error)
    }

    const currentToken = useAuthStore.getState().token
    if (!currentToken) {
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
