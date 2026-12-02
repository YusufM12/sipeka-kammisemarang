<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'

import { useToast } from '@/composables/useToast'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()
const toast = useToast()

const lama = ref('')
const baru = ref('')
const ulang = ref('')
const loading = ref(false)
const error = ref('')

const wajib = computed(() => auth.mustChangePassword)

// Akun masa transisi (login lewat Cloudflare Access) yang belum punya password.
const tanpaPasswordLama = computed(() => auth.user && auth.user.hasPassword === false)

function policy(p) {
  if (p.length < 10) return 'Password minimal 10 karakter.'

  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return 'Password harus mengandung huruf dan angka.'

  return ''
}

async function simpan() {
  error.value = policy(baru.value)

  if (!error.value && baru.value !== ulang.value) error.value = 'Konfirmasi password tidak sama.'

  if (error.value) return

  loading.value = true

  try {
    await auth.changePassword(lama.value || null, baru.value)

    toast.success('Password berhasil diganti.')

    router.replace('/')
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

async function keluar() {
  await auth.logout()

  router.replace({ name: 'login' })
}
</script>

<template>
  <div class="flex min-h-screen items-center justify-center bg-[#f6f8f6] p-4">
    <form class="pw-form w-full max-w-md space-y-5 rounded-3xl bg-white p-8 shadow-xl" @submit.prevent="simpan">
      <div>
        <p class="text-sm font-semibold text-[#075b34]">{{ auth.displayName }}</p>
        <h1 class="mt-1 text-xl font-black text-gray-800">{{ wajib ? 'Buat Password Baru' : 'Ganti Password' }}</h1>
        <p class="mt-1 text-sm text-gray-500">
          {{ wajib ? 'Password Anda masih sementara. Buat password pribadi sebelum melanjutkan.' : 'Minimal 10 karakter, mengandung huruf dan angka.' }}
        </p>
      </div>

      <label v-if="!tanpaPasswordLama" class="block text-sm font-semibold text-gray-700">
        Password saat ini
        <input v-model="lama" type="password" autocomplete="current-password" required class="field" />
      </label>

      <label class="block text-sm font-semibold text-gray-700">
        Password baru
        <input v-model="baru" type="password" autocomplete="new-password" required class="field" />
      </label>

      <label class="block text-sm font-semibold text-gray-700">
        Ulangi password baru
        <input v-model="ulang" type="password" autocomplete="new-password" required class="field" />
      </label>

      <p v-if="error" role="alert" class="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">{{ error }}</p>

      <button type="submit" :disabled="loading" class="w-full rounded-xl bg-[#075b34] px-5 py-3 text-sm font-bold text-white hover:bg-[#064b2c] disabled:opacity-60">
        {{ loading ? 'Menyimpan…' : 'Simpan Password' }}
      </button>

      <div class="flex justify-between text-xs">
        <RouterLink v-if="!wajib" to="/" class="font-semibold text-gray-500 hover:text-[#075b34]">← Kembali</RouterLink>
        <span v-else></span>
        <button type="button" class="font-semibold text-gray-500 hover:text-red-600" @click="keluar">Keluar</button>
      </div>
    </form>
  </div>
</template>

<style scoped>
@reference "../assets/main.css";

.field {
  @apply mt-2 w-full rounded-xl border border-gray-300 bg-white px-4 py-3 font-normal text-gray-900 focus:border-[#075b34] focus:outline-none focus:ring-2 focus:ring-emerald-100;
}

.pw-form input {
  color: #111827 !important;
  background-color: #ffffff !important;
  -webkit-text-fill-color: #111827;
  color-scheme: light;
}
</style>
