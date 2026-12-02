<script setup>
import { computed, ref, watch } from 'vue'

import { selesaiPengajuan, todayWib } from '@/api/pengajuan'
import { fetchAll } from '@/api/pemandu'

/**
 * Absen MK Klasikal (keputusan Product Owner):
 * - Menampilkan SELURUH kader AB 1 di database (operasional).
 * - Klik "Hadir" untuk yang datang; ada pencarian.
 * - "Validasi": yang tidak diklik Hadir tercatat Tidak Hadir.
 * - Hasil masuk ke riwayat MK Klasikal di profil kader, dan
 *   pengajuan berstatus Selesai (terkunci).
 */
const props = defineProps({
  open: Boolean,
  pengajuan: { type: Object, default: null },
})

const emit = defineEmits(['close', 'done'])

const kader = ref([])
const hadir = ref(new Set())
const cari = ref('')
const komisariat = ref('')
const hanyaHadir = ref(false)
const loading = ref(false)
const loadError = ref('')
const saving = ref(false)
const konfirmasi = ref(false)
const error = ref('')

watch(
  () => props.open,
  async (open) => {
    if (!open) return

    cari.value = ''

    komisariat.value = ''

    hanyaHadir.value = false

    konfirmasi.value = false

    error.value = ''

    // Peserta yang sudah ditandai hadir sebelumnya (jika ada) tetap tercentang.
    hadir.value = new Set((props.pengajuan?.peserta || []).filter((p) => p.hadir === true).map((p) => p.kaderId))

    loading.value = true

    loadError.value = ''

    try {
      kader.value = await fetchAll('/api/kader', { jenjang: 'AB1' })
    } catch (err) {
      loadError.value = err.message
    } finally {
      loading.value = false
    }
  },
  { immediate: true },
)

const daftarKomisariat = computed(() => [...new Set(kader.value.map((k) => k.komisariat).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id')))

const tampil = computed(() => {
  const q = cari.value.trim().toLowerCase()

  return kader.value.filter(
    (k) =>
      (!q || [k.nama, k.kampus, k.komisariat].some((v) => v?.toLowerCase().includes(q))) &&
      (!komisariat.value || k.komisariat === komisariat.value) &&
      (!hanyaHadir.value || hadir.value.has(k.id)),
  )
})

const jumlahHadir = computed(() => hadir.value.size)

const jumlahTidak = computed(() => kader.value.length - [...hadir.value].filter((id) => kader.value.some((k) => k.id === id)).length)

const bolehValidasi = computed(() => props.pengajuan && props.pengajuan.tanggal <= todayWib())

function toggle(id) {
  const next = new Set(hadir.value)

  if (next.has(id)) next.delete(id)
  else next.add(id)

  hadir.value = next
}

async function validasi() {
  saving.value = true

  error.value = ''

  try {
    const result = await selesaiPengajuan(props.pengajuan.id, { version: props.pengajuan.version, hadirIds: [...hadir.value] })

    emit('done', result.data, result.message)
  } catch (err) {
    error.value = err.message

    konfirmasi.value = false
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div v-if="open && pengajuan" class="fixed inset-0 z-110 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6" @click.self="emit('close')">
    <div role="dialog" aria-modal="true" class="flex h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
      <div class="shrink-0 bg-[#075b34] px-6 py-5 text-white">
        <div class="flex items-start justify-between gap-3">
          <div>
            <p class="text-xs font-semibold uppercase tracking-widest text-emerald-100">Absen MK Klasikal · {{ pengajuan.kode }}</p>
            <h2 class="mt-1 text-xl font-extrabold text-white">{{ pengajuan.namaKegiatan }}</h2>
            <p class="mt-1 text-xs text-green-100">{{ pengajuan.materi }} · {{ pengajuan.tanggal }}</p>
          </div>
          <button type="button" aria-label="Tutup" class="rounded-lg p-2 text-white hover:bg-white/15" @click="emit('close')">✕</button>
        </div>

        <div class="mt-4 grid grid-cols-3 gap-3 text-center">
          <div class="rounded-xl bg-white/10 p-2"><p class="text-[10px] font-bold text-green-100">KADER AB 1</p><p class="text-lg font-black">{{ kader.length }}</p></div>
          <div class="rounded-xl bg-white/10 p-2"><p class="text-[10px] font-bold text-green-100">HADIR</p><p class="text-lg font-black">{{ jumlahHadir }}</p></div>
          <div class="rounded-xl bg-white/10 p-2"><p class="text-[10px] font-bold text-green-100">TIDAK HADIR</p><p class="text-lg font-black">{{ jumlahTidak }}</p></div>
        </div>
      </div>

      <!-- FILTER -->
      <div class="absen-filter grid shrink-0 gap-2 border-b border-slate-100 px-6 py-4 sm:grid-cols-3">
        <input v-model="cari" placeholder="Cari nama, kampus, komisariat…" class="rounded-xl border border-slate-300 px-4 py-2.5 text-sm sm:col-span-2" />
        <select v-model="komisariat" class="rounded-xl border border-slate-300 px-3 py-2.5 text-sm">
          <option value="">Semua komisariat</option>
          <option v-for="k in daftarKomisariat" :key="k" :value="k">{{ k }}</option>
        </select>
        <label class="flex items-center gap-2 text-xs font-semibold text-slate-600 sm:col-span-3">
          <input v-model="hanyaHadir" type="checkbox" class="accent-[#075b34]" /> Tampilkan yang sudah ditandai hadir saja
        </label>
      </div>

      <!-- DAFTAR -->
      <div class="min-h-0 flex-1 overflow-y-auto">
        <p v-if="loading" class="p-8 text-center text-sm text-slate-400">Memuat daftar kader AB 1…</p>
        <p v-else-if="loadError" class="p-8 text-center text-sm text-red-600">{{ loadError }}</p>
        <p v-else-if="!tampil.length" class="p-8 text-center text-sm text-slate-400">Tidak ada kader sesuai pencarian.</p>

        <div v-else class="divide-y divide-slate-100">
          <div v-for="k in tampil" :key="k.id" class="flex items-center justify-between gap-3 px-6 py-3">
            <div class="min-w-0">
              <p class="truncate text-sm font-bold text-slate-800">{{ k.nama }}</p>
              <p class="truncate text-xs text-slate-500">{{ k.komisariat || '-' }} · {{ k.kampus || '-' }}</p>
            </div>

            <button
              type="button"
              :class="[
                'shrink-0 rounded-xl px-4 py-2 text-sm font-bold transition',
                hadir.has(k.id) ? 'bg-[#075b34] text-white' : 'border border-slate-300 text-slate-600 hover:bg-green-50',
              ]"
              @click="toggle(k.id)"
            >
              {{ hadir.has(k.id) ? '✓ Hadir' : 'Hadir' }}
            </button>
          </div>
        </div>
      </div>

      <!-- AKSI -->
      <div class="shrink-0 border-t border-slate-200 bg-slate-50 px-6 py-4">
        <p v-if="error" role="alert" class="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">{{ error }}</p>

        <div v-if="konfirmasi" class="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Validasi absen: <b>{{ jumlahHadir }} hadir</b>, <b>{{ jumlahTidak }} tidak hadir</b>. Setelah divalidasi, kegiatan berstatus
          Selesai dan absen tidak dapat diubah. Lanjutkan?
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3">
          <p v-if="!bolehValidasi" class="text-xs text-slate-500">Validasi dapat dilakukan pada/setelah tanggal kegiatan ({{ pengajuan.tanggal }}).</p>
          <span v-else></span>

          <div class="flex gap-2">
            <button type="button" class="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700" :disabled="saving" @click="konfirmasi ? (konfirmasi = false) : emit('close')">
              {{ konfirmasi ? 'Kembali' : 'Tutup' }}
            </button>

            <button
              v-if="!konfirmasi"
              type="button"
              :disabled="!bolehValidasi || loading"
              class="rounded-xl bg-[#075b34] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
              @click="konfirmasi = true"
            >
              Validasi Absen
            </button>

            <button v-else type="button" :disabled="saving" class="rounded-xl bg-[#075b34] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60" @click="validasi">
              {{ saving ? 'Menyimpan…' : 'Ya, Validasi' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.absen-filter input:not([type='checkbox']),
.absen-filter select {
  color: #0f172a !important;
  background-color: #ffffff !important;
  -webkit-text-fill-color: #0f172a;
}
</style>
