import { create } from 'zustand'
import {
  ALL_PORTAL_IDS,
  PORTAL_CONFIG,
  getPortalForPath,
  getPortalForRole,
  getStorageKeyForPortal,
  isSessionStoragePortal,
  isStallCafe,
  isUserAllowedForPortal,
} from '../utils/roleRouting'

export const IMPERSONATION_STORAGE_KEY = 'cafe_auth_impersonation'
const ACTIVE_TAB_PORTAL_KEY = 'cafe_active_tab_portal'

const EMPTY_SESSION = {
  token: null,
  user: null,
  cafe: null,
  foodCourt: null,
  isImpersonating: false,
  impersonatedBy: null,
}

function getStorageBackend(portal) {
  if (typeof window === 'undefined') return null
  try {
    return isSessionStoragePortal(portal) ? window.sessionStorage : window.localStorage
  } catch {
    return null
  }
}

function readJsonStorage(storage, key) {
  if (!storage) return null
  try {
    const raw = storage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function writeJsonStorage(storage, key, value) {
  if (!storage) return
  try {
    if (!value) {
      storage.removeItem(key)
    } else {
      storage.setItem(key, JSON.stringify(value))
    }
  } catch {
    // Ignore storage quota/access errors
  }
}

function getActiveTabPortal() {
  if (typeof window === 'undefined') return null
  try {
    const value = window.sessionStorage.getItem(ACTIVE_TAB_PORTAL_KEY)
    return value && PORTAL_CONFIG[value] ? value : null
  } catch {
    return null
  }
}

function setActiveTabPortal(portal) {
  if (typeof window === 'undefined') return
  try {
    if (portal && PORTAL_CONFIG[portal]) {
      window.sessionStorage.setItem(ACTIVE_TAB_PORTAL_KEY, portal)
    }
  } catch {
    // Ignore storage errors
  }
}

export function readImpersonationSession() {
  if (typeof window === 'undefined') return null
  const parsed = readJsonStorage(window.sessionStorage, IMPERSONATION_STORAGE_KEY)
  if (!parsed?.token) return null
  return {
    token: parsed.token,
    user: parsed.user || null,
    cafe: parsed.cafe || null,
    foodCourt: parsed.foodCourt || null,
    targetPortal: parsed.targetPortal || (isStallCafe(parsed.cafe) ? 'stall' : 'owner'),
    impersonatedBy: parsed.impersonatedBy || null,
  }
}

function writeImpersonationSession(payload) {
  if (typeof window === 'undefined') return
  if (!payload?.token) {
    writeJsonStorage(window.sessionStorage, IMPERSONATION_STORAGE_KEY, null)
    return
  }
  writeJsonStorage(window.sessionStorage, IMPERSONATION_STORAGE_KEY, {
    token: payload.token,
    user: payload.user || null,
    cafe: payload.cafe || null,
    foodCourt: payload.foodCourt || null,
    targetPortal: payload.targetPortal || (isStallCafe(payload.cafe) ? 'stall' : 'owner'),
    impersonatedBy: payload.impersonatedBy ?? null,
  })
}

export function readPortalSession(portal) {
  if (!portal || !PORTAL_CONFIG[portal]) return { ...EMPTY_SESSION }
  const storage = getStorageBackend(portal)
  const key = getStorageKeyForPortal(portal)
  const parsed = readJsonStorage(storage, key)
  if (!parsed?.token) return { ...EMPTY_SESSION }
  return {
    token: parsed.token || null,
    user: parsed.user || null,
    cafe: parsed.cafe || null,
    foodCourt: parsed.foodCourt || null,
    isImpersonating: false,
    impersonatedBy: null,
  }
}

function writePortalSession(portal, session) {
  if (!portal || !PORTAL_CONFIG[portal]) return
  const storage = getStorageBackend(portal)
  const key = getStorageKeyForPortal(portal)
  if (!session?.token) {
    writeJsonStorage(storage, key, null)
    return
  }
  writeJsonStorage(storage, key, {
    token: session.token,
    user: session.user || null,
    cafe: session.cafe || null,
    foodCourt: session.foodCourt || null,
  })
}

/**
 * Resolve which portal key owns the given URL pathname in this browser tab.
 */
export function resolvePortalForPath(pathname = '/') {
  const pathPortal = getPortalForPath(pathname)

  // Impersonation sessions take precedence ONLY in the impersonating tab when visiting
  // the impersonated tenant routes (/owner, /stall, /kitchen, /change-password).
  const imp = readImpersonationSession()
  if (imp && pathname !== '/kitchen/login' && !pathname.startsWith('/superadmin')) {
    if (
      pathPortal === imp.targetPortal ||
      pathPortal === 'kitchen' ||
      pathname === '/change-password'
    ) {
      return imp.targetPortal
    }
  }

  // Owners/managers navigating to /kitchen from their portal sidebar keep their portal session.
  if (pathPortal === 'kitchen' && pathname !== '/kitchen/login') {
    const kitchenSession = readPortalSession('kitchen')
    if (kitchenSession.token) return 'kitchen'
    const tabPortal = getActiveTabPortal()
    if ((tabPortal === 'owner' || tabPortal === 'manager') && readPortalSession(tabPortal).token) {
      return tabPortal
    }
    if (readPortalSession('owner').token) return 'owner'
    if (readPortalSession('manager').token) return 'manager'
    return 'kitchen'
  }

  if (pathPortal) return pathPortal

  if (pathname === '/change-password') {
    const tabPortal = getActiveTabPortal()
    if (tabPortal && readPortalSession(tabPortal).token) return tabPortal
    const firstWithToken = ALL_PORTAL_IDS.find((id) => Boolean(readPortalSession(id).token))
    if (firstWithToken) return firstWithToken
  }

  return getActiveTabPortal()
}

function loadSessionForPortal(portal) {
  if (!portal) return { ...EMPTY_SESSION }
  const imp = readImpersonationSession()
  if (imp && (portal === imp.targetPortal || portal === 'owner' || portal === 'stall')) {
    if (portal === imp.targetPortal) {
      return {
        token: imp.token,
        user: imp.user,
        cafe: imp.cafe,
        foodCourt: imp.foodCourt || null,
        isImpersonating: true,
        impersonatedBy: imp.impersonatedBy ?? true,
      }
    }
  }
  return readPortalSession(portal)
}

function clearLegacySingleSessionKey() {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem('cafe_auth_session')
  } catch {
    // Ignore
  }
}

clearLegacySingleSessionKey()

const initialPathname = typeof window !== 'undefined' ? window.location.pathname : '/'
const initialPortal = resolvePortalForPath(initialPathname)
const initialSession = loadSessionForPortal(initialPortal)

export const useAuthStore = create((set, get) => ({
  activePortal: initialPortal,
  token: initialSession.token,
  user: initialSession.user,
  cafe: initialSession.cafe,
  foodCourt: initialSession.foodCourt,
  isImpersonating: initialSession.isImpersonating,
  impersonatedBy: initialSession.impersonatedBy,
  isHydrating: Boolean(initialPortal && initialSession.token),

  /**
   * Rehydrate store state strictly from the portal matching the current pathname.
   * Never cross-contaminates storage slots across portals.
   */
  syncPortal: (pathname) => {
    const portal = resolvePortalForPath(pathname)
    if (portal) {
      setActiveTabPortal(portal)
    }
    const loaded = loadSessionForPortal(portal)
    set({
      activePortal: portal,
      ...loaded,
      isHydrating: Boolean(portal && loaded.token),
    })
    return { portal, ...loaded }
  },

  /**
   * Persist login credentials strictly into targetPortal's namespaced slot.
   */
  loginToPortal: (targetPortal, { token, user, cafe, foodCourt, food_court }) => {
    const resolvedPortal =
      targetPortal || getPortalForRole(user?.role, cafe)
    const resolvedFoodCourt = foodCourt !== undefined ? foodCourt : food_court ?? null
    const next = {
      token,
      user: user || null,
      cafe: cafe || null,
      foodCourt: resolvedFoodCourt,
    }
    writePortalSession(resolvedPortal, next)
    setActiveTabPortal(resolvedPortal)
    set({
      activePortal: resolvedPortal,
      ...next,
      isImpersonating: false,
      impersonatedBy: null,
      isHydrating: false,
    })
  },

  /**
   * Start an isolated short-lived impersonation session in sessionStorage without
   * overwriting cafe_auth_superadmin or localStorage cafe_auth_owner.
   */
  startImpersonation: ({ token, user, cafe, impersonatedBy }) => {
    const targetPortal = isStallCafe(cafe) ? 'stall' : 'owner'
    const payload = {
      token,
      user: user || null,
      cafe: cafe || null,
      foodCourt: null,
      targetPortal,
      impersonatedBy: impersonatedBy ?? true,
    }
    writeImpersonationSession(payload)
    setActiveTabPortal(targetPortal)
    set({
      activePortal: targetPortal,
      token: payload.token,
      user: payload.user,
      cafe: payload.cafe,
      foodCourt: null,
      isImpersonating: true,
      impersonatedBy: payload.impersonatedBy,
      isHydrating: false,
    })
    return targetPortal
  },

  /**
   * Exit impersonation cleanly and restore the untouched Super Admin session in this tab.
   */
  exitImpersonation: () => {
    writeImpersonationSession(null)
    const adminSession = readPortalSession('superadmin')
    setActiveTabPortal('superadmin')
    set({
      activePortal: 'superadmin',
      ...adminSession,
      isHydrating: false,
    })
    return Boolean(adminSession.token)
  },

  /**
   * Update the currently active portal (or active impersonation) session after /auth/me.
   */
  setSession: ({ token, user, cafe, foodCourt, food_court, portal }) => {
    const state = get()
    const targetPortal = portal || state.activePortal
    const resolvedFoodCourt = foodCourt !== undefined ? foodCourt : food_court
    const next = {
      token: token !== undefined ? token : state.token,
      user: user !== undefined ? user : state.user,
      cafe: cafe !== undefined ? cafe : state.cafe,
      foodCourt: resolvedFoodCourt !== undefined ? resolvedFoodCourt : state.foodCourt,
    }

    if (!portal && state.isImpersonating) {
      const existingImp = readImpersonationSession()
      writeImpersonationSession({
        ...existingImp,
        ...next,
        targetPortal: targetPortal || existingImp?.targetPortal || 'owner',
        impersonatedBy: state.impersonatedBy ?? existingImp?.impersonatedBy,
      })
      set({
        ...next,
        isImpersonating: true,
        impersonatedBy: state.impersonatedBy,
        isHydrating: false,
      })
      return
    }

    if (targetPortal) {
      writePortalSession(targetPortal, next)
    }
    set({
      activePortal: targetPortal,
      ...next,
      isHydrating: false,
    })
  },

  updateToken: (token) => {
    const state = get()
    if (state.isImpersonating) {
      const imp = readImpersonationSession()
      if (imp) {
        writeImpersonationSession({ ...imp, token })
      }
      set({ token })
      return
    }
    const targetPortal = state.activePortal
    const next = {
      token,
      user: state.user,
      cafe: state.cafe,
      foodCourt: state.foodCourt,
    }
    if (targetPortal) {
      writePortalSession(targetPortal, next)
    }
    set({ token })
  },

  updateCafe: (cafe) => {
    const state = get()
    if (state.isImpersonating) {
      const imp = readImpersonationSession()
      if (imp) writeImpersonationSession({ ...imp, cafe })
      set({ cafe })
      return
    }
    if (state.activePortal) {
      writePortalSession(state.activePortal, {
        token: state.token,
        user: state.user,
        cafe,
        foodCourt: state.foodCourt,
      })
    }
    set({ cafe })
  },

  updateFoodCourt: (foodCourt) => {
    const state = get()
    if (state.activePortal) {
      writePortalSession(state.activePortal, {
        token: state.token,
        user: state.user,
        cafe: state.cafe,
        foodCourt,
      })
    }
    set({ foodCourt })
  },

  setHydrating: (isHydrating) => set({ isHydrating }),

  /**
   * Log out ONLY the specified portal (or active portal / impersonation), leaving all
   * other portals' sessions untouched.
   */
  logout: (portalOverride = null) => {
    const state = get()
    const targetPortal = portalOverride || state.activePortal
    if (!portalOverride && state.isImpersonating) {
      writeImpersonationSession(null)
    } else if (targetPortal) {
      writePortalSession(targetPortal, null)
    }
    if (!portalOverride || portalOverride === state.activePortal) {
      set({
        ...EMPTY_SESSION,
        isHydrating: false,
      })
    }
  },

  /**
   * Handle cross-tab storage events: ignore events for portals other than activePortal.
   */
  handleStorageEvent: (event) => {
    const state = get()
    if (!event?.key) return
    const currentPortal = state.activePortal
    if (!currentPortal || state.isImpersonating) return
    const currentKey = getStorageKeyForPortal(currentPortal)
    if (event.key !== currentKey) return
    // SessionStorage portals are per-tab anyway; only reload localStorage keys matching current portal.
    if (isSessionStoragePortal(currentPortal)) return
    const loaded = loadSessionForPortal(currentPortal)
    if (loaded.token && !isUserAllowedForPortal(currentPortal, loaded.user, loaded.cafe)) {
      return
    }
    set({
      ...loaded,
      isHydrating: false,
    })
  },
}))

export function initCrossTabStorageListener() {
  if (typeof window === 'undefined') return () => {}
  const handler = (event) => {
    useAuthStore.getState().handleStorageEvent(event)
  }
  window.addEventListener('storage', handler)
  return () => window.removeEventListener('storage', handler)
}
