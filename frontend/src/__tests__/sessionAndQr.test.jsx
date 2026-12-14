import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authApi } from '../api'
import { ImpersonationBanner } from '../components/ImpersonationBanner'
import { ScanQrPage } from '../pages/customer/ScanQrPage'
import { ProtectedRoute } from '../routes/ProtectedRoute'
import {
  IMPERSONATION_STORAGE_KEY,
  readImpersonationSession,
  readPortalSession,
  useAuthStore,
} from '../store/authStore'
import { parseAppQrUrl } from '../utils/qrSession'
import { getHomeRouteForRole, isUserAllowedForPortal } from '../utils/roleRouting'

describe('Portal Session Isolation (Fix 2)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    useAuthStore.setState({
      activePortal: null,
      token: null,
      user: null,
      cafe: null,
      foodCourt: null,
      isImpersonating: false,
      impersonatedBy: null,
      isHydrating: false,
    })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('keeps superadmin and owner sessions completely isolated across reloads', () => {
    const store = useAuthStore.getState()

    // 1. Log in as Super Admin (persists to sessionStorage['cafe_auth_superadmin'])
    store.loginToPortal('superadmin', {
      token: 'sa-jwt-123',
      user: { user_id: 1, name: 'Platform Root', email: 'super@cafe.test', role: 'admin' },
    })

    // 2. Log in as Cafe Owner in the same browser (persists to localStorage['cafe_auth_owner'])
    store.loginToPortal('owner', {
      token: 'owner-jwt-456',
      user: { user_id: 2, name: 'Owner', email: 'owner@cafe.test', role: 'owner', cafe_id: 10 },
      cafe: { cafe_id: 10, name: 'Bean Counter', outlet_type: 'cafe' },
    })

    expect(window.sessionStorage.getItem('cafe_auth_superadmin')).toContain('sa-jwt-123')
    expect(window.localStorage.getItem('cafe_auth_owner')).toContain('owner-jwt-456')

    // 3. Simulate reload on Super Admin portal -> stays in Super Admin
    const saReload = useAuthStore.getState().syncPortal('/superadmin/cafes')
    expect(saReload.portal).toBe('superadmin')
    expect(saReload.token).toBe('sa-jwt-123')
    expect(saReload.user.role).toBe('admin')

    // 4. Simulate reload on Owner portal -> stays in Owner
    const ownerReload = useAuthStore.getState().syncPortal('/owner/orders')
    expect(ownerReload.portal).toBe('owner')
    expect(ownerReload.token).toBe('owner-jwt-456')
    expect(ownerReload.user.role).toBe('owner')

    // 5. Super Admin storage was never overwritten or touched
    expect(readPortalSession('superadmin').token).toBe('sa-jwt-123')
  })

  it('ignores cross-tab storage events targeting other portals and scopes logout', () => {
    const store = useAuthStore.getState()

    store.loginToPortal('superadmin', {
      token: 'sa-jwt',
      user: { user_id: 1, role: 'admin', name: 'Root' },
    })
    store.loginToPortal('owner', {
      token: 'owner-jwt',
      user: { user_id: 2, role: 'owner', cafe_id: 5 },
      cafe: { cafe_id: 5, outlet_type: 'cafe' },
    })

    // Active tab is superadmin
    store.syncPortal('/superadmin')
    expect(useAuthStore.getState().token).toBe('sa-jwt')

    // Another tab updates/removes cafe_auth_owner
    window.localStorage.removeItem('cafe_auth_owner')
    useAuthStore.getState().handleStorageEvent({ key: 'cafe_auth_owner', newValue: null })

    // Super Admin session MUST remain active
    expect(useAuthStore.getState().activePortal).toBe('superadmin')
    expect(useAuthStore.getState().token).toBe('sa-jwt')

    // Logging out of owner leaves stall/superadmin keys untouched
    store.logout('owner')
    expect(readPortalSession('owner').token).toBeNull()
    expect(readPortalSession('superadmin').token).toBe('sa-jwt')
  })

  it('clears only the mismatched portal and redirects to that portal login on stale wrong role', async () => {
    window.sessionStorage.setItem(
      'cafe_auth_superadmin',
      JSON.stringify({ token: 'sa-jwt', user: { user_id: 1, role: 'admin' } }),
    )
    // Inject a stale admin token inside the owner slot
    window.localStorage.setItem(
      'cafe_auth_owner',
      JSON.stringify({ token: 'wrong-admin-jwt', user: { user_id: 1, role: 'admin' } }),
    )

    useAuthStore.getState().syncPortal('/owner')
    useAuthStore.getState().setHydrating(false)

    render(
      <MemoryRouter initialEntries={['/owner']}>
        <Routes>
          <Route element={<ProtectedRoute allowedRoles={['owner']} />}>
            <Route path="/owner" element={<div>Owner Dashboard</div>} />
          </Route>
          <Route path="/owner/login" element={<div>Owner Login Page</div>} />
          <Route path="/superadmin" element={<div>SuperAdmin Home</div>} />
        </Routes>
      </MemoryRouter>,
    )

    // Must redirect to /owner/login (NEVER to /superadmin) and clear only owner slot
    expect(screen.getByText('Owner Login Page')).toBeInTheDocument()
    await waitFor(() => {
      expect(readPortalSession('owner').token).toBeNull()
    })
    expect(readPortalSession('superadmin').token).toBe('sa-jwt')
  })

  it('isolates impersonation in sessionStorage and restores Super Admin cleanly on Exit', () => {
    const store = useAuthStore.getState()
    store.loginToPortal('superadmin', {
      token: 'sa-jwt-999',
      user: { user_id: 1, role: 'admin', name: 'Root Admin' },
    })

    const targetPortal = store.startImpersonation({
      token: 'imp-jwt-111',
      user: { user_id: 2, role: 'owner', cafe_id: 7, email: 'owner@stall.test' },
      cafe: { cafe_id: 7, name: 'Chai Point Stall', outlet_type: 'stall' },
      impersonatedBy: 1,
    })

    expect(targetPortal).toBe('stall')
    expect(window.sessionStorage.getItem(IMPERSONATION_STORAGE_KEY)).toContain('imp-jwt-111')
    expect(readPortalSession('superadmin').token).toBe('sa-jwt-999')
    expect(readPortalSession('owner').token).toBeNull()

    render(
      <MemoryRouter initialEntries={['/stall/console']}>
        <Routes>
          <Route path="/stall/console" element={<ImpersonationBanner />} />
          <Route path="/superadmin/cafes" element={<div>SuperAdmin Cafes List</div>} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText(/Viewing as Chai Point Stall/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Exit/i }))

    expect(readImpersonationSession()).toBeNull()
    expect(screen.getByText('SuperAdmin Cafes List')).toBeInTheDocument()
    expect(useAuthStore.getState().activePortal).toBe('superadmin')
    expect(useAuthStore.getState().token).toBe('sa-jwt-999')
  })

  it('routes stall users to /stall/console on post-login helper and validates portal roles', () => {
    expect(getHomeRouteForRole('owner', { outlet_type: 'cafe' })).toBe('/owner')
    expect(getHomeRouteForRole('owner', { outlet_type: 'stall' })).toBe('/stall/console')
    expect(getHomeRouteForRole('staff', { outlet_type: 'stall' })).toBe('/stall/console')
    expect(isUserAllowedForPortal('stall', { role: 'staff' }, { outlet_type: 'cafe' })).toBe(false)
    expect(isUserAllowedForPortal('stall', { role: 'staff' }, { outlet_type: 'stall' })).toBe(true)
    expect(typeof authApi.loginForPortal).toBe('function')
  })
})

describe('QR Scanner URL validation & camera fallback handling (Fix 1)', () => {
  afterEach(() => {
    cleanup()
    Object.defineProperty(window, 'isSecureContext', {
      value: true,
      configurable: true,
    })
  })

  it('validates /c/:id/menu, /s/:id, and /fc/:id links and rejects external domains', () => {
    const cafeQr = parseAppQrUrl(`${window.location.origin}/c/5/menu?table=3`)
    expect(cafeQr).toEqual({
      valid: true,
      type: 'cafe',
      id: '5',
      table: '3',
      route: '/c/5/menu?table=3',
    })

    const stallQr = parseAppQrUrl('s/14')
    expect(stallQr).toEqual({
      valid: true,
      type: 'stall',
      id: '14',
      table: '',
      route: '/s/14',
    })

    const fcQr = parseAppQrUrl('/fc/2?table=T1')
    expect(fcQr).toEqual({
      valid: true,
      type: 'foodcourt',
      id: '2',
      table: 'T1',
      route: '/fc/2?table=T1',
    })

    const externalQr = parseAppQrUrl('https://malicious.example.com/s/1')
    expect(externalQr.valid).toBe(false)
    expect(externalQr.error).toMatch(/external domain/i)
  })

  it('detects insecure HTTP contexts and offers image upload + manual entry fallbacks', async () => {
    Object.defineProperty(window, 'isSecureContext', {
      value: false,
      configurable: true,
    })

    render(
      <MemoryRouter>
        <ScanQrPage />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: /Start Camera Scanner/i }))

    expect(await screen.findByText(/HTTPS required for camera/i)).toBeInTheDocument()
    expect(screen.getByText(/How to enable camera/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Upload QR Image/i })).toBeInTheDocument()
    expect(screen.getByLabelText(/Or enter QR link \/ code manually/i)).toBeInTheDocument()
  })
})
