import { createRouter, createWebHistory } from 'vue-router'

import { useAuthStore } from '@/stores/auth'

import DashboardLayout from '@/layouts/DashboardLayout.vue'
import DashboardView from '@/views/DashboardView.vue'
import KaderView from '@/views/KaderView.vue'
import PemanduView from '@/views/PemanduView.vue'
import KhosView from '@/views/KhosView.vue'
import PengajuanView from '@/views/PengajuanView.vue'
import MonitoringView from '@/views/MonitoringView.vue'
import InformasiView from '@/views/InformasiView.vue'
import KaderDetailView from '@/views/KaderDetailView.vue'
import ArsipMutasiView from '@/views/ArsipMutasiView.vue'
import KhosDetailView from '@/views/KhosDetailView.vue'
import PemanduDetailView from '@/views/PemanduDetailView.vue'
import SertifikasiMaintenanceView from '@/views/SertifikasiMaintenanceView.vue'
import PenggunaView from '@/views/PenggunaView.vue'
import LoginView from '@/views/LoginView.vue'
import GantiPasswordView from '@/views/GantiPasswordView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),

  routes: [
    {
      path: '/login',
      name: 'login',
      component: LoginView,
      meta: { public: true },
    },
    {
      path: '/ganti-password',
      name: 'ganti-password',
      component: GantiPasswordView,
    },
    {
      path: '/',
      component: DashboardLayout,
      children: [
        {
          path: '',
          name: 'dashboard',
          component: DashboardView,
        },
        {
          path: 'kader',
          name: 'kader',
          component: KaderView,
        },
        {
          path: 'kader/:id',
          name: 'kader-detail',
          component: KaderDetailView,
        },
        {
          path: 'arsip-mutasi',
          name: 'arsip-mutasi',
          component: ArsipMutasiView,
          meta: { permission: 'canViewArchive' },
        },
        {
          path: 'pemandu',
          name: 'pemandu',
          component: PemanduView,
        },
        {
          path: 'pemandu/:id',
          name: 'pemandu-detail',
          component: PemanduDetailView,
        },
        {
          path: 'mk-khos',
          name: 'mk-khos',
          component: KhosView,
        },
        {
          path: 'mk-khos/:id',
          name: 'khos-detail',
          component: KhosDetailView,
        },
        {
          path: 'mk-klasikal',
          name: 'mk-klasikal',
          component: PengajuanView,
          props: { mode: 'klasikal' },
        },
        {
          path: 'sertifikasi',
          name: 'sertifikasi',
          component: SertifikasiMaintenanceView,
        },
        {
          path: 'sertifikasi/:id',
          name: 'sertifikasi-detail',
          redirect: { name: 'sertifikasi' },
        },
        {
          path: 'pengajuan',
          name: 'pengajuan',
          component: PengajuanView,
          props: { mode: 'pengajuan' },
        },
        {
          path: 'monitoring',
          name: 'monitoring',
          component: MonitoringView,
        },
        {
          path: 'pengguna',
          name: 'pengguna',
          component: PenggunaView,
          meta: { permission: 'canManageUsers' },
        },
        {
          path: 'informasi',
          name: 'informasi',
          component: InformasiView,
        },
      ],
    },
  ],
})

// Sesi dimuat sekali sebelum navigasi pertama; halaman yang
// membutuhkan izin tertentu dialihkan ke Dashboard bila tidak berhak.
// Keamanan sebenarnya tetap di API (setiap endpoint memeriksa role).
router.beforeEach(async (to) => {
  const auth = useAuthStore()

  if (!auth.loaded) {
    await auth.load()
  }

  // Belum login -> halaman login (kecuali halaman publik).
  if (!auth.user) {
    return to.meta.public ? true : { name: 'login', query: to.fullPath !== '/' ? { redirect: to.fullPath } : {} }
  }

  if (to.name === 'login') return { path: '/' }

  // Password sementara wajib diganti dulu.
  if (auth.mustChangePassword && to.name !== 'ganti-password') {
    return { name: 'ganti-password' }
  }

  if (to.meta.permission && !auth.can(to.meta.permission)) {
    return { name: 'dashboard' }
  }

  return true
})

export default router
