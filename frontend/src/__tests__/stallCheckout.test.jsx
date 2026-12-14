import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { customerApi } from '../api'
import { CustomerCheckoutPage } from '../pages/customer/CustomerCheckoutPage'
import { paymentService } from '../services/paymentService'
import { useCartStore } from '../store/cartStore'

describe('Stall Checkout & Online Payment Nudges (Part 4)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    useCartStore.setState({
      cafeId: 7,
      tableNo: '',
      discountCode: '',
      items: [
        {
          lineKey: '101::none::',
          item_id: 101,
          name: 'Masala Chai',
          variant_id: null,
          variant_label: null,
          addon_ids: [],
          addon_names: [],
          unit_price: 200,
          quantity: 1,
          notes: '',
        },
      ],
    })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('preselects online payment with benefit chips, shows server incentive savings, and hides table input for stalls', async () => {
    vi.spyOn(paymentService, 'getGatewayStatus').mockResolvedValue({
      configured: true,
      mock_mode: true,
      environment: 'test',
    })
    const quoteSpy = vi.spyOn(customerApi, 'quoteOrder').mockImplementation(async (_id, payload) => {
      const isOnline = payload.payment_mode === 'online'
      return {
        quote: {
          items: [
            {
              item_id: 101,
              item_name: 'Masala Chai',
              quantity: 1,
              line_total: 200,
              addons: [],
            },
          ],
          subtotal: 200,
          discount_amount: 0,
          online_discount_amount: isOnline ? 20 : 0,
          tax: isOnline ? 9 : 10,
          tax_percent: 5,
          total: isOnline ? 189 : 210,
          online_total: 189,
          counter_total: 210,
          online_savings: 21,
          payment_mode: payload.payment_mode,
        },
      }
    })

    render(
      <MemoryRouter initialEntries={['/s/7/checkout']}>
        <Routes>
          <Route
            path="/s/:stallId"
            element={
              <Outlet
                context={{
                  cafe: {
                    cafe_id: 7,
                    name: 'Chai & Samosa Express',
                    outlet_type: 'stall',
                    currency: 'INR',
                  },
                }}
              />
            }
          >
            <Route path="checkout" element={<CustomerCheckoutPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    await waitFor(() => expect(quoteSpy).toHaveBeenCalled())

    // Table number omitted for food court stalls
    expect(screen.queryByLabelText(/Table Number/i)).not.toBeInTheDocument()

    // Online option preselected with benefits and server saving CTA
    expect(screen.getByText('Pay online (UPI/Card)')).toBeInTheDocument()
    expect(screen.getByText('Skip the counter queue')).toBeInTheDocument()
    expect(screen.getByText('Faster pickup')).toBeInTheDocument()
    expect(screen.getByText('Instant token')).toBeInTheDocument()
    expect(
      await screen.findByRole('button', { name: /Pay .*189\.00 online and save .*21\.00/i }),
    ).toBeInTheDocument()

    // Secondary Pay at counter option stays available
    expect(screen.getByText('Pay at counter')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Pay at counter'))

    expect(
      await screen.findByRole('button', { name: /Place Order \(Pay at Counter/i }),
    ).toBeInTheDocument()
  })
})
