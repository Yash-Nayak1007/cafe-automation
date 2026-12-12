import { apiClient } from '../api/client'
import { parseApiError } from '../utils/apiErrors'

/**
 * Payment Gateway Abstraction (Razorpay Test Mode).
 *
 * NOTE ON CORE API GAP:
 * Core documented API endpoints do not include online payment gateway
 * order/verification routes. The local Flask backend includes two extension
 * routes (/customer/cafes/:cafeId/payments/razorpay/order and .../verify),
 * which require live Razorpay test credentials and Checkout.js to complete
 * without mocking. This service never fakes signatures or payment success.
 */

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

export const paymentService = {
  getGatewayInfo() {
    return {
      provider: 'Razorpay (Test Mode)',
      coreApiStatus: 'pending_backend',
      description:
        'Online payment gateway order creation & signature verification are outside the core documented API (marked pending backend unless live Razorpay test extension keys are configured).',
    }
  },

  /**
   * Attempt to create a Razorpay gateway order and launch Razorpay Test Checkout.
   * Never fakes payment verification if endpoints are missing, unconfigured, or in server mock mode.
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
          status: 'pending_backend',
          reason: 'Incomplete gateway order response from backend.',
        }
      }

      if (payment.gateway_order?.mock_mode) {
        return {
          status: 'pending_backend',
          payment,
          reason:
            'Backend Razorpay gateway is running in server mock mode without live Razorpay Checkout test keys. Signature verification cannot be completed from the browser without faking credentials; order remains pending payment at counter.',
        }
      }

      const Razorpay = await loadRazorpayCheckoutScript()
      return await new Promise((resolve) => {
        const rzp = new Razorpay({
          key: payment.razorpay_key_id,
          amount: payment.amount,
          currency: payment.currency || cafe?.currency || 'INR',
          name: cafe?.name || 'Cafe Order',
          description: `Order #${order.order_id}${order.table_no ? ` • Table ${order.table_no}` : ''}`,
          order_id: payment.razorpay_order_id,
          prefill: {
            name: order.customer_name || undefined,
            contact: order.customer_phone || undefined,
          },
          theme: {
            color: '#b85d19',
          },
          handler: async (response) => {
            try {
              const verifyRes = await apiClient.post(
                `/customer/cafes/${cafeId}/payments/razorpay/verify`,
                {
                  order_id: order.order_id,
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                },
              )
              resolve({
                status: 'paid',
                order: verifyRes.data?.order,
                payment,
              })
            } catch (verifyErr) {
              const parsed = parseApiError(verifyErr, 'Payment signature verification failed')
              resolve({
                status: 'failed',
                reason: parsed.message,
                payment,
              })
            }
          },
          modal: {
            ondismiss: () => {
              resolve({
                status: 'cancelled_by_user',
                reason: 'Razorpay checkout popup was closed before completing payment.',
                payment,
              })
            },
          },
        })

        rzp.on('payment.failed', (failure) => {
          resolve({
            status: 'failed',
            reason: failure?.error?.description || 'Razorpay test payment failed.',
            payment,
          })
        })

        rzp.open()
      })
    } catch (err) {
      const status = err?.response?.status
      const parsed = parseApiError(err)
      if (status === 404 || status === 501 || status === 503 || status === 502) {
        return {
          status: 'pending_backend',
          reason:
            status === 404
              ? 'Payment gateway endpoints are not available on this backend (pending backend).'
              : parsed.message || 'Payment gateway is pending backend Razorpay credentials.',
        }
      }
      return {
        status: 'pending_backend',
        reason: parsed.message,
      }
    }
  },
}
