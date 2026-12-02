<script setup>
import { RouterLink, useRoute } from 'vue-router'

import { useAuthStore } from '@/stores/auth'

defineProps({
  open: Boolean,
})

defineEmits(['close'])

const route = useRoute()

const auth = useAuthStore()

const menuItems = [
  { label: 'Dashboard', icon: '▦', to: '/' },
  { label: 'Database Kader', icon: '♟', to: '/kader' },
  { label: 'Database Pemandu', icon: '♙', to: '/pemandu' },
]

const pembinaanItems = [
  { label: 'MK Khos', icon: '◉', to: '/mk-khos' },
  { label: 'MK Klasikal', icon: '▣', to: '/mk-klasikal' },
  { label: 'Sertifikasi', icon: '🛠', to: '/sertifikasi' },
  { label: 'Monitoring & Evaluasi', icon: '⌁', to: '/monitoring' },
]

const layananItems = [
  { label: 'Pengajuan', icon: '◇', to: '/pengajuan' },
  { label: 'Pusat Informasi', icon: 'ⓘ', to: '/informasi' },
]

const isActive = (path) => {
  if (path === '/') {
    return route.path === '/'
  }

  return route.path === path || route.path.startsWith(`${path}/`)
}
</script>

<template>
  <aside>
    <!-- MOBILE OVERLAY -->
    <div v-if="open" class="fixed inset-0 z-40 bg-black/40 lg:hidden" @click="$emit('close')"></div>

    <!-- SIDEBAR -->
    <div
      :class="[
        'fixed inset-y-0 left-0 z-50 flex w-72 flex-col',
        'bg-[#075b34] text-white shadow-xl',
        'transition-transform duration-300 lg:translate-x-0',
        open ? 'translate-x-0' : '-translate-x-full',
      ]"
    >
      <!-- BRAND -->
      <div class="border-b border-white/10 px-6 py-6">
        <div class="flex items-center gap-3">
          <div
            class="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-[#075b34] shadow-sm"
          >
            <span class="text-xl font-black"> S </span>
          </div>

          <div>
            <h1 class="text-xl font-black tracking-wide">SIPEKA</h1>

            <p class="text-xs text-green-100">KAMMI Semarang</p>
          </div>
        </div>
      </div>

      <!-- MENU -->
      <nav class="flex-1 overflow-y-auto px-4 py-5">
        <!-- ======================== -->
        <!-- UTAMA -->
        <!-- ======================== -->
        <p class="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-green-200/70">
          Utama
        </p>

        <RouterLink
          v-for="item in menuItems"
          :key="item.to"
          :to="item.to"
          :class="[
            'mb-1 flex items-center gap-3',
            'rounded-xl px-3 py-3',
            'text-sm font-semibold',
            'transition-all duration-200',

            isActive(item.to)
              ? 'bg-white/15 text-white'
              : 'text-green-50 hover:bg-white/10 hover:text-white',
          ]"
          @click="$emit('close')"
        >
          <span class="w-5 text-center text-lg">
            {{ item.icon }}
          </span>

          <span>
            {{ item.label }}
          </span>
        </RouterLink>

        <!-- ======================== -->
        <!-- PEMBINAAN -->
        <!-- ======================== -->
        <p
          class="mb-2 mt-7 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-green-200/70"
        >
          Pembinaan
        </p>

        <RouterLink
          v-for="item in pembinaanItems"
          :key="item.to"
          :to="item.to"
          :class="[
            'mb-1 flex items-center gap-3',
            'rounded-xl px-3 py-3',
            'text-sm font-semibold',
            'transition-all duration-200',

            isActive(item.to)
              ? 'bg-white/15 text-white'
              : 'text-green-50 hover:bg-white/10 hover:text-white',
          ]"
          @click="$emit('close')"
        >
          <span class="w-5 text-center text-lg">
            {{ item.icon }}
          </span>

          <span>
            {{ item.label }}
          </span>
        </RouterLink>

        <!-- ======================== -->
        <!-- LAYANAN -->
        <!-- ======================== -->
        <p
          class="mb-2 mt-7 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-green-200/70"
        >
          Layanan
        </p>

        <RouterLink
          v-for="item in layananItems"
          :key="item.to"
          :to="item.to"
          :class="[
            'mb-1 flex items-center gap-3',
            'rounded-xl px-3 py-3',
            'text-sm font-semibold',
            'transition-all duration-200',

            isActive(item.to)
              ? 'bg-white/15 text-white'
              : 'text-green-50 hover:bg-white/10 hover:text-white',
          ]"
          @click="$emit('close')"
        >
          <span class="w-5 text-center text-lg">
            {{ item.icon }}
          </span>

          <span>
            {{ item.label }}
          </span>
        </RouterLink>
      </nav>

      <!-- ======================== -->
      <div class="border-t border-white/10 px-4 py-2">
        <RouterLink
          v-if="auth.can('canViewArchive')"
          to="/arsip-mutasi"
          :class="[
            'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition',
            isActive('/arsip-mutasi') ? 'bg-white text-[#075b34]' : 'text-green-100 hover:bg-white/10',
          ]"
          @click="$emit('close')"
        >
          <span class="w-5 text-center text-lg">🗃</span>
          <span>Arsip Mutasi</span>
        </RouterLink>

        <RouterLink
          v-if="auth.can('canManageUsers')"
          to="/pengguna"
          :class="[
            'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition',
            isActive('/pengguna') ? 'bg-white text-[#075b34]' : 'text-green-100 hover:bg-white/10',
          ]"
          @click="$emit('close')"
        >
          <span class="w-5 text-center text-lg">⚙</span>
          <span>Manajemen Pengguna</span>
        </RouterLink>
      </div>
      <!-- USER -->
      <!-- ======================== -->
      <div class="border-t border-white/10 p-4">
        <div class="rounded-2xl bg-white/10 p-3">
          <div class="flex items-center gap-3">
            <div
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#d8232a] font-bold text-white"
            >
              {{ auth.initials }}
            </div>

            <div class="min-w-0">
              <p class="truncate text-sm font-semibold">{{ auth.displayName }}</p>

              <p class="truncate text-xs text-green-100">{{ auth.roleLabel }}<template v-if="auth.user?.komisariat"> · {{ auth.user.komisariat }}</template></p>
            </div>
          </div>
        </div>
      </div>
    </div>
  </aside>
</template>
