import { apiClient } from './client'

export const superAdminApi = {
  // Analytics
  async getAnalytics() {
    const { data } = await apiClient.get('/superadmin/analytics')
    return data
  },

  // Cafes
  async listCafes(params = {}) {
    const { data } = await apiClient.get('/superadmin/cafes', { params })
    return data
  },
  async getCafe(cafeId) {
    const { data } = await apiClient.get(`/superadmin/cafes/${cafeId}`)
    return data
  },
  async createCafe(payload) {
    const { data } = await apiClient.post('/superadmin/cafes', payload)
    return data
  },
  async updateCafe(cafeId, payload) {
    const { data } = await apiClient.patch(`/superadmin/cafes/${cafeId}`, payload)
    return data
  },
  async approveCafe(cafeId) {
    const { data } = await apiClient.post(`/superadmin/cafes/${cafeId}/approve`)
    return data
  },
  async rejectCafe(cafeId, payload = {}) {
    const { data } = await apiClient.post(`/superadmin/cafes/${cafeId}/reject`, payload)
    return data
  },
  async suspendCafe(cafeId, payload = {}) {
    const { data } = await apiClient.post(`/superadmin/cafes/${cafeId}/suspend`, payload)
    return data
  },
  async reactivateCafe(cafeId) {
    const { data } = await apiClient.post(`/superadmin/cafes/${cafeId}/reactivate`)
    return data
  },
  async softDeleteCafe(cafeId, payload = {}) {
    const { data } = await apiClient.delete(`/superadmin/cafes/${cafeId}`, { data: payload })
    return data
  },
  async restoreCafe(cafeId) {
    const { data } = await apiClient.post(`/superadmin/cafes/${cafeId}/restore`)
    return data
  },
  async resetOwnerPassword(cafeId, payload) {
    const { data } = await apiClient.post(`/superadmin/cafes/${cafeId}/reset-owner-password`, payload)
    return data
  },
  async forceLogoutCafe(cafeId) {
    const { data } = await apiClient.post(`/superadmin/cafes/${cafeId}/force-logout`)
    return data
  },
  async impersonateCafeOwner(cafeId) {
    const { data } = await apiClient.post(`/superadmin/cafes/${cafeId}/impersonate`)
    return data
  },
  async downloadCafeQrPngBlob(cafeId) {
    const { data } = await apiClient.get(`/superadmin/cafes/${cafeId}/qr/png`, {
      responseType: 'blob',
    })
    return data
  },
  async exportCafeData(cafeId) {
    const { data } = await apiClient.get(`/superadmin/cafes/${cafeId}/export`)
    return data
  },
  async listCafeNotes(cafeId) {
    const { data } = await apiClient.get(`/superadmin/cafes/${cafeId}/notes`)
    return data
  },
  async createCafeNote(cafeId, payload) {
    const { data } = await apiClient.post(`/superadmin/cafes/${cafeId}/notes`, payload)
    return data
  },
  async deleteCafeNote(cafeId, noteId) {
    const { data } = await apiClient.delete(`/superadmin/cafes/${cafeId}/notes/${noteId}`)
    return data
  },

  // Food Courts
  async listFoodCourts() {
    const { data } = await apiClient.get('/superadmin/food-courts')
    return data
  },
  async getFoodCourt(fcId) {
    const { data } = await apiClient.get(`/superadmin/food-courts/${fcId}`)
    return data
  },
  async createFoodCourt(payload) {
    const { data } = await apiClient.post('/superadmin/food-courts', payload)
    return data
  },
  async updateFoodCourt(fcId, payload) {
    const { data } = await apiClient.patch(`/superadmin/food-courts/${fcId}`, payload)
    return data
  },
  async deleteFoodCourt(fcId) {
    const { data } = await apiClient.delete(`/superadmin/food-courts/${fcId}`)
    return data
  },
  async addFoodCourtStall(fcId, payload) {
    const { data } = await apiClient.post(`/superadmin/food-courts/${fcId}/stalls`, payload)
    return data
  },
  async removeFoodCourtStall(fcId, cafeId) {
    const { data } = await apiClient.delete(`/superadmin/food-courts/${fcId}/stalls/${cafeId}`)
    return data
  },
  async assignFoodCourtManager(fcId, payload) {
    const { data } = await apiClient.post(`/superadmin/food-courts/${fcId}/managers`, payload)
    return data
  },
  async getFoodCourtReports(fcId, params = {}) {
    const { data } = await apiClient.get(`/superadmin/food-courts/${fcId}/reports`, { params })
    return data
  },

  // Plans, Subscriptions, Coupons, Invoices
  async listPlans() {
    const { data } = await apiClient.get('/superadmin/plans')
    return data
  },
  async createPlan(payload) {
    const { data } = await apiClient.post('/superadmin/plans', payload)
    return data
  },
  async updatePlan(planId, payload) {
    const { data } = await apiClient.patch(`/superadmin/plans/${planId}`, payload)
    return data
  },
  async deletePlan(planId) {
    const { data } = await apiClient.delete(`/superadmin/plans/${planId}`)
    return data
  },
  async listSubscriptions(params = {}) {
    const { data } = await apiClient.get('/superadmin/subscriptions', { params })
    return data
  },
  async assignSubscription(payload) {
    const { data } = await apiClient.post('/superadmin/subscriptions/assign', payload)
    return data
  },
  async changeSubscriptionPlan(subId, payload) {
    const { data } = await apiClient.post(`/superadmin/subscriptions/${subId}/change-plan`, payload)
    return data
  },
  async extendSubscription(subId, payload) {
    const { data } = await apiClient.post(`/superadmin/subscriptions/${subId}/extend`, payload)
    return data
  },
  async markSubscriptionPastDue(subId, payload = {}) {
    const { data } = await apiClient.post(`/superadmin/subscriptions/${subId}/mark-past-due`, payload)
    return data
  },
  async cancelSubscription(subId, payload = {}) {
    const { data } = await apiClient.post(`/superadmin/subscriptions/${subId}/cancel`, payload)
    return data
  },
  async listCoupons() {
    const { data } = await apiClient.get('/superadmin/coupons')
    return data
  },
  async createCoupon(payload) {
    const { data } = await apiClient.post('/superadmin/coupons', payload)
    return data
  },
  async updateCoupon(couponId, payload) {
    const { data } = await apiClient.patch(`/superadmin/coupons/${couponId}`, payload)
    return data
  },
  async deleteCoupon(couponId) {
    const { data } = await apiClient.delete(`/superadmin/coupons/${couponId}`)
    return data
  },
  async listInvoices(params = {}) {
    const { data } = await apiClient.get('/superadmin/invoices', { params })
    return data
  },
  async createInvoice(payload) {
    const { data } = await apiClient.post('/superadmin/invoices', payload)
    return data
  },
  async updateInvoice(invoiceId, payload) {
    const { data } = await apiClient.patch(`/superadmin/invoices/${invoiceId}`, payload)
    return data
  },

  // Users, Security & Audit
  async listUsers(params = {}) {
    const { data } = await apiClient.get('/superadmin/users', { params })
    return data
  },
  async createPlatformAdmin(payload) {
    const { data } = await apiClient.post('/superadmin/platform-admins', payload)
    return data
  },
  async updateUser(userId, payload) {
    const { data } = await apiClient.patch(`/superadmin/users/${userId}`, payload)
    return data
  },
  async resetUserPassword(userId, payload) {
    const { data } = await apiClient.post(`/superadmin/users/${userId}/reset-password`, payload)
    return data
  },
  async forceLogoutUser(userId) {
    const { data } = await apiClient.post(`/superadmin/users/${userId}/force-logout`)
    return data
  },
  async listAuditLogs(params = {}) {
    const { data } = await apiClient.get('/superadmin/audit-logs', { params })
    return data
  },
  async listLoginHistory(params = {}) {
    const { data } = await apiClient.get('/superadmin/login-history', { params })
    return data
  },
  async listSessions(params = {}) {
    const { data } = await apiClient.get('/superadmin/sessions', { params })
    return data
  },
  async revokeSession(sessionId) {
    const { data } = await apiClient.post(`/superadmin/sessions/${sessionId}/revoke`)
    return data
  },

  // System
  async listAnnouncements() {
    const { data } = await apiClient.get('/superadmin/announcements')
    return data
  },
  async createAnnouncement(payload) {
    const { data } = await apiClient.post('/superadmin/announcements', payload)
    return data
  },
  async updateAnnouncement(id, payload) {
    const { data } = await apiClient.patch(`/superadmin/announcements/${id}`, payload)
    return data
  },
  async deleteAnnouncement(id) {
    const { data } = await apiClient.delete(`/superadmin/announcements/${id}`)
    return data
  },
  async listTickets(params = {}) {
    const { data } = await apiClient.get('/superadmin/tickets', { params })
    return data
  },
  async createTicket(payload) {
    const { data } = await apiClient.post('/superadmin/tickets', payload)
    return data
  },
  async updateTicket(id, payload) {
    const { data } = await apiClient.patch(`/superadmin/tickets/${id}`, payload)
    return data
  },
  async getSettings() {
    const { data } = await apiClient.get('/superadmin/settings')
    return data
  },
  async updateSettings(settings) {
    const { data } = await apiClient.patch('/superadmin/settings', { settings })
    return data
  },
}

