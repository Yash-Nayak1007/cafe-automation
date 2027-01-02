import { apiClient } from '../api/client'
import { parseApiError } from '../utils/apiErrors'

let razorpayScriptPromise = null

function loadRazorpayCheckoutScript() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Browser window unavailable'))
  }
  if (window.Razorpay) {
    return Promise.resolve(window.Razorpay)
  }
  if (razorpayScriptPromise) {
    return razorpayScriptPromise
  }

  razorpayScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.async = true
    script.onload = () => {
      if (window.Razorpay) {
        resolve(window.Razorpay)
      } else {
        reject(new Error('Razorpay SDK loaded without window.Razorpay'))
      }
    }
    script.onerror = () => reject(new Error('Failed to load Razorpay Checkout SDK'))
    document.body.appendChild(script)
  }).catch((err) => {
    razorpayScriptPromise = null
    throw err
  })

  return razorpayScriptPromise
}

async function openRazorpayCheckout({
  payment,
  name,
  description,
  prefill,
  onVerify,
  onFailureRecord,
  extractPaidPayload,
}) {
  const Razorpay = await loadRazorpayCheckoutScript()

  return await new Promise((resolve) => {
    let settled = false
    let lastFailureReason = null

    const finish = (result) => {
      if (settled) return
      settled = true
      resolve(result)
    }

    try {
      const rzp = new Razorpay({
        key: payment.razorpay_key_id,
        amount: payment.amount,
        currency: payment.currency || 'INR',
        name,
        description,
        order_id: payment.razorpay_order_id,
        prefill,
        theme: {
          color: '#b85d19',
        },
        handler: async (response) => {
          try {
            const verifyData = await onVerify(response)
            finish({
              status: 'paid',
              payment,
              ...extractPaidPayload(verifyData),
            })
          } catch (verifyErr) {
            const parsed = parseApiError(verifyErr, 'Payment signature verification failed')
            finish({
              status: 'failed',
              reason: parsed.message,
              payment,
            })
          }
        },
        modal: {
          ondismiss: async () => {
            if (settled) return
            if (lastFailureReason) {
              let updatedData = null
              try {
                updatedData = await onFailureRecord?.(lastFailureReason)
              } catch {
                // Non-fatal if recording failure fails
              }
              finish({
                status: 'failed',
                reason: lastFailureReason,
                payment,
                ...(updatedData ? extractPaidPayload(updatedData) : {}),
              })
              return
            }
            finish({
              status: 'cancelled_by_user',
              reason: 'Razorpay checkout popup was closed before completing payment.',
              payment,
            })
          },
        },
      })

      rzp.on('payment.failed', (failure) => {
        lastFailureReason =
          failure?.error?.description ||
          failure?.error?.reason ||
          'Razorpay payment failed.'
      })

      rzp.open()
    } catch (openErr) {
      finish({
        status: 'failed',
        reason: openErr?.message || 'Unable to initialize Razorpay checkout.',
        payment,
      })
    }
  })
}

function classifyGatewayError(err) {
  const httpStatus = err?.response?.status
  const parsed = parseApiError(err, 'Unable to reach Razorpay payment gateway.')
  if (httpStatus === 503 || httpStatus === 404) {
    return {
      status: 'not_configured',
      reason:
        httpStatus === 404
          ? 'Payment gateway endpoints are not available on this backend.'
          : parsed.message || 'Razorpay credentials are not configured on the backend.',
    }
  }
  return {
    status: 'failed',
    reason: parsed.message,
  }
}

export const paymentService = {
  /**
   * Fetch Razorpay readiness strictly for a specific cafe (never falls back to platform keys).
   */
  async getGatewayStatus(cafeId) {
    if (!cafeId) {
      return {
        provider: 'razorpay',
        configured: false,
        mock_mode: false,
        live_checkout_ready: false,
        environment: 'unconfigured',
      }
    }
    try {
      const { data } = await apiClient.get(
        `/customer/cafes/${cafeId}/payments/razorpay/status`,
      )
      return (
        data?.gateway || {
          provider: 'razorpay',
          cafe_id: Number(cafeId),
          configured: false,
          mock_mode: false,
          live_checkout_ready: false,
          environment: 'unconfigured',
        }
      )
    } catch {
      return {
        provider: 'razorpay',
        cafe_id: Number(cafeId),
        configured: false,
        mock_mode: false,
        live_checkout_ready: false,
        environment: 'unconfigured',
      }
    }
  },

  /**
   * Create a Razorpay gateway order for a cafe/stall order using that cafe's own Razorpay account.
   */
  async initiateRazorpayPayment({ cafeId, order, cafe }) {
    try {
      const { data } = await apiClient.post(
        `/customer/cafes/${cafeId}/payments/razorpay/order`,
        { order_id: order.order_id },
      )
      const payment = data?.payment
      if (!payment?.razorpay_order_id || !payment?.razorpay_key_id) {
        return {
          status: 'failed',
          reason: 'Incomplete gateway order response from backend.',
        }
      }

      if (payment.gateway_order?.mock_mode) {
        return {
          status: 'mock_mode',
          payment,
          reason:
            'Backend Razorpay gateway is running in mock mode (RAZORPAY_MOCK_MODE=true). Set RAZORPAY_MOCK_MODE=false to launch live Razorpay Checkout.',
        }
      }

      return await openRazorpayCheckout({
        payment,
        name: cafe?.name || 'Cafe Order',
        description: `Order #${order.order_id}${order.table_no ? ` • Table ${order.table_no}` : ''}`,
        prefill: {
          name: order.customer_name || undefined,
          contact: order.customer_phone || undefined,
        },
        onVerify: async (response) => {
          const verifyRes = await apiClient.post(
            `/customer/cafes/${cafeId}/payments/razorpay/verify`,
            {
              order_id: order.order_id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            },
          )
          return verifyRes.data
        },
        onFailureRecord: async (reason) => {
          const failRes = await apiClient.post(
            `/customer/cafes/${cafeId}/payments/razorpay/failed`,
            {
              order_id: order.order_id,
              razorpay_order_id: payment.razorpay_order_id,
              reason,
            },
          )
          return failRes.data
        },
        extractPaidPayload: (dataPayload) => ({
          order: dataPayload?.order,
        }),
      })
    } catch (err) {
      return classifyGatewayError(err)
    }
  },

  /**
   * Pay a cafe owner's platform subscription invoice using platform Razorpay keys.
   */
  async initiateSubscriptionInvoicePayment({ invoice, cafe, owner }) {
    try {
      const { data } = await apiClient.post(
        `/owner/billing/invoices/${invoice.invoice_id}/razorpay/order`,
      )
      const payment = data?.payment
      if (!payment?.razorpay_order_id || !payment?.razorpay_key_id) {
        return {
          status: 'failed',
          reason: 'Incomplete platform payment order response from backend.',
        }
      }

      if (payment.gateway_order?.mock_mode) {
        return {
          status: 'mock_mode',
          payment,
          reason:
            'Backend Razorpay gateway is running in mock mode (RAZORPAY_MOCK_MODE=true). Set RAZORPAY_MOCK_MODE=false to launch live Razorpay Checkout.',
        }
      }

      return await openRazorpayCheckout({
        payment,
        name: 'BiteByte Platform Billing',
        description: `Invoice ${invoice.invoice_number}${cafe?.name ? ` • ${cafe.name}` : ''}`,
        prefill: {
          name: owner?.name || cafe?.owner_name || undefined,
          email: owner?.email || cafe?.email || undefined,
          contact: cafe?.phone || undefined,
        },
        onVerify: async (response) => {
          const verifyRes = await apiClient.post(
            `/owner/billing/invoices/${invoice.invoice_id}/razorpay/verify`,
            {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            },
          )
          return verifyRes.data
        },
        onFailureRecord: async (reason) => {
          const failRes = await apiClient.post(
            `/owner/billing/invoices/${invoice.invoice_id}/razorpay/failed`,
            {
              razorpay_order_id: payment.razorpay_order_id,
              reason,
            },
          )
          return failRes.data
        },
        extractPaidPayload: (dataPayload) => ({
          invoice: dataPayload?.invoice,
          subscription: dataPayload?.subscription,
        }),
      })
    } catch (err) {
      return classifyGatewayError(err)
    }
  },
}
