<script setup>
import { onMounted, reactive, ref, watch } from 'vue'

import { apiGet, apiPost } from '@/api/client'
import { getReferensi } from '@/api/kader'
import UserFormModal from '@/components/users/UserFormModal.vue'
import { useToast } from '@/composables/useToast'
import { useAuthStore } from '@/stores/auth'

/*
|--------------------------------------------------------------------------
| MANAJEMEN PENGGUNA (Super Admin)
|--------------------------------------------------------------------------
| Akun tidak dapat dihapus, hanya dinonaktifkan. Super Admin aktif
| terakhir tidak dapat diturunkan atau dinonaktifkan (dijaga API).
*/

const auth = useAuthStore()
const toast = useToast()

const filters = reactive({ search: '', role: '', active: '' })
const page = ref(1)
const limit = 50

const items = ref([])
const pagination = ref({ page: 1, total: 0, totalPages: 0 })
const loading = ref(false)
const loadError = ref(null)
const komisariatOptions = ref([])

const showForm = ref(false)
const editing = ref(null)

const resetTarget = ref(null)
const resetPassword = ref('')
const resetError = ref('')
const resetting = ref(false)

function bukaReset(user) {
  resetTarget.value = user

  resetPassword.value = ''

  resetError.value = ''
}

async function kirimReset() {
  const p = resetPassword.value

  if (p.length < 10 || !/[A-Za-z]/.test(p) || !/\d/.test(p)) {
    resetError.value = 'Minimal 10 karakter, mengandung huruf dan angka.'

    return
  }

  resetting.value = true

  try {
    await apiPost(`/api/users/${encodeURIComponent(resetTarget.value.id)}/password`, { passwordBaru: p })

    toast.success(`Password ${resetTarget.value.namaAkun} direset. Berikan password sementara ini kepada pengguna.`)

    resetTarget.value = null

    load()
  } catch (error) {
    resetError.value = error.message
  } finally {
    resetting.value = false
  }
}

let seq = 0

async function load() {
  const current = ++seq

  loading.value = true

  loadError.value = null

  try {
    const result = await apiGet('/api/users', { ...filters, page: page.value, limit })

    if (current !== seq) return

    items.value = result.data

    pagination.value = result.pagination
  } catch (error) {
    if (current === seq) loadError.value = error
  } finally {
    if (current === seq) loading.value = false
  }
}

let timer

watch(
  () => filters.search,
  () => {
    clearTimeout(timer)

    timer = setTimeout(() => {
      page.value = 1

      load()
    }, 350)
  },
)

watch(
  () => [filters.role, filters.active],
  () => {
    page.value = 1

    load()
  },
)

watch(page, load)

onMounted(async () => {
  load()

  try {
    komisariatOptions.value = (await getReferensi()).data.komisariat
  } catch {
    komisariatOptions.value = []
  }
})

function tambah() {
  editing.value = null

  showForm.value = true
}

function edit(user) {
  editing.value = user

  showForm.value = true
}

function onSaved(user, created) {
  showForm.value = false

  toast.success(
    created
      ? `Akun ${user.namaAkun} dibuat. Berikan email & password awal kepada pengguna.`
      : `Akun ${user.namaAkun} diperbarui.`,
  )

  if (user.id === auth.user?.id) auth.load()

  load()
}

async function onReload() {
  showForm.value = false

  await load()

  toast.info('Data terbaru dimuat. Silakan ulangi perubahan Anda.')
}

const ROLE_LABEL = { super_admin: 'Super Admin', admin: 'Admin', member: 'Member' }

const ROLE_CLASS = {
  super_admin: 'bg-[#075b34] text-white',
  admin: 'bg-green-100 text-green-800',
  member: 'bg-gray-100 text-gray-700',
}
</script>

<template>
  <div class="mx-auto max-w-7xl">
    <section class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p class="text-sm font-semibold text-[#075b34]">Administrasi</p>
        <h1 class="mt-1 text-2xl font-black text-gray-800">Manajemen Pengguna</h1>
        <p class="mt-1 text-sm text-gray-500">Akun pengelola kaderisasi. Akun tidak dihapus, hanya dinonaktifkan.</p>
      </div>

      <button class="rounded-xl bg-[#075b34] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#064b2c]" @click="tambah">+ Tambah Akun</button>
    </section>

    <div class="mt-5 rounded-2xl border border-green-100 bg-green-50 p-4 text-sm text-green-900">
      Pengguna login di halaman SIPEKA dengan email & password yang didaftarkan di sini. Password awal / hasil reset bersifat
      sementara dan wajib diganti saat login. Saat serah terima jabatan, cukup <b>reset password</b> (dan ganti email bila perlu).
    </div>

    <section class="mt-5 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
      <div class="grid gap-3 sm:grid-cols-4">
        <label class="relative sm:col-span-2">
          <span class="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2"> 🔍 </span>
          <input
            v-model="filters.search"
            type="text"
            placeholder="Cari nama akun, jabatan, komisariat, email..."
            class="w-full rounded-xl border border-gray-200 bg-gray-50 py-3 pl-11 pr-4 text-sm text-gray-700 placeholder:text-gray-400 outline-none focus:border-[#075b34] focus:bg-white"
          />
        </label>

        <select v-model="filters.role" class="filter-select">
          <option value="">Semua Role</option>
          <option value="super_admin">Super Admin</option>
          <option value="admin">Admin</option>
          <option value="member">Member</option>
        </select>

        <select v-model="filters.active" class="filter-select">
          <option value="">Aktif & nonaktif</option>
          <option value="true">Aktif</option>
          <option value="false">Nonaktif</option>
        </select>
      </div>
    </section>

    <section class="mt-5 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
      <div class="border-b border-gray-100 px-5 py-4">
        <h2 class="font-bold text-gray-800">Daftar Akun</h2>
        <p class="mt-1 text-xs text-gray-400">{{ loading ? 'Memuat…' : `${pagination.total} akun` }}</p>
      </div>

      <div v-if="loadError" class="px-5 py-12 text-center">
        <p class="font-bold text-red-600">Gagal memuat akun</p>
        <p class="mt-1 text-sm text-gray-500">{{ loadError.message }}</p>
        <button class="mt-4 rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold hover:bg-gray-50" @click="load">Coba lagi</button>
      </div>

      <div v-else class="overflow-x-auto">
        <table :class="['w-full min-w-200 text-left', loading && 'opacity-50']">
          <thead class="bg-gray-50">
            <tr class="text-xs font-bold uppercase tracking-wide text-gray-400">
              <th class="px-5 py-4">Akun</th>
              <th class="px-5 py-4">Email</th>
              <th class="px-5 py-4">Role</th>
              <th class="px-5 py-4">Komisariat</th>
              <th class="px-5 py-4">Status</th>
              <th class="px-5 py-4 text-right">Aksi</th>
            </tr>
          </thead>

          <tbody class="divide-y divide-gray-100">
            <tr v-for="u in items" :key="u.id" :class="['transition hover:bg-gray-50/70', !u.isActive && 'opacity-60']">
              <td class="px-5 py-4">
                <p class="text-sm font-bold text-gray-800">
                  {{ u.namaAkun || u.id }}
                  <span v-if="u.id === auth.user?.id" class="ml-1 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">ANDA</span>
                </p>
                <p class="text-xs text-gray-400">{{ u.jabatan || '-' }}</p>
              </td>

              <td class="px-5 py-4 text-sm text-gray-600">{{ u.email }}</td>

              <td class="px-5 py-4">
                <span :class="['rounded-full px-3 py-1 text-xs font-bold', ROLE_CLASS[u.role]]">{{ ROLE_LABEL[u.role] }}</span>
              </td>

              <td class="px-5 py-4 text-sm text-gray-600">{{ u.komisariat || '-' }}</td>

              <td class="px-5 py-4">
                <div class="flex flex-wrap gap-1">
                  <span :class="['rounded-full px-3 py-1 text-xs font-semibold', u.isActive ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700']">
                    {{ u.isActive ? 'Aktif' : 'Nonaktif' }}
                  </span>
                  <span v-if="u.lockedUntil" class="rounded-full bg-red-50 px-2 py-1 text-[11px] font-bold text-red-700">Terkunci</span>
                  <span v-if="!u.hasPassword" class="rounded-full bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-700">Belum ada password</span>
                  <span v-else-if="u.mustChangePassword" class="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-600">Password sementara</span>
                </div>
              </td>

              <td class="px-5 py-4 text-right">
                <button class="rounded-lg px-3 py-2 text-sm font-bold text-[#075b34] transition hover:bg-green-50" @click="edit(u)">Edit</button>
                <button
                  v-if="u.id !== auth.user?.id"
                  class="rounded-lg px-3 py-2 text-sm font-bold text-gray-500 transition hover:bg-gray-100"
                  @click="bukaReset(u)"
                >
                  Reset Password
                </button>
              </td>
            </tr>

            <tr v-if="!loading && !items.length">
              <td colspan="6" class="px-5 py-16 text-center text-sm text-gray-400">Tidak ada akun sesuai filter.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="pagination.totalPages > 1" class="flex items-center justify-between border-t border-gray-100 px-5 py-4 text-sm">
        <p class="text-gray-500">Halaman {{ pagination.page }} dari {{ pagination.totalPages }}</p>
        <div class="flex gap-2">
          <button class="rounded-lg border border-gray-200 px-3 py-2 font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40" :disabled="page <= 1" @click="page--">←</button>
          <button class="rounded-lg border border-gray-200 px-3 py-2 font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40" :disabled="page >= pagination.totalPages" @click="page++">→</button>
        </div>
      </div>
    </section>

    <!-- RESET PASSWORD -->
    <div v-if="resetTarget" class="fixed inset-0 z-100 flex items-center justify-center bg-slate-950/60 p-3" @click.self="resetTarget = null">
      <form class="reset-form w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl" @submit.prevent="kirimReset">
        <div>
          <p class="text-xs font-semibold uppercase tracking-widest text-[#075b34]">Reset Password</p>
          <h2 class="mt-1 text-lg font-black text-gray-800">{{ resetTarget.namaAkun }}</h2>
          <p class="mt-1 text-sm text-gray-500">
            Sesi login pengguna ini akan dihentikan dan kunci akun dibuka. Pengguna wajib mengganti password sementara saat login.
          </p>
        </div>

        <label class="block text-sm font-semibold text-gray-700">
          Password sementara
          <input v-model="resetPassword" type="text" autocomplete="off" class="mt-2 w-full rounded-xl border border-gray-300 px-4 py-3 text-gray-900 focus:border-[#075b34] focus:outline-none" />
        </label>

        <p v-if="resetError" class="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{{ resetError }}</p>

        <div class="flex justify-end gap-2">
          <button type="button" class="rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-bold text-gray-700" @click="resetTarget = null">Batal</button>
          <button type="submit" :disabled="resetting" class="rounded-xl bg-[#075b34] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">
            {{ resetting ? 'Menyimpan…' : 'Reset Password' }}
          </button>
        </div>
      </form>
    </div>

    <UserFormModal
      :open="showForm"
      :user="editing"
      :current-user-id="auth.user?.id"
      :komisariat-options="komisariatOptions"
      @close="showForm = false"
      @saved="onSaved"
      @reload="onReload"
    />
  </div>
</template>

<style scoped>
@reference "../assets/main.css";

.reset-form input {
  color: #111827 !important;
  background-color: #ffffff !important;
  -webkit-text-fill-color: #111827;
}

.filter-select {
  @apply rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700 outline-none focus:border-[#075b34];
}
</style>
