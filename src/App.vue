<script setup>
import { RouterView } from 'vue-router'

import ToastHost from '@/components/ui/ToastHost.vue'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()

function muatUlang() {
  window.location.reload()
}
</script>

<template>
  <!-- Memuat sesi -->
  <div v-if="!auth.loaded" class="flex min-h-screen items-center justify-center bg-[#f6f8f6]">
    <div class="text-center">
      <div class="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-green-100 border-t-[#075b34]"></div>

      <p class="mt-4 text-sm font-semibold text-gray-500">Memuat SIPEKA…</p>
    </div>
  </div>

  <!-- Server tidak dapat dihubungi -->
  <div v-else-if="auth.error" class="flex min-h-screen items-center justify-center bg-[#f6f8f6] p-6">
    <div class="max-w-md rounded-3xl border border-gray-100 bg-white p-8 text-center shadow-sm">
      <h1 class="text-xl font-black text-gray-800">Tidak dapat terhubung ke SIPEKA</h1>

      <p class="mt-2 text-sm leading-6 text-gray-500">{{ auth.error.message }}</p>

      <button class="mt-6 rounded-xl bg-[#075b34] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#064b2c]" @click="muatUlang">
        Muat ulang
      </button>
    </div>
  </div>

  <RouterView v-else />

  <ToastHost />
</template>
