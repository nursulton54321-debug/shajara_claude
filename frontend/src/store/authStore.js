import axios from 'axios'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import api from '../api/axios'
import { brauzerKeshiniTozala } from '../api/personsCache'

const useAuthStore = create(persist(
  (set, get) => ({
    user: null,
    token: null,

    login: async (username, password) => {
      const res = await api.post('/auth/login/', { username, password })
      const { access, refresh, user } = res.data
      set({ user, token: access })
      localStorage.setItem('refresh', refresh)
      api.defaults.headers.Authorization = `Bearer ${access}`
      return user
    },

    loginWithTokens: ({ access, refresh, user }) => {
      set({ user, token: access })
      localStorage.setItem('refresh', refresh)
      api.defaults.headers.Authorization = `Bearer ${access}`
    },

    logout: () => {
      set({ user: null, token: null })
      localStorage.removeItem('refresh')
      sessionStorage.removeItem('refresh')
      delete api.defaults.headers.Authorization
      brauzerKeshiniTozala()
    },

    /**
     * Foydalanuvchi o'zi chiqqanda: PIN allaqachon kiritilgan, shuning uchun
     * mehmon tokeni olinadi. Usiz shajara ham, ro'yxatdan o'tish ham ishlamay qolardi.
     */
    chiqish: async () => {
      const mehmon = await api.get('/auth/mehmon/').then(r => r.data).catch(() => null)
      get().logout()
      if (!mehmon) return
      api.defaults.headers.Authorization = `Bearer ${mehmon.access}`
      sessionStorage.setItem('refresh', mehmon.refresh)
    },

    setUser: (user) => set({ user }),

    isAdmin: () => {
      const u = get().user
      return u?.role === 'admin' || u?.is_superuser === true
    },

    /** Shajarani tahrirlay oladimi — admin yoki moderator. */
    isEditor: () => {
      const u = get().user
      if (!u) return false
      if (u.can_edit !== undefined) return !!u.can_edit
      return u.role === 'admin' || u.role === 'moderator' || u.is_superuser === true
    },

    /** Saqlangan user obyekti eskirgan bo'lishi mumkin — serverdan yangilaymiz. */
    refreshUser: async () => {
      if (!get().user) return
      try {
        const res = await api.get('/auth/me/')
        set({ user: res.data })
      } catch { /* token yo'q yoki tarmoq yo'q — eski ma'lumot qoladi */ }
    },

    restoreToken: async () => {
      if (api.defaults.headers.Authorization) return
      const refresh = localStorage.getItem('refresh') || sessionStorage.getItem('refresh')
      if (!refresh || !get().user) return
      try {
        const res = await axios.post('/api/auth/refresh/', { refresh })
        const access = res.data.access
        set({ token: access })
        api.defaults.headers.Authorization = `Bearer ${access}`
      } catch {
        set({ user: null, token: null })
        localStorage.removeItem('refresh')
        sessionStorage.removeItem('refresh')
        delete api.defaults.headers.Authorization
      }
    },
  }),
  {
    name: 'auth',
    partialize: (s) => ({ user: s.user, token: s.token }),
    onRehydrateStorage: () => (state) => {
      if (state?.token) {
        api.defaults.headers.Authorization = `Bearer ${state.token}`
      }
    },
  }
))

export default useAuthStore
