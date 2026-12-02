<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'

import { useAuthStore } from '@/stores/auth'

defineEmits(['toggle-sidebar'])

const auth = useAuthStore()
const router = useRouter()

const menuOpen = ref(false)

async function keluar() {
  menuOpen.value = false

  await auth.logout()

  router.replace({ name: 'login' })
}

function gantiPassword() {
  menuOpen.value = false

  router.push({ name: 'ganti-password' })
}
</script>

<template>
  <header
    class="sticky top-0 z-30 flex h-16 items-center justify-between
           border-b border-gray-200 bg-white/90 px-4 backdrop-blur
           sm:px-6 lg:px-8"
  >
    <div class="flex items-center gap-3">

      <button
        class="flex h-10 w-10 items-center justify-center rounded-xl
               text-gray-600 hover:bg-gray-100 lg:hidden"
        @click="$emit('toggle-sidebar')"
      >
        ☰
      </button>

      <div>
        <p class="text-xs font-medium text-gray-400">
          KAMMI Daerah Semarang
        </p>

        <h2 class="text-sm font-semibold text-gray-800">
          Sistem Informasi Pemandu & Kader
        </h2>
      </div>

    </div>

    <div class="flex items-center gap-3">

      <div class="hidden text-right sm:block">
        <p class="text-sm font-semibold text-gray-800">
          {{ auth.displayName }}
        </p>

        <p class="text-xs text-gray-400">
          {{ auth.roleLabel }}<template v-if="auth.user?.komisariat"> · {{ auth.user.komisariat }}</template>
        </p>
      </div>

      <div class="relative">
        <button
          type="button"
          class="flex h-10 w-10 items-center justify-center
                 rounded-full bg-[#0b6b3a]
                 text-sm font-bold text-white"
          aria-label="Menu akun"
          @click="menuOpen = !menuOpen"
        >
          {{ auth.initials }}
        </button>

        <div v-if="menuOpen" class="fixed inset-0 z-40" @click="menuOpen = false"></div>

        <div v-if="menuOpen" class="absolute right-0 z-50 mt-2 w-56 overflow-hidden rounded-xl border border-gray-100 bg-white shadow-lg">
          <div class="border-b border-gray-100 px-4 py-3">
            <p class="truncate text-sm font-bold text-gray-800">{{ auth.displayName }}</p>
            <p class="truncate text-xs text-gray-400">{{ auth.user?.email }}</p>
          </div>

          <button class="block w-full px-4 py-3 text-left text-sm font-semibold text-gray-700 hover:bg-gray-50" @click="gantiPassword">
            Ganti Password
          </button>

          <button class="block w-full px-4 py-3 text-left text-sm font-semibold text-red-600 hover:bg-red-50" @click="keluar">
            Keluar
          </button>
        </div>
      </div>

    </div>
  </header>
</template>
