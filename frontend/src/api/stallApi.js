import { apiClient } from './client'
import { createSharedRoleApi } from './sharedAdminEndpoints'

const shared = createSharedRoleApi('/stall')

export const stallApi = {
  ...shared,

  async getCafe() {
    const { data } = await apiClient.get('/stall/cafe')
    return data
  },

  async updateCafe(payload) {
    const { data } = await apiClient.patch('/stall/cafe', payload)
    return data
  },

  async listStaff(params = {}) {
    const { data } = await apiClient.get('/stall/staff', { params })
    return data
  },

  async createStaff(payload) {
    const { data } = await apiClient.post('/stall/staff', payload)
    return data
  },

  async updateStaff(userId, payload) {
    const { data } = await apiClient.patch(`/stall/staff/${userId}`, payload)
    return data
  },

  async deleteStaff(userId) {
    const { data } = await apiClient.delete(`/stall/staff/${userId}`)
    return data
  },

  async getQr() {
    const { data } = await apiClient.get('/stall/qr')
    return data
  },

  async downloadQrPngBlob() {
    const { data } = await apiClient.get('/stall/qr/png', { responseType: 'blob' })
    return data
  },

  async getOrdersQueue() {
    const { data } = await apiClient.get('/stall/orders/queue')
    return data
  },

  async verifyPickup(payload) {
    const { data } = await apiClient.post('/stall/orders/verify-pickup', payload)
    return data
  },

  async handoverOrder(orderId) {
    const { data } = await apiClient.patch(`/stall/orders/${orderId}/handover`)
    return data
  },

  async getToday() {
    const { data } = await apiClient.get('/stall/today')
    return data
  },

  async getPaymentGateway() {
    const { data } = await apiClient.get('/stall/payment-gateway')
    return data
  },

  async savePaymentGateway(payload) {
    const { data } = await apiClient.put('/stall/payment-gateway', payload)
    return data
  },

  async testPaymentGateway() {
    const { data } = await apiClient.post('/stall/payment-gateway/test')
    return data
  },

  async disablePaymentGateway() {
    const { data } = await apiClient.post('/stall/payment-gateway/disable')
    return data
  },
}
