import { apiClient } from './client'

/**
 * Create 1:1 endpoint wrappers for shared resource routes mounted identically
 * under both /manager/* and /owner/* prefixes on the Flask backend.
 */
export function createSharedRoleApi(prefix) {
  return {
    // Categories
    async listCategories(params = {}) {
      const { data } = await apiClient.get(`${prefix}/categories`, { params })
      return data
    },
    async createCategory(payload) {
      const { data } = await apiClient.post(`${prefix}/categories`, payload)
      return data
    },
    async reorderCategories(payload) {
      const { data } = await apiClient.patch(`${prefix}/categories/reorder`, payload)
      return data
    },
    async getCategory(categoryId) {
      const { data } = await apiClient.get(`${prefix}/categories/${categoryId}`)
      return data
    },
    async updateCategory(categoryId, payload) {
      const { data } = await apiClient.patch(`${prefix}/categories/${categoryId}`, payload)
      return data
    },
    async deleteCategory(categoryId) {
      const { data } = await apiClient.delete(`${prefix}/categories/${categoryId}`)
      return data
    },

    // Menu Items
    async listMenuItems(params = {}) {
      const { data } = await apiClient.get(`${prefix}/menu-items`, { params })
      return data
    },
    async createMenuItem(payload) {
      const { data } = await apiClient.post(`${prefix}/menu-items`, payload)
      return data
    },
    async getMenuItem(itemId) {
      const { data } = await apiClient.get(`${prefix}/menu-items/${itemId}`)
      return data
    },
    async updateMenuItem(itemId, payload) {
      const { data } = await apiClient.patch(`${prefix}/menu-items/${itemId}`, payload)
      return data
    },
    async toggleMenuItemAvailability(itemId, payload) {
      const { data } = await apiClient.patch(
        `${prefix}/menu-items/${itemId}/availability`,
        payload === undefined ? {} : payload,
      )
      return data
    },
    async deleteMenuItem(itemId) {
      const { data } = await apiClient.delete(`${prefix}/menu-items/${itemId}`)
      return data
    },

    // Variants
    async listVariants(itemId) {
      const { data } = await apiClient.get(`${prefix}/menu-items/${itemId}/variants`)
      return data
    },
    async addVariant(itemId, payload) {
      const { data } = await apiClient.post(`${prefix}/menu-items/${itemId}/variants`, payload)
      return data
    },
    async replaceVariants(itemId, payload) {
      const { data } = await apiClient.put(`${prefix}/menu-items/${itemId}/variants`, payload)
      return data
    },
    async updateVariant(itemId, variantId, payload) {
      const { data } = await apiClient.patch(
        `${prefix}/menu-items/${itemId}/variants/${variantId}`,
        payload,
      )
      return data
    },
    async deleteVariant(itemId, variantId) {
      const { data } = await apiClient.delete(
        `${prefix}/menu-items/${itemId}/variants/${variantId}`,
      )
      return data
    },

    // Addon Groups & Addons
    async listAddonGroups(params = {}) {
      const { data } = await apiClient.get(`${prefix}/addon-groups`, { params })
      return data
    },
    async createAddonGroup(payload) {
      const { data } = await apiClient.post(`${prefix}/addon-groups`, payload)
      return data
    },
    async getAddonGroup(groupId) {
      const { data } = await apiClient.get(`${prefix}/addon-groups/${groupId}`)
      return data
    },
    async updateAddonGroup(groupId, payload) {
      const { data } = await apiClient.patch(`${prefix}/addon-groups/${groupId}`, payload)
      return data
    },
    async deleteAddonGroup(groupId) {
      const { data } = await apiClient.delete(`${prefix}/addon-groups/${groupId}`)
      return data
    },
    async addAddonToGroup(groupId, payload) {
      const { data } = await apiClient.post(`${prefix}/addon-groups/${groupId}/addons`, payload)
      return data
    },
    async updateAddon(addonId, payload) {
      const { data } = await apiClient.patch(`${prefix}/addons/${addonId}`, payload)
      return data
    },
    async toggleAddonAvailability(addonId, payload) {
      const { data } = await apiClient.patch(
        `${prefix}/addons/${addonId}/availability`,
        payload === undefined ? {} : payload,
      )
      return data
    },
    async deleteAddon(addonId) {
      const { data } = await apiClient.delete(`${prefix}/addons/${addonId}`)
      return data
    },
    async attachAddonGroupsToItem(itemId, payload) {
      const { data } = await apiClient.put(`${prefix}/menu-items/${itemId}/addon-groups`, payload)
      return data
    },

    // Orders
    async listOrders(params = {}) {
      const { data } = await apiClient.get(`${prefix}/orders`, { params })
      return data
    },
    async getOrder(orderId) {
      const { data } = await apiClient.get(`${prefix}/orders/${orderId}`)
      return data
    },
    async updateOrder(orderId, payload) {
      const { data } = await apiClient.patch(`${prefix}/orders/${orderId}`, payload)
      return data
    },
    async updateOrderStatus(orderId, payload) {
      const { data } = await apiClient.patch(`${prefix}/orders/${orderId}/status`, payload)
      return data
    },
    async updateOrderPayment(orderId, payload) {
      const { data } = await apiClient.patch(`${prefix}/orders/${orderId}/payment`, payload)
      return data
    },
    async cancelOrder(orderId) {
      const { data } = await apiClient.post(`${prefix}/orders/${orderId}/cancel`)
      return data
    },

    // Discounts (shared GET/POST/PATCH)
    async listDiscounts(params = {}) {
      const { data } = await apiClient.get(`${prefix}/discounts`, { params })
      return data
    },
    async createDiscount(payload) {
      const { data } = await apiClient.post(`${prefix}/discounts`, payload)
      return data
    },
    async getDiscount(discountId) {
      const { data } = await apiClient.get(`${prefix}/discounts/${discountId}`)
      return data
    },
    async updateDiscount(discountId, payload) {
      const { data } = await apiClient.patch(`${prefix}/discounts/${discountId}`, payload)
      return data
    },
  }
}
