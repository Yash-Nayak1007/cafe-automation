import { apiClient } from './client'

export const foodCourtApi = {
  // Public Customer Endpoints
  async listFoodCourts(params = {}) {
    const { data } = await apiClient.get('/foodcourt', { params })
    return data
  },

  async getFoodCourt(foodCourtId, params = {}) {
    const { data } = await apiClient.get(`/foodcourt/${foodCourtId}`, { params })
    return data
  },

  async getMenu(foodCourtId, params = {}) {
    const { data } = await apiClient.get(`/foodcourt/${foodCourtId}/menu`, { params })
    return data
  },

  async quoteOrder(foodCourtId, payload) {
    const { data } = await apiClient.post(`/foodcourt/${foodCourtId}/orders/quote`, payload)
    return data
  },

  async createOrder(foodCourtId, payload) {
    const { data } = await apiClient.post(`/foodcourt/${foodCourtId}/orders`, payload)
    return data
  },

  async lookupOrders(foodCourtId, params = {}) {
    const { data } = await apiClient.get(`/foodcourt/${foodCourtId}/orders`, { params })
    return data
  },

  async getOrder(foodCourtId, fcOrderId) {
    const { data } = await apiClient.get(`/foodcourt/${foodCourtId}/orders/${fcOrderId}`)
    return data
  },

  async cancelOrder(foodCourtId, fcOrderId, payload = {}) {
    const { data } = await apiClient.post(`/foodcourt/${foodCourtId}/orders/${fcOrderId}/cancel`, payload)
    return data
  },

  async cancelStallOrder(foodCourtId, fcOrderId, orderId) {
    const { data } = await apiClient.post(
      `/foodcourt/${foodCourtId}/orders/${fcOrderId}/stalls/${orderId}/cancel`,
    )
    return data
  },

  async switchStallOrderToCounter(foodCourtId, fcOrderId, orderId) {
    const { data } = await apiClient.post(
      `/foodcourt/${foodCourtId}/orders/${fcOrderId}/stalls/${orderId}/switch-to-counter`,
    )
    return data
  },

  async getReadyDisplay(foodCourtId) {
    const { data } = await apiClient.get(`/foodcourt/${foodCourtId}/display`)
    return data
  },

  // Food Court Manager Endpoints
  async getProfile(params = {}) {
    const { data } = await apiClient.get('/foodcourt/manage/profile', { params })
    return data
  },

  async updateProfile(payload, params = {}) {
    const { data } = await apiClient.patch('/foodcourt/manage/profile', payload, { params })
    return data
  },

  async listStalls(params = {}) {
    const { data } = await apiClient.get('/foodcourt/manage/stalls', { params })
    return data
  },

  async assignStall(payload, params = {}) {
    const { data } = await apiClient.post('/foodcourt/manage/stalls', payload, { params })
    return data
  },

  async updateStall(cafeId, payload, params = {}) {
    const { data } = await apiClient.patch(`/foodcourt/manage/stalls/${cafeId}`, payload, { params })
    return data
  },

  async unassignStall(cafeId, params = {}) {
    const { data } = await apiClient.delete(`/foodcourt/manage/stalls/${cafeId}`, { params })
    return data
  },

  async listStallQrs(params = {}) {
    const { data } = await apiClient.get('/foodcourt/manage/stalls/qrs', { params })
    return data
  },

  async getStallQr(cafeId, params = {}) {
    const { data } = await apiClient.get(`/foodcourt/manage/stalls/${cafeId}/qr`, { params })
    return data
  },

  async downloadStallQrPngBlob(cafeId, params = {}) {
    const { data } = await apiClient.get(`/foodcourt/manage/stalls/${cafeId}/qr/png`, {
      params,
      responseType: 'blob',
    })
    return data
  },

  async listManagedOrders(params = {}) {
    const { data } = await apiClient.get('/foodcourt/manage/orders', { params })
    return data
  },

  async listManagedFcOrders(params = {}) {
    const { data } = await apiClient.get('/foodcourt/manage/fc-orders', { params })
    return data
  },

  async updateFcOrderPayment(fcOrderId, payload, params = {}) {
    const { data } = await apiClient.patch(
      `/foodcourt/manage/fc-orders/${fcOrderId}/payment`,
      payload,
      { params },
    )
    return data
  },

  async getReports(params = {}) {
    const { data } = await apiClient.get('/foodcourt/manage/reports', { params })
    return data
  },

  async exportReportsCsv(params = {}) {
    const res = await apiClient.get('/foodcourt/manage/reports/export', {
      params,
      responseType: 'blob',
    })
    return res.data
  },
}

