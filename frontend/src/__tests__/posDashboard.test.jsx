import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authApi, customerApi, managerApi, ownerApi } from '../api'
import { OwnerLayout } from '../layouts/OwnerLayout'
import { OwnerDashboardPage } from '../pages/owner/OwnerDashboardPage'
import { useAuthStore } from '../store/authStore'

describe('Bite Byte POS Dashboard (Screen 1)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    useAuthStore.setState({
      activePortal: 'owner',
      token: 'owner-token',
      user: {
        user_id: 1,
        name: 'John Doe',
        email: 'john@bitebyte.in',
        role: 'owner',
        cafe_id: 1,
      },
      cafe: {
        cafe_id: 1,
        name: 'Bite Byte Roastery',
        currency: 'INR',
        tax_percent: 5,
        outlet_type: 'cafe',
      },
      foodCourt: null,
      isImpersonating: false,
      impersonatedBy: null,
      isHydrating: false,
    })

    vi.spyOn(authApi, 'getAnnouncements').mockResolvedValue({ announcements: [] })
    vi.spyOn(ownerApi, 'getSubscription').mockResolvedValue({ is_read_only: false })
    vi.spyOn(ownerApi, 'getDashboard').mockResolvedValue({
      cafe_id: 1,
      orders: {
        total: 128,
        active: 3,
        pending: 1,
        preparing: 1,
        ready: 1,
        served: 124,
        cancelled: 1,
      },
      revenue: {
        currency: 'INR',
        total_revenue: 4892.45,
        paid_revenue: 4500,
        today_revenue: 1200,
      },
    })
    vi.spyOn(ownerApi, 'getTopItems').mockResolvedValue({ top_items: [] })
    vi.spyOn(ownerApi, 'listOrders').mockResolvedValue({ orders: [], total: 0 })
    vi.spyOn(managerApi, 'getOrdersQueue').mockResolvedValue({ orders: [] })
    vi.spyOn(ownerApi, 'listCategories').mockResolvedValue({
      categories: [
        { category_id: 10, name: 'Coffee', display_order: 1, is_active: true },
        { category_id: 20, name: 'Food', display_order: 2, is_active: true },
      ],
    })
    vi.spyOn(ownerApi, 'listMenuItems').mockResolvedValue({
      menu_items: [
        {
          item_id: 101,
          category_id: 10,
          category_name: 'Coffee',
          name: 'Cappuccino',
          base_price: 150,
          is_veg: true,
          is_available: true,
          is_deleted: false,
          variants: [],
          addon_groups: [],
        },
        {
          item_id: 102,
          category_id: 20,
          category_name: 'Food',
          name: 'Bagel',
          base_price: 120,
          is_veg: true,
          is_available: true,
          is_deleted: false,
          variants: [],
          addon_groups: [],
        },
      ],
    })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('renders Bite Byte sidebar, real stat cards without hardcoded Customers, and completes a POS sale', async () => {
    const quoteSpy = vi.spyOn(customerApi, 'quoteOrder').mockResolvedValue({
      quote: {
        currency: 'INR',
        items: [{ item_id: 101, quantity: 2, line_total: 300 }],
        subtotal: 300,
        discount_amount: 0,
        tax_percent: 5,
        tax: 15,
        total: 315,
      },
    })
    const createSpy = vi.spyOn(customerApi, 'createOrder').mockResolvedValue({
      order: {
        order_id: 501,
        token_label: 'A-001',
        total: 315,
        payment_status: 'pending',
        payment_method: 'cash',
      },
    })
    const paySpy = vi.spyOn(ownerApi, 'updateOrderPayment').mockResolvedValue({
      order: {
        order_id: 501,
        token_label: 'A-001',
        total: 315,
        payment_status: 'paid',
        payment_method: 'cash',
      },
    })

    render(
      <MemoryRouter initialEntries={['/owner']}>
        <Routes>
          <Route path="/owner" element={<OwnerLayout />}>
            <Route index element={<OwnerDashboardPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    // Bite Byte branding (never PosyMart) + welcome message + sidebar help & user
    expect(await screen.findByText('Bite Byte')).toBeInTheDocument()
    expect(screen.queryByText(/PosyMart/i)).not.toBeInTheDocument()
    expect(screen.getByText('Welcome back, John!')).toBeInTheDocument()
    expect(screen.getByText('Need Help?')).toBeInTheDocument()

    // Real stat cards shown; Customers card hidden because no API exists
    expect(screen.getByText('Total Sales')).toBeInTheDocument()
    expect(screen.getByText('Orders')).toBeInTheDocument()
    expect(screen.getByText('Avg. Order Value')).toBeInTheDocument()
    expect(screen.queryByText('Customers')).not.toBeInTheDocument()

    // Product grid loads Cappuccino & Bagel
    expect(await screen.findByText('Cappuccino')).toBeInTheDocument()
    expect(screen.getByText('Bagel')).toBeInTheDocument()

    // Filter by category tab "Food" hides Cappuccino
    fireEvent.click(screen.getByRole('tab', { name: 'Food' }))
    expect(screen.queryByText('Cappuccino')).not.toBeInTheDocument()
    expect(screen.getByText('Bagel')).toBeInTheDocument()

    // Switch back to All and add Cappuccino twice
    fireEvent.click(screen.getByRole('tab', { name: 'All' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add Cappuccino' }))
    fireEvent.click(screen.getByRole('button', { name: 'Increase Cappuccino' }))

    await waitFor(() => expect(quoteSpy).toHaveBeenCalled())
    expect(await screen.findByText('Tax (5%)')).toBeInTheDocument()

    // Open Add Note and save a note
    fireEvent.click(screen.getByRole('button', { name: /Add Note/i }))
    const noteInput = screen.getByPlaceholderText(/Kitchen note/i)
    fireEvent.change(noteInput, { target: { value: 'Extra hot' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/Note: “Extra hot”/i)).toBeInTheDocument()

    // Click Pay button -> confirm Cash payment
    const payBtn = screen.getByRole('button', { name: /Pay .*315\.00/i })
    fireEvent.click(payBtn)
    fireEvent.click(await screen.findByRole('button', { name: /Confirm .*315\.00/i }))

    await waitFor(() => expect(createSpy).toHaveBeenCalled())
    await waitFor(() => expect(paySpy).toHaveBeenCalledWith(501, {
      payment_status: 'paid',
      payment_method: 'cash',
    }))
    expect(await screen.findByText('Payment Successful')).toBeInTheDocument()
  })
})
