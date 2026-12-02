<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const email = ref('')
const password = ref('')
const lihat = ref(false)
const loading = ref(false)
const error = ref(route.query.sesi === 'berakhir' ? 'Sesi login berakhir. Silakan masuk kembali.' : '')

// Hanya izinkan redirect ke halaman internal.
function tujuan() {
  const target = String(route.query.redirect || '/')

  return target.startsWith('/') && !target.startsWith('//') && !target.startsWith('/login') ? target : '/'
}

async function masuk() {
  error.value = ''

  if (!email.value.trim() || !password.value) {
    error.value = 'Email dan password wajib diisi.'

    return
  }

  loading.value = true

  try {
    await auth.login(email.value.trim(), password.value)

    router.replace(auth.mustChangePassword ? { name: 'ganti-password' } : tujuan())
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false

    password.value = ''
  }
}
</script>

<template>
  <div class="flex min-h-screen items-center justify-center bg-[#f6f8f6] p-4">
    <div class="w-full max-w-md">
      <div class="overflow-hidden rounded-3xl bg-white shadow-xl">
        <div class="relative overflow-hidden bg-[#075b34] px-8 py-10 text-white">
          <div class="absolute -right-12 -top-16 h-48 w-48 rounded-full bg-white/5"></div>
          <div class="absolute -bottom-20 right-24 h-40 w-40 rounded-full bg-[#d8232a]/25"></div>

          <div class="relative flex items-center gap-3">
            <div class="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-xl font-black text-[#075b34]">S</div>
            <div>
              <h1 class="text-2xl font-black tracking-wide">SIPEKA</h1>
              <p class="text-xs text-green-100">Sistem Informasi Pemandu dan Kader · KAMMI Semarang</p>
            </div>
          </div>
        </div>

        <form class="login-form space-y-5 px-8 py-8" @submit.prevent="masuk">
          <div>
            <h2 class="text-lg font-black text-gray-800">Masuk</h2>
            <p class="mt-1 text-sm text-gray-500">Khusus akun pengelola kaderisasi yang terdaftar.</p>
          </div>

          <label class="block text-sm font-semibold text-gray-700">
            Email
            <input v-model="email" type="email" autocomplete="username" required autofocus class="field" />
          </label>

          <label class="block text-sm font-semibold text-gray-700">
            Password
            <div class="relative">
              <input v-model="password" :type="lihat ? 'text' : 'password'" autocomplete="current-password" required class="field pr-20" />
              <button type="button" class="absolute right-3 top-1/2 mt-1 -translate-y-1/2 text-xs font-bold text-[#075b34]" @click="lihat = !lihat">
                {{ lihat ? 'Sembunyikan' : 'Lihat' }}
              </button>
            </div>
          </label>

          <p v-if="error" role="alert" class="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">{{ error }}</p>

          <button type="submit" :disabled="loading" class="w-full rounded-xl bg-[#075b34] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#064b2c] disabled:opacity-60">
            {{ loading ? 'Memeriksa…' : 'Masuk' }}
          </button>

          <p class="text-center text-xs text-gray-400">Lupa password? Hubungi Super Admin SIPEKA untuk reset.</p>
        </form>
      </div>
    </div>
  </div>
</template>

<style scoped>
@reference "../assets/main.css";

.field {
  @apply mt-2 w-full rounded-xl border border-gray-300 bg-white px-4 py-3 font-normal text-gray-900 focus:border-[#075b34] focus:outline-none focus:ring-2 focus:ring-emerald-100;
}

.login-form input {
  color: #111827 !important;
  background-color: #ffffff !important;
  -webkit-text-fill-color: #111827;
  color-scheme: light;
}
</style>
