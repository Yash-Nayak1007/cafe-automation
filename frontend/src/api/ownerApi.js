import { apiClient } from './client'
import { createSharedRoleApi } from './sharedAdminEndpoints'

const sharedOwner = createSharedRoleApi('/owner')

export const ownerApi = {
  ...sharedOwner,

  /** GET /owner/dashboard */
  async getDashboard() {
    const { data } = await apiClient.get('/owner/dashboard')
    return data
  },

  /** GET /owner/analytics/top-items */
  async getTopItems(params = {}) {
    const { data } = await apiClient.get('/owner/analytics/top-items', { params })
    return data
  },

  /** POST /owner/register */
  async registerCafe(payload) {
    const { data } = await apiClient.post('/owner/register', payload)
    return data
  },

  /** POST /owner/login */
  async login(payload) {
    const { data } = await apiClient.post('/owner/login', payload)
    return data
  },

  /** GET /owner/me */
  async getMe() {
    const { data } = await apiClient.get('/owner/me')
    return data
  },

  /** POST /owner/change-password */
  async changePassword(payload) {
    const { data } = await apiClient.post('/owner/change-password', payload)
    return data
  },

  /** GET /owner/cafe */
  async getCafe() {
    const { data } = await apiClient.get('/owner/cafe')
    return data
  },

  /** PATCH /owner/cafe */
  async updateCafe(payload) {
    const { data } = await apiClient.patch('/owner/cafe', payload)
    return data
  },

  /** GET /owner/staff */
  async listStaff(params = {}) {
    const { data } = await apiClient.get('/owner/staff', { params })
    return data
  },

  /** POST /owner/staff */
  async createStaff(payload) {
    const { data } = await apiClient.post('/owner/staff', payload)
    return data
  },

  /** GET /owner/staff/:userId */
  async getStaffMember(userId) {
    const { data } = await apiClient.get(`/owner/staff/${userId}`)
    return data
  },

  /** PATCH /owner/staff/:userId */
  async updateStaff(userId, payload) {
    const { data } = await apiClient.patch(`/owner/staff/${userId}`, payload)
    return data
  },

  /** DELETE /owner/staff/:userId */
  async deleteStaff(userId) {
    const { data } = await apiClient.delete(`/owner/staff/${userId}`)
    return data
  },

  /** DELETE /owner/discounts/:discountId */
  async deleteDiscount(discountId) {
    const { data } = await apiClient.delete(`/owner/discounts/${discountId}`)
    return data
  },

  /** GET /owner/subscription */
  async getSubscription() {
    const { data } = await apiClient.get('/owner/subscription')
    return data
  },

  /** GET /owner/payment-gateway */
  async getPaymentGateway() {
    const { data } = await apiClient.get('/owner/payment-gateway')
    return data
  },

  /** PUT /owner/payment-gateway */
  async savePaymentGateway(payload) {
    const { data } = await apiClient.put('/owner/payment-gateway', payload)
    return data
  },

  /** POST /owner/payment-gateway/test */
  async testPaymentGateway() {
    const { data } = await apiClient.post('/owner/payment-gateway/test')
    return data
  },

  /** POST /owner/payment-gateway/disable */
  async disablePaymentGateway() {
    const { data } = await apiClient.post('/owner/payment-gateway/disable')
    return data
  },

  /** GET /owner/billing */
  async getBilling() {
    const { data } = await apiClient.get('/owner/billing')
    return data
  },

  /** POST /owner/billing/renew */
  async renewOrChangePlan(payload = {}) {
    const { data } = await apiClient.post('/owner/billing/renew', payload)
    return data
  },

  /** POST /owner/billing/invoices/:invoiceId/razorpay/order */
  async createInvoiceRazorpayOrder(invoiceId) {
    const { data } = await apiClient.post(`/owner/billing/invoices/${invoiceId}/razorpay/order`)
    return data
  },

  /** POST /owner/billing/invoices/:invoiceId/razorpay/verify */
  async verifyInvoiceRazorpayPayment(invoiceId, payload) {
    const { data } = await apiClient.post(
      `/owner/billing/invoices/${invoiceId}/razorpay/verify`,
      payload,
    )
    return data
  },

  /** POST /owner/billing/invoices/:invoiceId/razorpay/failed */
  async failInvoiceRazorpayPayment(invoiceId, payload = {}) {
    const { data } = await apiClient.post(
      `/owner/billing/invoices/${invoiceId}/razorpay/failed`,
      payload,
    )
    return data
  },
}
