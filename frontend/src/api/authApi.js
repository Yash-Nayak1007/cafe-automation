import { apiClient } from './client'
import { getLoginEndpointForPortal } from '../utils/roleRouting'

export const authApi = {
  /** GET /health */
  async getHealth() {
    const { data } = await apiClient.get('/health')
    return data
  },

  /** POST /auth/register */
  async registerCafe(payload) {
    const { data } = await apiClient.post('/auth/register', payload)
    return data
  },

  /** POST /auth/login */
  async login(payload) {
    const { data } = await apiClient.post('/auth/login', payload)
    return data
  },

  /** Portal-scoped login (/superadmin/login, /owner/login, /manager/login, /stall/login, /foodcourt/manage/login) */
  async loginForPortal(portal, payload) {
    const endpoint = portal ? getLoginEndpointForPortal(portal) : '/auth/login'
    const { data } = await apiClient.post(endpoint, payload)
    return data
  },

  /** GET /auth/me (optional explicit token override during portal rehydration) */
  async getMe(tokenOverride = null) {
    const config = tokenOverride
      ? { headers: { Authorization: `Bearer ${tokenOverride}` } }
      : undefined
    const { data } = await apiClient.get('/auth/me', config)
    return data
  },

  /** POST /auth/change-password */
  async changePassword(payload) {
    const { data } = await apiClient.post('/auth/change-password', payload)
    return data
  },

  /** POST /auth/refresh */
  async refreshToken() {
    const { data } = await apiClient.post('/auth/refresh', {})
    return data
  },

  /** GET /auth/announcements */
  async getAnnouncements() {
    const { data } = await apiClient.get('/auth/announcements')
    return data
  },
}
