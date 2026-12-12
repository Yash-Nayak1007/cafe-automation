import { create } from 'zustand'

const AUTH_STORAGE_KEY = 'cafe_auth_session'

function loadStoredSession() {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY)
    if (!raw) return { token: null, user: null, cafe: null }
    const parsed = JSON.parse(raw)
    return {
      token: parsed?.token || null,
      user: parsed?.user || null,
      cafe: parsed?.cafe || null,
    }
  } catch {
    return { token: null, user: null, cafe: null }
  }
}

function saveStoredSession(session) {
  try {
    if (!session?.token) {
      localStorage.removeItem(AUTH_STORAGE_KEY)
      return
    }
    localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({
        token: session.token,
        user: session.user,
        cafe: session.cafe,
      }),
    )
  } catch {
    // Ignore storage error
  }
}

const initial = loadStoredSession()

export const useAuthStore = create((set, get) => ({
  token: initial.token,
  user: initial.user,
  cafe: initial.cafe,
  isHydrating: Boolean(initial.token),

  setSession: ({ token, user, cafe }) => {
    const next = {
      token: token ?? get().token,
      user: user ?? get().user,
      cafe: cafe ?? get().cafe,
    }
    saveStoredSession(next)
    set({ ...next, isHydrating: false })
  },

  updateToken: (token) => {
    const next = {
      token,
      user: get().user,
      cafe: get().cafe,
    }
    saveStoredSession(next)
    set({ token })
  },

  updateCafe: (cafe) => {
    const next = {
      token: get().token,
      user: get().user,
      cafe,
    }
    saveStoredSession(next)
    set({ cafe })
  },

  setHydrating: (isHydrating) => set({ isHydrating }),

  logout: () => {
    saveStoredSession(null)
    set({ token: null, user: null, cafe: null, isHydrating: false })
  },
}))
