<script setup>
import { computed, ref, watch } from 'vue'

import { createKader, listPemanduOptions, updateKader } from '@/api/kader'

/**
 * Form tambah / edit kader.
 * - kader = null  -> mode tambah
 * - kader = objek -> mode edit (mengirim version untuk optimistic locking)
 *
 * Aturan bisnis ditampilkan di form, tetapi tetap divalidasi backend:
 * - Pemandu & Instruktur minimal AB2, tidak otomatis dari jenjang.
 * - Status Mutasi tidak tersedia di sini (gunakan tombol Mutasi).
 */
const props = defineProps({
  open: Boolean,
  kader: { type: Object, default: null },
  referensi: { type: Object, default: () => ({}) },
})

const emit = defineEmits(['close', 'saved', 'reload'])

const form = ref({})

const saving = ref(false)

const error = ref('')

const conflict = ref(false)

const pemanduOptions = ref([])

const isEdit = computed(() => Boolean(props.kader))

const peranDiizinkan = computed(() => ['AB2', 'AB3'].includes(form.value.jenjang))

const tahunMaks = new Date().getFullYear() + 1

function emptyForm() {
  return {
    nama: '',
    jenisKelamin: '',
    kampus: '',
    fakultas: '',
    jurusan: '',
    angkatan: '',
    komisariat: '',
    statusKader: 'Belum Diverifikasi',
    jenjang: '',
    level: '',
    statusPembinaan: '',
    kemauanBerperan: '',
    pemanduId: '',
    pemandu: false,
    instruktur: false,
  }
}

function fromKader(k) {
  return {
    nama: k.nama || '',
    jenisKelamin: k.jenisKelamin || '',
    kampus: k.kampus || '',
    fakultas: k.fakultas || '',
    jurusan: k.jurusan || '',
    angkatan: k.angkatan ? String(k.angkatan) : '',
    komisariat: k.komisariat || '',
    statusKader: k.statusKader || 'Belum Diverifikasi',
    jenjang: k.jenjang || '',
    level: k.level || '',
    statusPembinaan: k.statusPembinaan || '',
    kemauanBerperan: k.kemauanBerperan || '',
    pemanduId: k.pemanduId || '',
    pemandu: Boolean(k.peran?.pemandu),
    instruktur: Boolean(k.peran?.instruktur),
  }
}

async function loadPemandu() {
  try {
    const result = await listPemanduOptions()

    pemanduOptions.value = result.data.filter((p) => p.id !== props.kader?.id)
  } catch {
    pemanduOptions.value = []
  }
}

watch(
  () => props.open,
  (open) => {
    if (!open) return

    form.value = props.kader ? fromKader(props.kader) : emptyForm()

    error.value = ''

    conflict.value = false

    loadPemandu()
  },
  { immediate: true },
)

// Jenjang di bawah AB2 / kosong tidak boleh memegang peran.
watch(
  () => form.value.jenjang,
  () => {
    if (!peranDiizinkan.value) {
      form.value.pemandu = false

      form.value.instruktur = false
    }
  },
)

// Pemandu saat ini yang tidak operasional tetap ditampilkan agar relasi tidak hilang diam-diam.
const pemanduSaatIniTidakOperasional = computed(
  () => form.value.pemanduId && !pemanduOptions.value.some((p) => p.id === form.value.pemanduId),
)

function toPayload() {
  const f = form.value

  const nullable = (value) => (String(value ?? '').trim() === '' ? null : String(value).trim())

  return {
    nama: f.nama.trim(),
    jenisKelamin: nullable(f.jenisKelamin),
    kampus: nullable(f.kampus),
    fakultas: nullable(f.fakultas),
    jurusan: nullable(f.jurusan),
    angkatan: f.angkatan ? Number(f.angkatan) : null,
    komisariat: nullable(f.komisariat),
    statusKader: f.statusKader,
    jenjang: nullable(f.jenjang),
    level: nullable(f.level),
    statusPembinaan: nullable(f.statusPembinaan),
    kemauanBerperan: nullable(f.kemauanBerperan),
    pemanduId: nullable(f.pemanduId),
    peran: { pemandu: Boolean(f.pemandu), instruktur: Boolean(f.instruktur) },
  }
}

function validate() {
  if (!form.value.nama.trim()) return 'Nama kader wajib diisi.'

  if (form.value.angkatan && !/^\d{4}$/.test(String(form.value.angkatan))) return 'Angkatan harus 4 digit tahun.'

  if ((form.value.pemandu || form.value.instruktur) && !peranDiizinkan.value) {
    return 'Pemandu dan Instruktur minimal harus AB2.'
  }

  return ''
}

async function submit() {
  error.value = validate()

  if (error.value) return

  saving.value = true

  conflict.value = false

  try {
    const payload = toPayload()

    let result

    if (isEdit.value) {
      // Kirim hanya field yang berubah + version.
      const original = toPayloadFrom(fromKader(props.kader))

      const changes = Object.fromEntries(
        Object.entries(payload).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(original[key])),
      )

      if (Object.keys(changes).length === 0) {
        emit('close')

        return
      }

      result = await updateKader(props.kader.id, { ...changes, version: props.kader.version })
    } else {
      result = await createKader(payload)
    }

    emit('saved', result.data)
  } catch (err) {
    error.value = err.message

    conflict.value = err.status === 409 && /berubah|muat ulang/i.test(err.message)
  } finally {
    saving.value = false
  }
}

function toPayloadFrom(f) {
  const saved = form.value

  form.value = f

  const payload = toPayload()

  form.value = saved

  return payload
}
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-100 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6"
    @click.self="emit('close')"
  >
    <div
      role="dialog"
      aria-modal="true"
      class="kader-form-modal flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
    >
      <div class="flex shrink-0 items-center justify-between bg-[#075b34] px-6 py-5 text-white">
        <div>
          <p class="text-xs font-semibold uppercase tracking-widest text-emerald-100">Manajemen Kader</p>

          <h2 class="mt-1 text-xl font-extrabold text-white">{{ isEdit ? 'Edit Data Kader' : 'Tambah Kader' }}</h2>
        </div>

        <button type="button" aria-label="Tutup" class="rounded-lg p-2 text-white hover:bg-white/15" @click="emit('close')">
          ✕
        </button>
      </div>

      <form id="form-kader" class="kader-form min-h-0 flex-1 space-y-6 overflow-y-auto bg-white px-6 py-6" @submit.prevent="submit">
        <!-- 01 IDENTITAS -->
        <section class="space-y-4">
          <h3 class="border-b border-slate-200 pb-2 text-sm font-extrabold text-[#075b34]">01 · Identitas Kader</h3>

          <label class="block text-sm font-semibold">
            Nama Lengkap <span class="text-red-500">*</span>
            <input v-model="form.nama" required maxlength="255" class="field" />
          </label>

          <div class="grid gap-4 sm:grid-cols-2">
            <label class="block text-sm font-semibold">
              Jenis Kelamin
              <select v-model="form.jenisKelamin" class="field">
                <option value="">—</option>
                <option v-for="jk in referensi.jenisKelamin || ['Laki-laki', 'Perempuan']" :key="jk" :value="jk">{{ jk }}</option>
              </select>
            </label>

            <label class="block text-sm font-semibold">
              Angkatan
              <input v-model="form.angkatan" inputmode="numeric" maxlength="4" :placeholder="`contoh: ${tahunMaks - 2}`" class="field" />
            </label>
          </div>

          <div class="grid gap-4 sm:grid-cols-2">
            <label class="block text-sm font-semibold">
              Komisariat
              <input v-model="form.komisariat" list="opsi-komisariat" class="field" />
            </label>

            <label class="block text-sm font-semibold">
              Kampus
              <input v-model="form.kampus" list="opsi-kampus" class="field" />
            </label>
          </div>

          <div class="grid gap-4 sm:grid-cols-2">
            <label class="block text-sm font-semibold">
              Fakultas
              <input v-model="form.fakultas" list="opsi-fakultas" class="field" />
            </label>

            <label class="block text-sm font-semibold">
              Jurusan
              <input v-model="form.jurusan" class="field" />
            </label>
          </div>

          <datalist id="opsi-komisariat"><option v-for="v in referensi.komisariat || []" :key="v" :value="v" /></datalist>
          <datalist id="opsi-kampus"><option v-for="v in referensi.kampus || []" :key="v" :value="v" /></datalist>
          <datalist id="opsi-fakultas"><option v-for="v in referensi.fakultas || []" :key="v" :value="v" /></datalist>
          <datalist id="opsi-level"><option v-for="v in referensi.level || []" :key="v" :value="v" /></datalist>
          <datalist id="opsi-pembinaan"><option v-for="v in referensi.statusPembinaan || []" :key="v" :value="v" /></datalist>
        </section>

        <!-- 02 KADERISASI -->
        <section class="space-y-4">
          <h3 class="border-b border-slate-200 pb-2 text-sm font-extrabold text-[#075b34]">02 · Kaderisasi</h3>

          <div class="grid gap-4 sm:grid-cols-2">
            <label class="block text-sm font-semibold">
              Jenjang
              <select v-model="form.jenjang" class="field">
                <option value="">Belum diketahui</option>
                <option value="AB1">AB 1</option>
                <option value="AB2">AB 2</option>
                <option value="AB3">AB 3</option>
              </select>
            </label>

            <label class="block text-sm font-semibold">
              Level
              <input v-model="form.level" list="opsi-level" placeholder="Opsional, mis. Muda / Madya" class="field" />
            </label>
          </div>

          <div class="grid gap-4 sm:grid-cols-2">
            <label class="block text-sm font-semibold">
              Status Pembinaan
              <input v-model="form.statusPembinaan" list="opsi-pembinaan" placeholder="mis. Mentoring/Liqo" class="field" />
            </label>

            <label class="block text-sm font-semibold">
              Kemauan Berperan
              <input v-model="form.kemauanBerperan" class="field" />
            </label>
          </div>

          <label class="block text-sm font-semibold">
            Pemandu
            <select v-model="form.pemanduId" class="field">
              <option value="">Belum memiliki Pemandu</option>
              <option v-if="pemanduSaatIniTidakOperasional" :value="form.pemanduId">
                Pemandu saat ini (tidak operasional — perlu ditinjau)
              </option>
              <option v-for="p in pemanduOptions" :key="p.id" :value="p.id">
                {{ p.nama }} — {{ p.komisariat || '-' }} ({{ p.jumlahMentee }} mentee)
              </option>
            </select>
            <span class="mt-1 block text-xs font-normal text-slate-500">
              Untuk anggota kelompok MK Khos aktif, Pemandu diubah melalui menu MK Khos.
            </span>
          </label>

          <div class="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p class="text-sm font-bold text-slate-700">Peran Kaderisasi</p>

            <p class="mt-1 text-xs text-slate-500">
              Ditetapkan oleh pengelola. Minimal jenjang AB2; jenjang tidak otomatis memberi peran.
            </p>

            <div class="mt-3 flex flex-wrap gap-6 text-sm text-slate-800">
              <label :class="['flex items-center gap-2', !peranDiizinkan && 'opacity-50']">
                <input v-model="form.pemandu" type="checkbox" :disabled="!peranDiizinkan" class="accent-[#075b34]" />
                Pemandu
              </label>

              <label :class="['flex items-center gap-2', !peranDiizinkan && 'opacity-50']">
                <input v-model="form.instruktur" type="checkbox" :disabled="!peranDiizinkan" class="accent-[#075b34]" />
                Instruktur
              </label>
            </div>
          </div>
        </section>

        <!-- 03 KEANGGOTAAN -->
        <section class="space-y-4">
          <h3 class="border-b border-slate-200 pb-2 text-sm font-extrabold text-[#075b34]">03 · Keanggotaan</h3>

          <label class="block text-sm font-semibold">
            Status Keaktifan
            <select v-model="form.statusKader" class="field">
              <option v-for="s in referensi.statusKader || ['Aktif', 'Kurang Aktif', 'Tidak Aktif', 'Belum Diverifikasi']" :key="s" :value="s">
                {{ s }}
              </option>
            </select>
            <span class="mt-1 block text-xs font-normal text-slate-500">
              Mutasi dilakukan melalui tombol "Mutasi" di halaman detail kader.
            </span>
          </label>
        </section>

        <div v-if="error" role="alert" class="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">
          {{ error }}

          <button v-if="conflict" type="button" class="mt-2 block underline" @click="emit('reload')">
            Muat ulang data terbaru
          </button>
        </div>
      </form>

      <div class="flex shrink-0 justify-end gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
        <button type="button" class="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-100" @click="emit('close')">
          Batal
        </button>

        <button
          type="submit"
          form="form-kader"
          :disabled="saving"
          class="rounded-xl bg-[#075b34] px-5 py-3 text-sm font-bold text-white hover:bg-[#06472a] disabled:opacity-60"
        >
          {{ saving ? 'Menyimpan…' : isEdit ? 'Simpan Perubahan' : 'Tambah Kader' }}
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

/* Pastikan tema DaisyUI/global tidak membuat teks form putih di atas putih. */
.kader-form input:not([type='checkbox']),
.kader-form select {
  color: #0f172a !important;
  background-color: #ffffff !important;
  -webkit-text-fill-color: #0f172a;
  color-scheme: light;
}

.kader-form label {
  color: #334155;
}
</style>
