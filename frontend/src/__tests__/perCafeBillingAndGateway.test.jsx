import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { customerApi, foodCourtApi, ownerApi } from '../api'
import { apiClient } from '../api/client'
import { PaymentGatewaySettingsCard } from '../components/payments/PaymentGatewaySettingsCard'
import { CustomerCheckoutPage } from '../pages/customer/CustomerCheckoutPage'
import { FoodCourtCheckoutPage } from '../pages/foodcourt/FoodCourtCheckoutPage'
import { OwnerBillingPage } from '../pages/owner/OwnerBillingPage'
import { paymentService } from '../services/paymentService'
import { useAuthStore } from '../store/authStore'
import { useCartStore } from '../store/cartStore'
import { useFoodCourtCartStore } from '../store/foodCourtCartStore'

describe('Per-Cafe Gateway, Food Court Per-Stall Checkout & Owner Subscription Billing', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    delete window.Razorpay

    useAuthStore.setState({
      token: 'tok-owner',
      user: { user_id: 1, name: 'Asha Owner', email: 'asha@cafe.test', role: 'owner' },
      cafe: { cafe_id: 42, name: 'Cafe Espresso', slug: 'cafe-espresso', currency: 'INR' },
      foodCourt: null,
      isImpersonating: false,
      impersonatedBy: null,
    })

    useCartStore.setState({
      cafeId: 7,
      tableNo: 'T3',
      discountCode: '',
      items: [
        {
          lineKey: '10::base::::',
          item_id: 10,
          item_name: 'Cold Coffee',
          variant_id: null,
          variant_label: null,
          addon_ids: [],
          addon_names: [],
          quantity: 1,
          notes: null,
          is_veg: true,
        },
      ],
    })

    useFoodCourtCartStore.setState({
      foodCourtId: 9,
      tableNo: '5',
      discountCodes: {},
      stallNotes: {},
      items: [
        {
          lineKey: '1::101::base::::',
          cafe_id: 1,
          cafe_name: 'Chai Express',
          item_id: 101,
          item_name: 'Masala Chai',
          variant_id: null,
          variant_label: null,
          addon_ids: [],
          addon_names: [],
          quantity: 1,
          notes: null,
          is_veg: true,
        },
        {
          lineKey: '2::202::base::::',
          cafe_id: 2,
          cafe_name: 'Wok Bowl',
          item_id: 202,
          item_name: 'Noodle Bowl',
          variant_id: null,
          variant_label: null,
          addon_ids: [],
          addon_names: [],
          quantity: 1,
          notes: null,
          is_veg: true,
        },
      ],
    })
  })

  afterEach(() => {
    cleanup()
    delete window.Razorpay
  })

  it('paymentService uses cafe-scoped status and platform subscription invoice endpoints', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      data: { gateway: { configured: false, key_id_masked: null } },
    })
    const status = await paymentService.getGatewayStatus(77)
    expect(status.configured).toBe(false)
    expect(getSpy).toHaveBeenCalledWith('/customer/cafes/77/payments/razorpay/status')

    const postSpy = vi.spyOn(apiClient, 'post').mockImplementation(async (url) => {
      if (url === '/owner/billing/invoices/99/razorpay/order') {
        return {
          data: {
            payment: {
              invoice_id: 99,
              razorpay_order_id: 'order_plat_99',
              razorpay_key_id: 'rzp_test_platform_server',
              amount: 118000,
              currency: 'INR',
              mock_mode: false,
            },
          },
        }
      }
      if (url === '/owner/billing/invoices/99/razorpay/verify') {
        return {
          data: {
            invoice: { invoice_id: 99, status: 'paid' },
            subscription: { subscription_id: 12, status: 'active' },
          },
        }
      }
      throw new Error(`Unexpected POST ${url}`)
    })

    window.Razorpay = function MockRzp(opts) {
      expect(opts.key).toBe('rzp_test_platform_server')
      expect(opts.order_id).toBe('order_plat_99')
      this.on = vi.fn()
      this.open = () => {
        opts.handler({
          razorpay_order_id: 'order_plat_99',
          razorpay_payment_id: 'pay_plat_99',
          razorpay_signature: 'sig_plat_99',
        })
      }
    }

    const res = await paymentService.initiateSubscriptionInvoicePayment({
      invoice: { invoice_id: 99, invoice_number: 'INV-0099' },
      cafe: { name: 'Cafe Espresso' },
      owner: { name: 'Asha', email: 'asha@cafe.test' },
    })
    expect(res.status).toBe('paid')
    expect(res.subscription.status).toBe('active')
    expect(postSpy).toHaveBeenCalledWith(
      '/owner/billing/invoices/99/razorpay/verify',
      expect.objectContaining({ razorpay_payment_id: 'pay_plat_99' }),
    )
  })

  it('PaymentGatewaySettingsCard shows webhook URL and supports save, test, and disable', async () => {
    const gatewayApi = {
      getPaymentGateway: vi.fn().mockResolvedValue({
        gateway: {
          gateway_id: null,
          cafe_id: 42,
          key_id_masked: null,
          is_enabled: false,
          is_verified: false,
          configured: false,
          environment: 'unconfigured',
          webhook_configured: false,
          webhook_url: 'https://bitebyte.in/api/customer/payments/razorpay/webhook/42',
        },
      }),
      savePaymentGateway: vi.fn().mockResolvedValue({
        gateway: {
          gateway_id: 1,
          cafe_id: 42,
          key_id_masked: 'rzp_test_****1234',
          is_enabled: true,
          is_verified: false,
          configured: false,
          environment: 'test',
          webhook_configured: true,
          webhook_url: 'https://bitebyte.in/api/customer/payments/razorpay/webhook/42',
        },
      }),
      testPaymentGateway: vi.fn().mockResolvedValue({
        gateway: {
          gateway_id: 1,
          cafe_id: 42,
          key_id_masked: 'rzp_test_****1234',
          is_enabled: true,
          is_verified: true,
          configured: true,
          environment: 'test',
          verified_at: '2027-01-01T10:00:00Z',
          webhook_configured: true,
          webhook_url: 'https://bitebyte.in/api/customer/payments/razorpay/webhook/42',
        },
      }),
      disablePaymentGateway: vi.fn().mockResolvedValue({
        gateway: {
          gateway_id: 1,
          cafe_id: 42,
          key_id_masked: 'rzp_test_****1234',
          is_enabled: false,
          is_verified: true,
          configured: false,
          environment: 'test',
          webhook_configured: true,
          webhook_url: 'https://bitebyte.in/api/customer/payments/razorpay/webhook/42',
        },
      }),
    }

    render(<PaymentGatewaySettingsCard gatewayApi={gatewayApi} cafeId={42} />)

    await waitFor(() => {
      expect(screen.getByLabelText('Razorpay Webhook URL')).toHaveValue(
        'https://bitebyte.in/api/customer/payments/razorpay/webhook/42',
      )
    })

    fireEvent.change(screen.getByPlaceholderText('rzp_live_... or rzp_test_...'), {
      target: { value: 'rzp_test_owner1234' },
    })
    fireEvent.change(screen.getByPlaceholderText('Enter Razorpay Key Secret'), {
      target: { value: 'secret_owner_1234' },
    })
    fireEvent.change(screen.getByPlaceholderText('Paste webhook signing secret'), {
      target: { value: 'whsec_owner_1234' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Save Keys/i }))

    await waitFor(() => {
      expect(gatewayApi.savePaymentGateway).toHaveBeenCalledWith({
        key_id: 'rzp_test_owner1234',
        key_secret: 'secret_owner_1234',
        webhook_secret: 'whsec_owner_1234',
        is_enabled: true,
      })
    })

    fireEvent.click(screen.getByRole('button', { name: /Test & Verify Connection/i }))
    await waitFor(() => {
      expect(gatewayApi.testPaymentGateway).toHaveBeenCalled()
    })
    expect(await screen.findByText(/Verified & Active/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Disable Online Payments/i }))
    await waitFor(() => {
      expect(gatewayApi.disablePaymentGateway).toHaveBeenCalled()
    })
  })

  it('OwnerBillingPage renders plan, expiry, pending invoices, Pay Now, and Renew Current Plan', async () => {
    vi.spyOn(ownerApi, 'getBilling').mockResolvedValue({
      subscription: {
        subscription_id: 11,
        plan_id: 1,
        plan_name: 'Starter',
        status: 'active',
        billing_cycle: 'monthly',
        commission_percent: 2.5,
        current_period_end: '2027-01-31T00:00:00Z',
      },
      days_remaining: 12,
      grace_period_days: 5,
      is_read_only: false,
      plans: [
        {
          plan_id: 1,
          name: 'Starter',
          price_monthly: 999,
          price_yearly: 9990,
          commission_percent: 2.5,
        },
        {
          plan_id: 2,
          name: 'Growth',
          price_monthly: 2499,
          price_yearly: 24990,
          commission_percent: 1.5,
        },
      ],
      invoices: [
        {
          invoice_id: 501,
          invoice_number: 'INV-2027-0501',
          invoice_type: 'renewal',
          plan_name: 'Starter',
          status: 'pending',
          subtotal: 1099,
          gst_amount: 197.82,
          total_amount: 1296.82,
          currency: 'INR',
          plan_amount: 999,
          commission_amount: 100,
          commission_order_gmv: 4000,
          commission_orders_count: 10,
          commission_adjustment_amount: 0,
          proration_credit: 0,
          created_at: '2027-01-19T08:00:00Z',
        },
      ],
      platform_gateway: { configured: true, environment: 'test' },
    })

    const renewSpy = vi.spyOn(ownerApi, 'renewOrChangePlan').mockResolvedValue({
      invoice: { invoice_id: 502, status: 'pending', total_amount: 1178.82 },
    })
    const payInvSpy = vi
      .spyOn(paymentService, 'initiateSubscriptionInvoicePayment')
      .mockResolvedValue({ status: 'paid' })

    render(
      <MemoryRouter>
        <OwnerBillingPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText('INV-2027-0501')).toBeInTheDocument()
    expect(screen.getByText(/12 day\(s\)/i)).toBeInTheDocument()

    const payButtons = screen.getAllByRole('button', { name: /Pay Now/i })
    fireEvent.click(payButtons[0])
    await waitFor(() => {
      expect(payInvSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          invoice: expect.objectContaining({ invoice_id: 501 }),
        }),
      )
    })

    fireEvent.click(screen.getByRole('button', { name: /Renew Current Plan/i }))
    await waitFor(() => {
      expect(renewSpy).toHaveBeenCalledWith(
        expect.objectContaining({ effective: 'renewal' }),
      )
    })
  })

  it('CustomerCheckoutPage hides online payment and forces counter when cafe gateway is unconfigured', async () => {
    vi.spyOn(paymentService, 'getGatewayStatus').mockResolvedValue({
      provider: 'razorpay',
      configured: false,
    })
    vi.spyOn(customerApi, 'quoteOrder').mockResolvedValue({
      quote: {
        subtotal: 120,
        discount_amount: 0,
        online_discount_amount: 0,
        online_savings: 0,
        counter_total: 126,
        tax: 6,
        total: 126,
        applied_discount_code: null,
        items: [
          {
            item_id: 10,
            item_name: 'Cold Coffee',
            quantity: 1,
            unit_price: 120,
            line_total: 120,
          },
        ],
      },
    })
    const placeSpy = vi.spyOn(customerApi, 'createOrder').mockResolvedValue({
      order: { order_id: 88, total: 126, payment_mode: 'counter' },
    })

    const unconfiguredCafe = {
      cafe_id: 7,
      name: 'Cash Only Coffee',
      outlet_type: 'cafe',
      currency: 'INR',
      online_payment_available: false,
      online_incentive_active: false,
    }

    render(
      <MemoryRouter initialEntries={['/c/7/checkout']}>
        <Routes>
          <Route element={<Outlet context={{ cafe: unconfiguredCafe }} />}>
            <Route path="/c/:cafeId/checkout" element={<CustomerCheckoutPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('Pay at counter')).toBeInTheDocument()
    expect(screen.queryByText(/Pay online \(UPI\/Card\)/i)).not.toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('e.g. Aarav'), {
      target: { value: 'Rohan' },
    })
    const phoneInput = screen.queryByPlaceholderText('10-digit mobile number')
    if (phoneInput) {
      fireEvent.change(phoneInput, { target: { value: '9876543210' } })
    }
    fireEvent.click(screen.getByRole('button', { name: /Place Order/i }))

    await waitFor(() => {
      expect(placeSpy).toHaveBeenCalledWith(
        '7',
        expect.objectContaining({
          payment_mode: 'counter',
          payment_method: 'counter',
        }),
      )
    })
  })

  it('FoodCourtCheckoutPage supports per-stall payment status and switching unpaid stall to counter', async () => {
    vi.spyOn(foodCourtApi, 'quoteOrder').mockResolvedValue({
      quote: {
        subtotal: 300,
        discount_amount: 0,
        online_discount_amount: 10,
        online_savings: 10.5,
        tax: 14.5,
        total: 304.5,
        stalls: [
          {
            cafe_id: 1,
            cafe_name: 'Chai Express',
            online_payment_available: true,
            payment_mode: 'online',
            subtotal: 100,
            tax: 4.5,
            total: 94.5,
          },
          {
            cafe_id: 2,
            cafe_name: 'Wok Bowl',
            online_payment_available: false,
            payment_mode: 'counter',
            subtotal: 200,
            tax: 10,
            total: 210,
          },
        ],
      },
    })

    const placeFcSpy = vi.spyOn(foodCourtApi, 'createOrder').mockResolvedValue({
      food_court_order: {
        fc_order_id: 301,
        payment_status: 'pending',
        sub_orders: [
          {
            order_id: 701,
            cafe_id: 1,
            cafe_name: 'Chai Express',
            token_label: 'C-001',
            payment_mode: 'online',
            payment_status: 'pending',
            online_payment_available: true,
            status: 'pending',
            total: 94.5,
          },
          {
            order_id: 702,
            cafe_id: 2,
            cafe_name: 'Wok Bowl',
            token_label: 'W-001',
            payment_mode: 'counter',
            payment_status: 'pending',
            online_payment_available: false,
            status: 'pending',
            total: 210,
          },
        ],
      },
    })

    const switchFcSpy = vi
      .spyOn(foodCourtApi, 'switchStallOrderToCounter')
      .mockResolvedValue({
        food_court_order: {
          fc_order_id: 301,
          payment_status: 'pending',
          sub_orders: [
            {
              order_id: 701,
              cafe_id: 1,
              cafe_name: 'Chai Express',
              token_label: 'C-001',
              payment_mode: 'counter',
              payment_status: 'pending',
              online_payment_available: true,
              status: 'pending',
              total: 105,
            },
            {
              order_id: 702,
              cafe_id: 2,
              cafe_name: 'Wok Bowl',
              token_label: 'W-001',
              payment_mode: 'counter',
              payment_status: 'pending',
              online_payment_available: false,
              status: 'pending',
              total: 210,
            },
          ],
        },
      })

    const foodCourt = {
      food_court_id: 9,
      name: 'Central Court',
      stalls: [
        { cafe_id: 1, name: 'Chai Express', online_payment_available: true },
        { cafe_id: 2, name: 'Wok Bowl', online_payment_available: false },
      ],
    }

    render(
      <MemoryRouter initialEntries={['/fc/9/checkout']}>
        <Routes>
          <Route element={<Outlet context={{ foodCourt }} />}>
            <Route path="/fc/:foodCourtId/checkout" element={<FoodCourtCheckoutPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Pay online \(per stall\)/i)).toBeInTheDocument()
    expect(
      screen.getByText(/1 stall\(s\) in your cart only accept Pay at Counter/i),
    ).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('e.g. Aarav'), {
      target: { value: 'Meera' },
    })
    fireEvent.change(screen.getByPlaceholderText('10-digit mobile number'), {
      target: { value: '9876543210' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Continue to Per-Stall Payment/i }))

    await waitFor(() => {
      expect(placeFcSpy).toHaveBeenCalledWith(
        '9',
        expect.objectContaining({
          stalls: expect.arrayContaining([
            expect.objectContaining({ cafe_id: 1, payment_mode: 'online' }),
            expect.objectContaining({ cafe_id: 2, payment_mode: 'counter' }),
          ]),
        }),
      )
    })

    expect(await screen.findByText(/1 Stall Payment\(s\) Pending/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Switch to Pay at Counter/i }))

    await waitFor(() => {
      expect(switchFcSpy).toHaveBeenCalledWith('9', 301, 701)
    })
  })
})
