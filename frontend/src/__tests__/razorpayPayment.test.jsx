import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '../api/client'
import { paymentService } from '../services/paymentService'

describe('paymentService Razorpay Standard Checkout flow', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    delete window.Razorpay
  })

  it('creates order, opens Razorpay modal, and verifies signature on success', async () => {
    const postSpy = vi.spyOn(apiClient, 'post').mockImplementation(async (url) => {
      if (url.endsWith('/payments/razorpay/order')) {
        return {
          data: {
            payment: {
              order_id: 42,
              razorpay_order_id: 'order_rzp_42',
              razorpay_key_id: 'rzp_test_mock_key_id',
              amount: 21000,
              currency: 'INR',
              gateway_order: { id: 'order_rzp_42', status: 'created' },
            },
          },
        }
      }
      if (url.endsWith('/payments/razorpay/verify')) {
        return {
          data: {
            order: { order_id: 42, payment_status: 'paid', razorpay_payment_id: 'pay_rzp_99' },
          },
        }
      }
      throw new Error(`Unexpected POST ${url}`)
    })

    let capturedOptions = null
    window.Razorpay = function MockRazorpay(options) {
      capturedOptions = options
      this.on = vi.fn()
      this.open = () => {
        options.handler({
          razorpay_order_id: 'order_rzp_42',
          razorpay_payment_id: 'pay_rzp_99',
          razorpay_signature: 'sig_abc',
        })
      }
    }

    const result = await paymentService.initiateRazorpayPayment({
      cafeId: 1,
      order: { order_id: 42, customer_name: 'Aarav', customer_phone: '9999999999' },
      cafe: { name: 'Brew Haven' },
    })

    expect(result.status).toBe('paid')
    expect(result.order.payment_status).toBe('paid')
    expect(capturedOptions.order_id).toBe('order_rzp_42')
    expect(capturedOptions.key).toBe('rzp_test_mock_key_id')
    expect(postSpy).toHaveBeenCalledWith('/customer/cafes/1/payments/razorpay/verify', {
      order_id: 42,
      razorpay_order_id: 'order_rzp_42',
      razorpay_payment_id: 'pay_rzp_99',
      razorpay_signature: 'sig_abc',
    })
  })

  it('handles modal dismiss as user cancellation', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      data: {
        payment: {
          order_id: 43,
          razorpay_order_id: 'order_rzp_43',
          razorpay_key_id: 'rzp_test_mock_key_id',
          amount: 15000,
          currency: 'INR',
          gateway_order: { id: 'order_rzp_43', status: 'created' },
        },
      },
    })

    window.Razorpay = function MockRazorpay(options) {
      this.on = vi.fn()
      this.open = () => {
        options.modal.ondismiss()
      }
    }

    const result = await paymentService.initiateRazorpayPayment({
      cafeId: 1,
      order: { order_id: 43 },
      cafe: { name: 'Brew Haven' },
    })

    expect(result.status).toBe('cancelled_by_user')
    expect(result.reason).toMatch(/closed before completing payment/i)
  })

  it('handles payment.failed event and records failure', async () => {
    const postSpy = vi.spyOn(apiClient, 'post').mockImplementation(async (url) => {
      if (url.endsWith('/payments/razorpay/order')) {
        return {
          data: {
            payment: {
              order_id: 44,
              razorpay_order_id: 'order_rzp_44',
              razorpay_key_id: 'rzp_test_mock_key_id',
              amount: 15000,
              currency: 'INR',
              gateway_order: { id: 'order_rzp_44', status: 'created' },
            },
          },
        }
      }
      if (url.endsWith('/payments/razorpay/failed')) {
        return {
          data: {
            order: { order_id: 44, payment_status: 'failed' },
          },
        }
      }
      throw new Error(`Unexpected POST ${url}`)
    })

    window.Razorpay = function MockRazorpay(options) {
      const listeners = {}
      this.on = (event, cb) => {
        listeners[event] = cb
      }
      this.open = async () => {
        listeners['payment.failed']?.({
          error: { description: 'Insufficient funds' },
        })
        await options.modal.ondismiss()
      }
    }

    const result = await paymentService.initiateRazorpayPayment({
      cafeId: 1,
      order: { order_id: 44 },
      cafe: { name: 'Brew Haven' },
    })

    expect(result.status).toBe('failed')
    expect(result.reason).toBe('Insufficient funds')
    expect(postSpy).toHaveBeenCalledWith('/customer/cafes/1/payments/razorpay/failed', {
      order_id: 44,
      razorpay_order_id: 'order_rzp_44',
      reason: 'Insufficient funds',
    })
  })
})
