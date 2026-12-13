import { create } from 'zustand'

const AUTH_STORAGE_KEY = 'cafe_auth_session'

function loadStoredSession() {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY)
    if (!raw) return { token: null, user: null, cafe: null, foodCourt: null }
    const parsed = JSON.parse(raw)
    return {
      token: parsed?.token || null,
      user: parsed?.user || null,
      cafe: parsed?.cafe || null,
      foodCourt: parsed?.foodCourt || null,
    }
  } catch {
    return { token: null, user: null, cafe: null, foodCourt: null }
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
        foodCourt: session.foodCourt,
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
  foodCourt: initial.foodCourt,
  isHydrating: Boolean(initial.token),

  setSession: ({ token, user, cafe, foodCourt, food_court }) => {
    const resolvedFoodCourt = foodCourt !== undefined ? foodCourt : food_court
    const next = {
      token: token !== undefined ? token : get().token,
      user: user !== undefined ? user : get().user,
      cafe: cafe !== undefined ? cafe : get().cafe,
      foodCourt: resolvedFoodCourt !== undefined ? resolvedFoodCourt : get().foodCourt,
    }
    saveStoredSession(next)
    set({ ...next, isHydrating: false })
  },

  updateToken: (token) => {
    const next = {
      token,
      user: get().user,
      cafe: get().cafe,
      foodCourt: get().foodCourt,
    }
    saveStoredSession(next)
    set({ token })
  },

  updateCafe: (cafe) => {
    const next = {
      token: get().token,
      user: get().user,
      cafe,
      foodCourt: get().foodCourt,
    }
    saveStoredSession(next)
    set({ cafe })
  },

  updateFoodCourt: (foodCourt) => {
    const next = {
      token: get().token,
      user: get().user,
      cafe: get().cafe,
      foodCourt,
    }
    saveStoredSession(next)
    set({ foodCourt })
  },

  setHydrating: (isHydrating) => set({ isHydrating }),

  logout: () => {
    saveStoredSession(null)
    set({ token: null, user: null, cafe: null, foodCourt: null, isHydrating: false })
  },
}))
