import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { customerApi } from '../api'
import { CustomerMenuPage } from '../pages/customer/CustomerMenuPage'
import { useCartStore } from '../store/cartStore'

const TEST_CAFE = {
  cafe_id: 1,
  name: 'Bite Byte Cafe',
  address: '12 MG Road',
  currency: 'INR',
  tax_percent: 5,
  outlet_type: 'cafe',
}

const SIMPLE_ITEM = {
  item_id: 101,
  category_id: 10,
  name: 'Americano',
  description: 'Rich black espresso with hot water',
  base_price: 120,
  is_veg: true,
  is_available: true,
  is_orderable: true,
  within_schedule: true,
  variants: [],
  addon_groups: [],
}

const VARIANT_ONLY_ITEM = {
  item_id: 102,
  category_id: 10,
  name: 'Cappuccino',
  description: 'Espresso with steamed milk foam',
  base_price: 150,
  is_veg: true,
  is_available: true,
  is_orderable: true,
  within_schedule: true,
  variants: [
    { variant_id: 201, label: 'Small', price: 150, is_default: true },
    { variant_id: 202, label: 'Large', price: 210, is_default: false },
  ],
  addon_groups: [],
}

const ADDON_AND_VARIANT_ITEM = {
  item_id: 103,
  category_id: 10,
  name: 'Cold Brew',
  description: 'Slow-steeped iced coffee',
  base_price: 180,
  is_veg: true,
  is_available: true,
  is_orderable: true,
  within_schedule: true,
  variants: [
    { variant_id: 301, label: 'Regular', price: 180, is_default: true },
    { variant_id: 302, label: 'Tall', price: 230, is_default: false },
  ],
  addon_groups: [
    {
      group_id: 1,
      name: 'Milk Choice',
      min_select: 0,
      max_select: 1,
      addons: [{ addon_id: 501, name: 'Oat Milk', price: 40, is_available: true }],
    },
  ],
}

function renderCustomerMenu() {
  return render(
    <MemoryRouter initialEntries={['/c/1/menu']}>
      <Routes>
        <Route path="/c/:cafeId" element={<Outlet context={{ cafe: TEST_CAFE }} />}>
          <Route path="menu" element={<CustomerMenuPage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('Customer Menu Expanding Add Stepper & Inline Variant Selection', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    useCartStore.setState({
      cafeId: 1,
      tableNo: '4',
      discountCode: '',
      items: [],
    })

    vi.spyOn(customerApi, 'getCafeMenu').mockResolvedValue({
      cafe: TEST_CAFE,
      categories: [
        {
          category_id: 10,
          name: 'Coffee',
          items: [SIMPLE_ITEM, VARIANT_ONLY_ITEM, ADDON_AND_VARIANT_ITEM],
        },
      ],
    })

    vi.spyOn(customerApi, 'getMenuItem').mockImplementation(async (_cafeId, itemId) => {
      const id = Number(itemId)
      if (id === 103) return { item: ADDON_AND_VARIANT_ITEM }
      if (id === 102) return { item: VARIANT_ONLY_ITEM }
      return { item: SIMPLE_ITEM }
    })

    vi.spyOn(customerApi, 'quoteOrder').mockImplementation(async (_cafeId, payload) => {
      const items = (payload.items || []).map((entry) => {
        let unit = 120
        if (Number(entry.item_id) === 102) {
          unit = Number(entry.variant_id) === 202 ? 210 : 150
        } else if (Number(entry.item_id) === 103) {
          unit = (Number(entry.variant_id) === 302 ? 230 : 180) +
            ((entry.addon_ids || []).includes(501) ? 40 : 0)
        }
        return {
          ...entry,
          line_total: unit * entry.quantity,
        }
      })
      const subtotal = items.reduce((sum, i) => sum + i.line_total, 0)
      return {
        quote: {
          currency: 'INR',
          subtotal,
          discount_amount: 0,
          tax_percent: 5,
          tax: Number((subtotal * 0.05).toFixed(2)),
          total: Number((subtotal * 1.05).toFixed(2)),
          items,
        },
      }
    })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('expands "+" to pill stepper ("- 1 +"), syncs cart & totals, and reverts to "+" at 0', async () => {
    renderCustomerMenu()

    const addBtn = await screen.findByRole('button', { name: 'Add Americano' })
    expect(addBtn.className).toContain('min-h-[40px]')
    expect(addBtn.className).toContain('min-w-[40px]')
    expect(screen.queryByRole('button', { name: 'Decrease Americano' })).not.toBeInTheDocument()

    // Click "+" on simple item -> expands to pill stepper immediately
    fireEvent.click(addBtn)

    expect(screen.getByRole('button', { name: 'Decrease Americano' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Increase Americano' })).toBeInTheDocument()
    expect(screen.getByLabelText('Americano quantity')).toHaveTextContent('1')
    expect(screen.getByText('1 item in cart')).toBeInTheDocument()

    await waitFor(() => {
      expect(screen.getByText('₹126.00')).toBeInTheDocument()
    })

    // Increase & decrease cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Increase Americano' }))
    expect(screen.getByLabelText('Americano quantity')).toHaveTextContent('2')

    fireEvent.click(screen.getByRole('button', { name: 'Decrease Americano' }))
    fireEvent.click(screen.getByRole('button', { name: 'Decrease Americano' }))

    expect(screen.queryByRole('button', { name: 'Decrease Americano' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add Americano' })).toBeInTheDocument()
  })

  it('lets customer select variants directly in menu card, opens cart when "-" has multiple options, and opens popup when addons exist', async () => {
    renderCustomerMenu()

    // Variant options appear directly inside the menu card and update displayed price
    const largeChip = await screen.findByRole('button', { name: 'Large' })
    expect(screen.getByText('₹150.00')).toBeInTheDocument()
    fireEvent.click(largeChip)
    expect(screen.getByText('₹210.00')).toBeInTheDocument()

    // Clicking "+" adds the selected Large variant and expands into pill stepper
    fireEvent.click(screen.getByRole('button', { name: 'Add Cappuccino' }))
    expect(screen.getByLabelText('Cappuccino quantity')).toHaveTextContent('1')

    // Switch inline chip to Small and tap "+" -> adds Small too (2 distinct options in cart)
    fireEvent.click(screen.getByRole('button', { name: 'Small' }))
    fireEvent.click(screen.getByRole('button', { name: 'Increase Cappuccino' }))
    expect(screen.getByLabelText('Cappuccino quantity')).toHaveTextContent('2')

    // Tapping "-" with multiple options in cart opens CartDrawer so customer picks which to remove
    fireEvent.click(screen.getByRole('button', { name: 'Decrease Cappuccino' }))
    expect(await screen.findByText('Your Cart')).toBeInTheDocument()
    expect(screen.getByText(/Variant: Large/)).toBeInTheDocument()
    expect(screen.getByText(/Variant: Small/)).toBeInTheDocument()

    const drawerMinusButtons = screen.getAllByRole('button', { name: 'Decrease item quantity' })
    fireEvent.click(drawerMinusButtons[0])
    await waitFor(() => {
      expect(screen.getByLabelText('Cappuccino quantity')).toHaveTextContent('1')
    })
    fireEvent.click(screen.getByRole('button', { name: 'Close drawer' }))

    // Item with add-on groups pre-selects chosen inline variant & opens customization popup before adding
    fireEvent.click(screen.getByRole('button', { name: 'Tall' }))
    expect(screen.getByText('₹230.00')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add Cold Brew' }))
    expect(await screen.findByText('Choose Size / Variant')).toBeInTheDocument()
    expect(screen.getByText('Milk Choice')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Oat Milk/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Add to Cart' }))

    await waitFor(() => {
      expect(screen.getByLabelText('Cold Brew quantity')).toHaveTextContent('1')
    })
  })
})
