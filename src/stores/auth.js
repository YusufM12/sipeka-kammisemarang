import { defineStore } from 'pinia'

import { apiGet, apiPost } from '@/api/client'

const ROLE_LABELS = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  member: 'Member',
}

/**
 * Sesi pengguna (login SIPEKA, dari GET /api/me).
 * Satu-satunya state global; data operasional selalu
 * diambil langsung dari API oleh masing-masing halaman.
 */
export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null,
    permissions: {},
    loaded: false,
    loading: false,
    error: null,
  }),

  getters: {
    role: (state) => state.user?.role || null,

    roleLabel: (state) => ROLE_LABELS[state.user?.role] || '-',

    isAdmin: (state) => ['super_admin', 'admin'].includes(state.user?.role),

    isSuperAdmin: (state) => state.user?.role === 'super_admin',

    mustChangePassword: (state) => Boolean(state.user?.mustChangePassword && state.user?.authMethod === 'session'),

    displayName: (state) => state.user?.namaAkun || state.user?.jabatan || state.user?.email || '-',

    initials() {
      return (
        this.displayName
          .split(/[\s-]+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((word) => word.charAt(0).toUpperCase())
          .join('') || '?'
      )
    },
  },

  actions: {
    can(permission) {
      return Boolean(this.permissions?.[permission])
    },

    async load() {
      if (this.loading) return

      this.loading = true

      this.error = null

      try {
        const me = await apiGet('/api/me')

        this.user = me

        this.permissions = me.permissions || {}
      } catch (error) {
        this.user = null

        this.permissions = {}

        // 401 = belum login (bukan error yang perlu ditampilkan).
        this.error = error.status === 401 ? null : error
      } finally {
        this.loading = false

        this.loaded = true
      }
    },

    async login(email, password) {
      const result = await apiPost('/api/auth/login', { email, password })

      this.loaded = false

      await this.load()

      return result.data
    },

    async logout() {
      try {
        await apiPost('/api/auth/logout')
      } finally {
        this.user = null

        this.permissions = {}
      }
    },

    async changePassword(passwordLama, passwordBaru) {
      const result = await apiPost('/api/auth/password', { passwordLama, passwordBaru })

      this.loaded = false

      await this.load()

      return result
    },
  },
})
