import { apiClient } from './client'

export const qrApi = {
  async listTables(prefix, params = {}) {
    const { data } = await apiClient.get(`${prefix}/tables`, { params })
    return data
  },

  async createTable(prefix, payload) {
    const { data } = await apiClient.post(`${prefix}/tables`, payload)
    return data
  },

  async bulkCreateTables(prefix, payload) {
    const { data } = await apiClient.post(`${prefix}/tables/bulk`, payload)
    return data
  },

  async updateTable(prefix, tableId, payload) {
    const { data } = await apiClient.patch(`${prefix}/tables/${tableId}`, payload)
    return data
  },

  async deleteTable(prefix, tableId) {
    const { data } = await apiClient.delete(`${prefix}/tables/${tableId}`)
    return data
  },
}

