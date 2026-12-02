<script setup>
import { computed, ref, watch } from 'vue'

import { apiPatch, apiPost } from '@/api/client'

/**
 * Tambah / edit akun SIPEKA (Super Admin).
 * Akun = email kelembagaan + role + nama akun (tidak terhubung ke data kader).
 * Akun Member wajib memiliki komisariat.
 */
const props = defineProps({
  open: Boolean,
  user: { type: Object, default: null },
  currentUserId: { type: String, default: null },
  komisariatOptions: { type: Array, default: () => [] },
})

const emit = defineEmits(['close', 'saved', 'reload'])

const ROLES = [
  { value: 'member', label: 'Member', hint: 'Membaca data; mengajukan MK & mencatat MK Khos untuk komisariatnya.' },
  { value: 'admin', label: 'Admin', hint: 'Mengelola data kader, Pemandu, Mutasi, pengajuan, dan MK Khos.' },
  { value: 'super_admin', label: 'Super Admin', hint: 'Seluruh kewenangan Admin + mengelola akun.' },
]

const form = ref({})
const saving = ref(false)
const error = ref('')
const conflict = ref(false)
const lihatPassword = ref(false)

const isEdit = computed(() => Boolean(props.user))

const isSelf = computed(() => isEdit.value && props.user.id === props.currentUserId)

watch(
  () => props.open,
  (open) => {
    if (!open) return

    const u = props.user

    form.value = {
      namaAkun: u?.namaAkun || '',
      jabatan: u?.jabatan || '',
      komisariat: u?.komisariat || '',
      email: u?.email || '',
      role: u?.role || 'member',
      isActive: u ? u.isActive : true,
      password: '',
    }

    lihatPassword.value = false

    error.value = ''

    conflict.value = false
  },
  { immediate: true },
)

function validate() {
  const f = form.value

  if (!isEdit.value && (f.namaAkun.trim().length < 3 || f.namaAkun.trim().length > 100)) {
    return 'Nama akun 3–100 karakter, contoh: Kaderisasi Fatahillah.'
  }

  if (!isEdit.value && (f.password.length < 10 || !/[A-Za-z]/.test(f.password) || !/\d/.test(f.password))) {
    return 'Password awal minimal 10 karakter, mengandung huruf dan angka.'
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return 'Format email tidak valid.'

  if (f.role === 'member' && !f.komisariat.trim()) return 'Akun Member wajib memiliki komisariat.'

  return ''
}

async function submit() {
  error.value = validate()

  if (error.value) return

  saving.value = true

  conflict.value = false

  const f = form.value

  const nullable = (v) => (String(v ?? '').trim() === '' ? null : String(v).trim())

  try {
    let result

    if (isEdit.value) {
      const u = props.user

      const next = {
        jabatan: nullable(f.jabatan),
        komisariat: nullable(f.komisariat),
        email: f.email.trim().toLowerCase(),
        role: f.role,
        isActive: f.isActive,
      }

      const before = { jabatan: u.jabatan, komisariat: u.komisariat, email: u.email, role: u.role, isActive: u.isActive }

      const changes = Object.fromEntries(Object.entries(next).filter(([key, value]) => value !== before[key]))

      if (!Object.keys(changes).length) {
        emit('close')

        return
      }

      result = await apiPatch(`/api/users/${encodeURIComponent(u.id)}`, { ...changes, version: u.version })
    } else {
      result = await apiPost('/api/users', {
        namaAkun: f.namaAkun.trim(),
        password: f.password,
        jabatan: nullable(f.jabatan),
        komisariat: nullable(f.komisariat),
        email: f.email.trim().toLowerCase(),
        role: f.role,
        isActive: f.isActive,
      })
    }

    emit('saved', result.data, !isEdit.value)
  } catch (err) {
    error.value = err.message

    conflict.value = err.status === 409 && /berubah|muat ulang/i.test(err.message)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div v-if="open" class="fixed inset-0 z-100 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6" @click.self="emit('close')">
    <div role="dialog" aria-modal="true" class="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
      <div class="flex shrink-0 items-center justify-between bg-[#075b34] px-6 py-5 text-white">
        <div>
          <p class="text-xs font-semibold uppercase tracking-widest text-emerald-100">Manajemen Pengguna</p>
          <h2 class="mt-1 text-xl font-extrabold text-white">{{ isEdit ? `Edit Akun ${user.namaAkun || ''}` : 'Tambah Akun' }}</h2>
        </div>

        <button type="button" aria-label="Tutup" class="rounded-lg p-2 text-white hover:bg-white/15" @click="emit('close')">✕</button>
      </div>

      <form id="form-user" class="user-form min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-6" @submit.prevent="submit">
        <label class="block text-sm font-semibold">
          Nama Akun <span v-if="!isEdit" class="text-red-500">*</span>
          <input v-model="form.namaAkun" :disabled="isEdit" maxlength="100" placeholder="contoh: Kaderisasi Fatahillah" class="field disabled:opacity-60" />
          <span class="mt-1 block text-xs font-normal text-slate-500">Nama yang tampil di aplikasi. Tidak dapat diubah setelah dibuat.</span>
        </label>

        <label class="block text-sm font-semibold">
          Jabatan
          <input v-model="form.jabatan" maxlength="100" placeholder="contoh: Ketua Umum Daerah" class="field" />
        </label>

        <label class="block text-sm font-semibold">
          Email Login <span class="text-red-500">*</span>
          <input v-model="form.email" type="email" :disabled="isSelf" class="field disabled:opacity-60" />
          <span class="mt-1 block text-xs font-normal text-slate-500">
            {{ isSelf ? 'Email akun sendiri tidak dapat diubah.' : 'Dipakai untuk login di halaman SIPEKA (tidak harus Gmail).' }}
          </span>
        </label>

        <div>
          <p class="text-sm font-semibold">Role <span class="text-red-500">*</span></p>

          <div class="mt-2 space-y-2">
            <label
              v-for="r in ROLES"
              :key="r.value"
              :class="[
                'flex cursor-pointer gap-3 rounded-xl border p-3',
                form.role === r.value ? 'border-[#075b34] bg-green-50' : 'border-slate-200',
                isSelf && 'cursor-not-allowed opacity-60',
              ]"
            >
              <input v-model="form.role" type="radio" :value="r.value" :disabled="isSelf" class="mt-1 accent-[#075b34]" />
              <span>
                <span class="block text-sm font-bold">{{ r.label }}</span>
                <span class="block text-xs font-normal text-slate-500">{{ r.hint }}</span>
              </span>
            </label>
          </div>

          <p v-if="isSelf" class="mt-1 text-xs text-slate-500">Role akun sendiri tidak dapat diubah.</p>
        </div>

        <label v-if="form.role === 'member'" class="block text-sm font-semibold">
          Komisariat yang dikelola <span class="text-red-500">*</span>
          <select v-model="form.komisariat" class="field">
            <option value="">Pilih komisariat…</option>
            <option v-for="k in komisariatOptions" :key="k" :value="k">{{ k }}</option>
            <option v-if="form.komisariat && !komisariatOptions.includes(form.komisariat)" :value="form.komisariat">{{ form.komisariat }}</option>
          </select>
          <span class="mt-1 block text-xs font-normal text-slate-500">
            Membatasi pengajuan MK, kelompok MK Khos, monitoring, dan riwayat pembinaan yang dapat dikelola Member.
          </span>
        </label>

        <label v-if="!isEdit" class="block text-sm font-semibold">
          Password Awal <span class="text-red-500">*</span>
          <div class="relative">
            <input v-model="form.password" :type="lihatPassword ? 'text' : 'password'" autocomplete="new-password" class="field pr-20" />
            <button type="button" class="absolute right-3 top-1/2 mt-1 -translate-y-1/2 text-xs font-bold text-[#075b34]" @click="lihatPassword = !lihatPassword">
              {{ lihatPassword ? 'Sembunyikan' : 'Lihat' }}
            </button>
          </div>
          <span class="mt-1 block text-xs font-normal text-slate-500">
            Minimal 10 karakter, huruf & angka. Berikan ke pengguna; ia wajib menggantinya saat login pertama.
          </span>
        </label>

        <label :class="['flex items-center gap-3 text-sm font-semibold', isSelf && 'opacity-60']">
          <input v-model="form.isActive" type="checkbox" :disabled="isSelf" class="accent-[#075b34]" />
          Akun aktif
          <span v-if="isSelf" class="text-xs font-normal text-slate-500">(tidak dapat menonaktifkan akun sendiri)</span>
        </label>

        <div v-if="error" role="alert" class="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">
          {{ error }}
          <button v-if="conflict" type="button" class="mt-2 block underline" @click="emit('reload')">Muat ulang data terbaru</button>
        </div>
      </form>

      <div class="flex shrink-0 justify-end gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
        <button type="button" class="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-100" @click="emit('close')">
          Batal
        </button>

        <button type="submit" form="form-user" :disabled="saving" class="rounded-xl bg-[#075b34] px-5 py-3 text-sm font-bold text-white hover:bg-[#06472a] disabled:opacity-60">
          {{ saving ? 'Menyimpan…' : isEdit ? 'Simpan Perubahan' : 'Buat Akun' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
@reference "../../assets/main.css";

.field {
  @apply mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 font-normal text-slate-900 focus:border-[#075b34] focus:outline-none focus:ring-2 focus:ring-emerald-100;
}

.user-form input:not([type='checkbox']):not([type='radio']) {
  color: #0f172a !important;
  background-color: #ffffff !important;
  -webkit-text-fill-color: #0f172a;
  color-scheme: light;
}

.user-form label,
.user-form p {
  color: #334155;
}
</style>
