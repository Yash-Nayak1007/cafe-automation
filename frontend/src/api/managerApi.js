import { apiClient } from './client'
import { createSharedRoleApi } from './sharedAdminEndpoints'

const sharedManager = createSharedRoleApi('/manager')

export const managerApi = {
  ...sharedManager,

  /** POST /manager/login */
  async login(payload) {
    const { data } = await apiClient.post('/manager/login', payload)
    return data
  },

  /** GET /manager/me */
  async getMe() {
    const { data } = await apiClient.get('/manager/me')
    return data
  },

  /** POST /manager/change-password */
  async changePassword(payload) {
    const { data } = await apiClient.post('/manager/change-password', payload)
    return data
  },

  /** GET /manager/cafe */
  async getCafe() {
    const { data } = await apiClient.get('/manager/cafe')
    return data
  },

  /** GET /manager/shift-summary */
  async getShiftSummary() {
    const { data } = await apiClient.get('/manager/shift-summary')
    return data
  },

  /** GET /manager/orders/queue */
  async getOrdersQueue(params = {}) {
    const { data } = await apiClient.get('/manager/orders/queue', { params })
    return data
  },

  /** GET /manager/staff */
  async listStaff(params = {}) {
    const { data } = await apiClient.get('/manager/staff', { params })
    return data
  },

  /** GET /manager/staff/:userId */
  async getStaffMember(userId) {
    const { data } = await apiClient.get(`/manager/staff/${userId}`)
    return data
  },

  /** PATCH /manager/staff/:userId/active */
  async toggleStaffActive(userId, payload) {
    const { data } = await apiClient.patch(`/manager/staff/${userId}/active`, payload)
    return data
  },
}
