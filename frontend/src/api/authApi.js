import { apiClient } from './client'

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

  /** GET /auth/me */
  async getMe() {
    const { data } = await apiClient.get('/auth/me')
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
