<script setup>
import { computed, ref, watch } from 'vue'

import { STATUS_PENGAJUAN, batalPengajuan, prosesPengajuan, todayWib } from '@/api/pengajuan'

/**
 * Detail pengajuan + aksi sesuai status & hak akses:
 * - Admin, status Diajukan: Setujui / Perlu Revisi / Tolak.
 * - Pengaju (Member komisariatnya) / Admin: Edit, Batalkan.
 * - Setelah disetujui: "Tinjau" membuka jendela absen (seluruh kader AB 1).
 */
const props = defineProps({
  open: Boolean,
  pengajuan: { type: Object, default: null },
  isAdmin: Boolean,
  canManage: Boolean,
})

const emit = defineEmits(['close', 'changed', 'edit', 'tinjau'])

const mode = ref('view') // view | proses | batal
const keputusan = ref('Disetujui')
const catatan = ref('')
const busy = ref(false)
const error = ref('')

watch(
  () => [props.open, props.pengajuan?.id, props.pengajuan?.version],
  () => {
    mode.value = 'view'

    catatan.value = ''

    error.value = ''
  },
  { immediate: true },
)

const p = computed(() => props.pengajuan)

const bisaProses = computed(() => props.isAdmin && p.value?.status === 'Diajukan')

// Setelah disetujui, hanya Admin yang dapat mengubah isi pengajuan.
const bisaEdit = computed(
  () => props.canManage && (['Diajukan', 'Perlu Revisi'].includes(p.value?.status) || (props.isAdmin && p.value?.status === 'Disetujui')),
)

const bisaBatal = computed(() => props.canManage && ['Diajukan', 'Perlu Revisi', 'Disetujui'].includes(p.value?.status))

const bisaTinjau = computed(() => props.canManage && p.value?.status === 'Disetujui')

const hadirList = computed(() => (p.value?.peserta || []).filter((k) => k.hadir === true))

const tidakHadir = computed(() => (p.value?.peserta || []).filter((k) => k.hadir === false).length)

const tanggalLewat = computed(() => p.value && p.value.tanggal <= todayWib())

async function run(action) {
  busy.value = true

  error.value = ''

  try {
    const result = await action()

    emit('changed', result.data, result.message)
  } catch (err) {
    error.value = err.message
  } finally {
    busy.value = false
  }
}

function kirimProses() {
  if (keputusan.value !== 'Disetujui' && !catatan.value.trim()) {
    error.value = 'Catatan wajib diisi untuk Perlu Revisi atau Ditolak.'

    return
  }

  run(() =>
    prosesPengajuan(p.value.id, { version: p.value.version, keputusan: keputusan.value, catatan: catatan.value.trim() || null }),
  )
}

function kirimBatal() {
  if (!catatan.value.trim()) {
    error.value = 'Alasan pembatalan wajib diisi.'

    return
  }

  run(() => batalPengajuan(p.value.id, { version: p.value.version, alasan: catatan.value.trim() }))
}

function formatTanggal(value) {
  if (!value) return '-'

  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}
</script>

<template>
  <div v-if="open && p" class="fixed inset-0 z-90 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6" @click.self="emit('close')">
    <div role="dialog" aria-modal="true" class="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
      <div class="shrink-0 bg-[#075b34] px-6 py-5 text-white">
        <div class="flex items-start justify-between gap-3">
          <div>
            <p class="text-xs font-semibold uppercase tracking-widest text-emerald-100">{{ p.kode }} · {{ p.komisariat }}</p>
            <h2 class="mt-1 text-xl font-extrabold text-white">{{ p.namaKegiatan }}</h2>
          </div>
          <button type="button" aria-label="Tutup" class="rounded-lg p-2 text-white hover:bg-white/15" @click="emit('close')">✕</button>
        </div>

        <span :class="['mt-3 inline-block rounded-full px-3 py-1 text-xs font-bold', STATUS_PENGAJUAN[p.status]?.cls]">
          {{ STATUS_PENGAJUAN[p.status]?.label || p.status }}
        </span>
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto px-6 py-6 text-sm text-slate-700">
        <div class="grid gap-4 sm:grid-cols-2">
          <div><p class="lbl">MATERI</p><p class="val">{{ p.materi }}</p></div>
          <div><p class="lbl">PELAKSANAAN</p><p class="val">{{ formatTanggal(p.tanggal) }}{{ p.waktu ? `, ${p.waktu}` : '' }}</p></div>
          <div><p class="lbl">TEMPAT</p><p class="val">{{ p.tempat || '-' }}</p></div>
          <div>
            <p class="lbl">PEMATERI</p>
            <p v-if="!p.pemateri" class="val text-amber-700">Belum ditentukan</p>
            <p v-else-if="p.pemateri.tipe === 'kader'" class="val">
              {{ p.pemateri.nama }} <span class="text-xs font-normal text-slate-500">(Pemandu)</span>
              <span v-if="!p.pemateri.operasional" class="block text-xs text-amber-700">Tidak lagi Pemandu operasional — perlu ditinjau</span>
            </p>
            <p v-else class="val">{{ p.pemateri.usulan }} <span class="text-xs font-normal text-amber-700">(usulan, dinilai Admin)</span></p>
          </div>
          <div><p class="lbl">DIAJUKAN OLEH</p><p class="val">{{ p.diajukanOleh?.namaAkun || '-' }}</p></div>
          <div v-if="p.diprosesOleh"><p class="lbl">DIPROSES OLEH</p><p class="val">{{ p.diprosesOleh.namaAkun }}</p></div>
        </div>

        <p v-if="p.catatanPengaju" class="mt-4 rounded-xl bg-slate-50 p-3"><b>Catatan pengaju:</b> {{ p.catatanPengaju }}</p>
        <p v-if="p.catatanVerifikator" class="mt-3 rounded-xl bg-orange-50 p-3 text-orange-900"><b>Catatan verifikator:</b> {{ p.catatanVerifikator }}</p>
        <p v-if="p.alasanBatal" class="mt-3 rounded-xl bg-gray-100 p-3"><b>Alasan dibatalkan:</b> {{ p.alasanBatal }}</p>

        <!-- HASIL ABSEN -->
        <div v-if="p.status === 'Selesai'" class="mt-6">
          <p class="lbl">HASIL ABSEN · {{ p.jumlahHadir }} HADIR · {{ tidakHadir }} TIDAK HADIR</p>

          <p v-if="!hadirList.length" class="mt-2 text-slate-400">Tidak ada kader yang hadir.</p>

          <div v-else class="mt-2 flex flex-wrap gap-2">
            <span v-for="k in hadirList" :key="k.kaderId" class="rounded-lg bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-800">
              {{ k.nama }} <span class="font-normal text-green-700/70">· {{ k.komisariat || '-' }}</span>
            </span>
          </div>
        </div>

        <p v-else-if="p.status === 'Disetujui'" class="mt-6 rounded-xl bg-green-50 p-3 text-green-900">
          Kegiatan sudah disetujui. Setelah kegiatan berlangsung, klik <b>Tinjau</b> untuk mengisi absen seluruh kader AB 1.
          <span v-if="!tanggalLewat" class="block text-xs">Absen dapat divalidasi mulai {{ formatTanggal(p.tanggal) }}.</span>
        </p>

        <!-- FORM AKSI -->
        <div v-if="mode === 'proses'" class="mt-6 rounded-xl border border-slate-200 p-4">
          <p class="font-bold text-slate-800">Proses pengajuan</p>
          <div class="mt-3 flex flex-wrap gap-4">
            <label v-for="k in ['Disetujui', 'Perlu Revisi', 'Ditolak']" :key="k" class="flex items-center gap-2">
              <input v-model="keputusan" type="radio" :value="k" class="accent-[#075b34]" /> {{ k === 'Disetujui' ? 'Setujui' : k === 'Ditolak' ? 'Tolak' : k }}
            </label>
          </div>
          <textarea v-model="catatan" rows="2" :placeholder="keputusan === 'Disetujui' ? 'Catatan (opsional)' : 'Catatan wajib: apa yang perlu diperbaiki / alasan'" class="ta"></textarea>
        </div>

        <div v-if="mode === 'batal'" class="mt-6 rounded-xl border border-slate-200 p-4">
          <p class="font-bold text-slate-800">Batalkan pengajuan</p>
          <textarea v-model="catatan" rows="2" placeholder="Alasan pembatalan (wajib)" class="ta"></textarea>
        </div>

        <p v-if="error" role="alert" class="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 font-semibold text-red-700">{{ error }}</p>
      </div>

      <!-- TOMBOL -->
      <div class="flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4">
        <template v-if="mode === 'view'">
          <button v-if="bisaBatal" class="btn-ghost text-red-700" @click="mode = 'batal'">Batalkan</button>
          <button v-if="bisaEdit" class="btn-ghost" @click="emit('edit', p)">{{ p.status === 'Perlu Revisi' && !isAdmin ? 'Revisi' : 'Edit' }}</button>
          <button v-if="bisaTinjau" class="btn-primary" @click="emit('tinjau', p)">Tinjau &amp; Absen</button>
          <button v-if="bisaProses" class="btn-primary" @click="mode = 'proses'">Proses Pengajuan</button>
        </template>

        <template v-else>
          <button class="btn-ghost" :disabled="busy" @click="mode = 'view'">Kembali</button>
          <button v-if="mode === 'proses'" class="btn-primary" :disabled="busy" @click="kirimProses">{{ busy ? 'Menyimpan…' : 'Simpan Keputusan' }}</button>
          <button v-if="mode === 'batal'" class="btn-primary bg-red-700!" :disabled="busy" @click="kirimBatal">{{ busy ? 'Memproses…' : 'Batalkan Pengajuan' }}</button>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
@reference "../../assets/main.css";

.lbl {
  @apply text-[10px] font-bold tracking-wide text-slate-400;
}

.val {
  @apply mt-1 font-bold text-slate-800;
}

.ta {
  @apply mt-3 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 focus:border-[#075b34] focus:outline-none;
}

.btn-ghost {
  @apply rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40;
}

.btn-primary {
  @apply rounded-xl bg-[#075b34] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#06472a] disabled:opacity-60;
}
</style>
