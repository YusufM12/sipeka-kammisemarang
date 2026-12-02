<script setup>
import { computed, ref, watch } from 'vue'

import { METODE_PERTEMUAN, STATUS_ABSENSI, createPertemuan, listMateriMk, updatePertemuan } from '@/api/khos'
import { todayWib } from '@/api/pengajuan'

/**
 * Catat / ubah pertemuan MK Khos beserta absensinya.
 * - Baru: absensi wajib untuk anggota aktif (bukan Mutasi) yang SUDAH masuk
 *   pada tanggal pertemuan (pertemuan lampau boleh dicatat).
 * - Edit: absensi hanya untuk kader yang tercatat di pertemuan itu.
 * Admin & Member (semua kelompok).
 */
const props = defineProps({
  open: Boolean,
  kelompok: { type: Object, default: null },
  pertemuan: { type: Object, default: null },
})

const emit = defineEmits(['close', 'saved'])

const LAINNYA = '__lainnya'

const form = ref({})
const absensi = ref({})
const materiOptions = ref([])
const saving = ref(false)
const error = ref('')

const isEdit = computed(() => Boolean(props.pertemuan))

const today = todayWib()

const namaAnggota = computed(() => new Map((props.kelompok?.anggota || []).map((a) => [a.kaderId, a])))

const peserta = computed(() => {
  const ids = isEdit.value
    ? Object.keys(props.pertemuan.absensi || {})
    : (props.kelompok?.anggota || [])
        .filter((a) => a.aktif && a.statusKader !== 'Mutasi' && (!form.value.tanggal || a.tanggalMasuk <= form.value.tanggal))
        .map((a) => a.kaderId)

  return ids
    .map((id) => ({ kaderId: id, nama: namaAnggota.value.get(id)?.nama || id, jenjang: namaAnggota.value.get(id)?.jenjang }))
    .sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
})

const rekap = computed(() => Object.fromEntries(STATUS_ABSENSI.map((s) => [s, Object.values(absensi.value).filter((v) => v === s).length])))

const belumDiisi = computed(() => peserta.value.filter((p) => !absensi.value[p.kaderId]).length)

watch(
  () => props.open,
  async (open) => {
    if (!open) return

    const p = props.pertemuan

    form.value = {
      tanggal: p?.tanggal || today,
      materiPilihan: p ? (p.materi.lainnya ? LAINNYA : p.materi.id) : '',
      materiLain: p?.materi.lainnya ? p.materi.nama : '',
      metode: p?.metode || 'Offline',
      catatan: p?.catatan || '',
    }

    absensi.value = p ? { ...p.absensi } : {}

    error.value = ''

    try {
      const result = await listMateriMk()

      const list = result.data.map((m) => ({ id: m.id, nama: m.nama }))

      // Materi lama yang sudah dinonaktifkan tetap dapat ditampilkan saat edit.
      if (p?.materi.id && !list.some((m) => m.id === p.materi.id)) list.push({ id: p.materi.id, nama: `${p.materi.nama} (nonaktif)` })

      materiOptions.value = list
    } catch (err) {
      error.value = `Daftar materi gagal dimuat: ${err.message}`
    }
  },
)

function semua(status) {
  absensi.value = Object.fromEntries(peserta.value.map((p) => [p.kaderId, status]))
}

const WARNA = {
  Hadir: 'border-green-300 bg-green-50 text-green-700',
  Izin: 'border-blue-300 bg-blue-50 text-blue-700',
  Sakit: 'border-amber-300 bg-amber-50 text-amber-700',
  Alpa: 'border-red-300 bg-red-50 text-red-600',
}

function validate() {
  const f = form.value

  if (!f.tanggal) return 'Tanggal pertemuan wajib diisi.'

  if (f.tanggal > today) return 'Tanggal pertemuan tidak boleh di masa depan.'

  if (f.tanggal < props.kelompok.tanggalMulai) return 'Tanggal pertemuan tidak boleh sebelum tanggal mulai kelompok.'

  if (!f.materiPilihan) return 'Materi wajib dipilih.'

  if (f.materiPilihan === LAINNYA && !f.materiLain.trim()) return 'Tuliskan nama materi lainnya.'

  if (belumDiisi.value) return `Absensi belum lengkap: ${belumDiisi.value} anggota belum diisi.`

  return ''
}

async function submit() {
  error.value = validate()

  if (error.value) return

  const f = form.value

  const payload = {
    tanggal: f.tanggal,
    ...(f.materiPilihan === LAINNYA ? { materiLainnya: f.materiLain.trim() } : { materiId: f.materiPilihan }),
    metode: f.metode,
    catatan: f.catatan.trim() || null,
    absensi: Object.fromEntries(peserta.value.map((p) => [p.kaderId, absensi.value[p.kaderId]])),
  }

  saving.value = true

  try {
    const result = isEdit.value
      ? await updatePertemuan(props.pertemuan.id, { version: props.pertemuan.version, ...payload })
      : await createPertemuan(props.kelompok.id, payload)

    emit('saved', result.data, result.message)
  } catch (err) {
    error.value = err.message
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div v-if="open && kelompok" class="fixed inset-0 z-90 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6" @click.self="emit('close')">
    <div role="dialog" aria-modal="true" class="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
      <div class="shrink-0 bg-[#075b34] px-6 py-5 text-white">
        <div class="flex items-start justify-between gap-3">
          <div>
            <p class="text-xs font-semibold uppercase tracking-widest text-emerald-100">MK Khos · {{ kelompok.nama }}</p>
            <h2 class="mt-1 text-xl font-extrabold text-white">{{ isEdit ? 'Ubah Pertemuan' : 'Catat Pertemuan' }}</h2>
          </div>
          <button type="button" aria-label="Tutup" class="rounded-lg p-2 text-white hover:bg-white/15" @click="emit('close')">✕</button>
        </div>
      </div>

      <div class="pertemuan-form min-h-0 flex-1 overflow-y-auto px-6 py-6 text-sm text-slate-700">
        <div class="grid gap-4 sm:grid-cols-2">
          <label>
            <span class="lbl">Tanggal *</span>
            <input v-model="form.tanggal" type="date" :min="kelompok.tanggalMulai" :max="today" class="inp" />
          </label>

          <label>
            <span class="lbl">Metode *</span>
            <select v-model="form.metode" class="inp">
              <option v-for="m in METODE_PERTEMUAN" :key="m" :value="m">{{ m }}</option>
            </select>
          </label>

          <label class="sm:col-span-2">
            <span class="lbl">Materi *</span>
            <select v-model="form.materiPilihan" class="inp">
              <option value="" disabled>Pilih materi</option>
              <option v-for="m in materiOptions" :key="m.id" :value="m.id">{{ m.nama }}</option>
              <option :value="LAINNYA">Lainnya…</option>
            </select>
          </label>

          <label v-if="form.materiPilihan === LAINNYA" class="sm:col-span-2">
            <span class="lbl">Nama materi lainnya *</span>
            <input v-model="form.materiLain" maxlength="200" class="inp" />
          </label>
        </div>

        <!-- ABSENSI -->
        <div class="mt-6 border-t border-slate-100 pt-5">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p class="font-bold text-slate-800">Absensi ({{ peserta.length }} anggota)</p>
              <p class="mt-1 text-xs text-slate-500">
                {{ rekap.Hadir }} hadir · {{ rekap.Izin }} izin · {{ rekap.Sakit }} sakit · {{ rekap.Alpa }} alpa
                <span v-if="belumDiisi" class="font-semibold text-amber-700"> · {{ belumDiisi }} belum diisi</span>
              </p>
            </div>
            <button type="button" class="rounded-lg border border-green-200 px-3 py-1.5 text-xs font-bold text-[#075b34] hover:bg-green-50" @click="semua('Hadir')">
              Tandai semua Hadir
            </button>
          </div>

          <p v-if="!peserta.length" class="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
            Belum ada anggota aktif. Tambahkan anggota lebih dulu melalui Kelola Anggota.
          </p>

          <div v-else class="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200">
            <div v-for="p in peserta" :key="p.kaderId" class="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p class="min-w-0 truncate font-semibold text-slate-800">
                {{ p.nama }} <span class="text-xs font-normal text-slate-400">{{ p.jenjang || '' }}</span>
              </p>
              <div class="grid shrink-0 grid-cols-4 gap-1.5">
                <button
                  v-for="s in STATUS_ABSENSI"
                  :key="s"
                  type="button"
                  :class="['rounded-lg border px-2.5 py-1.5 text-xs font-bold transition', absensi[p.kaderId] === s ? WARNA[s] : 'border-slate-200 text-slate-400 hover:bg-slate-50']"
                  @click="absensi = { ...absensi, [p.kaderId]: s }"
                >
                  {{ s }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <label class="mt-6 block">
          <span class="lbl">Catatan pertemuan</span>
          <textarea v-model="form.catatan" rows="3" maxlength="3000" placeholder="Pembahasan, kondisi kelompok, tindak lanjut…" class="inp"></textarea>
        </label>

        <p v-if="error" role="alert" class="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 font-semibold text-red-700">{{ error }}</p>
      </div>

      <div class="flex shrink-0 justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4">
        <button class="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700" :disabled="saving" @click="emit('close')">Batal</button>
        <button class="rounded-xl bg-[#075b34] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60" :disabled="saving || !peserta.length" @click="submit">
          {{ saving ? 'Menyimpan…' : 'Simpan Pertemuan' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
@reference "../../assets/main.css";

.lbl {
  @apply text-xs font-bold text-slate-500;
}

.inp {
  @apply mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 focus:border-[#075b34] focus:outline-none;
}
</style>
