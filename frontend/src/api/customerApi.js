import { apiClient } from './client'

export const customerApi = {
  /** GET /customer/cafes */
  async listCafes(params = {}) {
    const { data } = await apiClient.get('/customer/cafes', { params })
    return data
  },

  /** GET /customer/cafes/:cafeId */
  async getCafe(cafeId, params = {}) {
    const { data } = await apiClient.get(`/customer/cafes/${cafeId}`, { params })
    return data
  },

  /** GET /customer/cafes/:cafeId/menu */
  async getCafeMenu(cafeId, params = {}) {
    const { data } = await apiClient.get(`/customer/cafes/${cafeId}/menu`, { params })
    return data
  },

  /** GET /customer/cafes/:cafeId/items/:itemId */
  async getMenuItem(cafeId, itemId) {
    const { data } = await apiClient.get(`/customer/cafes/${cafeId}/items/${itemId}`)
    return data
  },

  /** POST /customer/cafes/:cafeId/orders/quote */
  async quoteOrder(cafeId, payload) {
    const { data } = await apiClient.post(`/customer/cafes/${cafeId}/orders/quote`, payload)
    return data
  },

  /** POST /customer/cafes/:cafeId/orders */
  async createOrder(cafeId, payload) {
    const { data } = await apiClient.post(`/customer/cafes/${cafeId}/orders`, payload)
    return data
  },

  /** POST /customer/orders */
  async createOrderWithBodyCafe(payload) {
    const { data } = await apiClient.post('/customer/orders', payload)
    return data
  },

  /** GET /customer/cafes/:cafeId/orders */
  async lookupOrders(cafeId, params = {}) {
    const { data } = await apiClient.get(`/customer/cafes/${cafeId}/orders`, { params })
    return data
  },

  /** GET /customer/cafes/:cafeId/orders/:orderId */
  async getOrder(cafeId, orderId) {
    const { data } = await apiClient.get(`/customer/cafes/${cafeId}/orders/${orderId}`)
    return data
  },

  /** POST /customer/cafes/:cafeId/orders/:orderId/cancel */
  async cancelOrder(cafeId, orderId) {
    const { data } = await apiClient.post(`/customer/cafes/${cafeId}/orders/${orderId}/cancel`)
    return data
  },

  /** POST /customer/cafes/:cafeId/orders/:orderId/switch-to-counter */
  async switchOrderToCounter(cafeId, orderId) {
    const { data } = await apiClient.post(
      `/customer/cafes/${cafeId}/orders/${orderId}/switch-to-counter`,
    )
    return data
  },

  /** GET /customer/push/vapid-public-key */
  async getVapidPublicKey() {
    const { data } = await apiClient.get('/customer/push/vapid-public-key')
    return data
  },

  /** POST /customer/orders/:orderId/push-subscribe */
  async subscribePush(orderId, payload) {
    const { data } = await apiClient.post(`/customer/orders/${orderId}/push-subscribe`, payload)
    return data
  },
}
