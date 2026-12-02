<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import {
  STATUS_ABSENSI,
  alasanTindakLanjut,
  createPerkembangan,
  formatJenjang,
  formatTanggal,
  getKhos,
  selesaiKhos,
  updatePerkembangan,
} from '@/api/khos'
import { getReferensi } from '@/api/kader'
import { todayWib } from '@/api/pengajuan'
import AnggotaModal from '@/components/khos/AnggotaModal.vue'
import KhosFormModal from '@/components/khos/KhosFormModal.vue'
import PertemuanModal from '@/components/khos/PertemuanModal.vue'
import { useToast } from '@/composables/useToast'
import { useAuthStore } from '@/stores/auth'

/*
|--------------------------------------------------------------------------
| DETAIL KELOMPOK MK KHOS
|--------------------------------------------------------------------------
| Admin: edit kelompok, kelola anggota & Pemandu, selesaikan kelompok.
| Semua akun (Admin & Member): catat pertemuan, absensi & perkembangan.
| Kelompok boleh >1 komisariat (migration 0008).
*/

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToast()

const today = todayWib()

const k = ref(null)
const loading = ref(false)
const loadError = ref(null)
const activeTab = ref('anggota')
const komisariatOptions = ref([])

const showForm = ref(false)
const showAnggota = ref(false)
const showPertemuan = ref(false)
const editPertemuan = ref(null)
const showSelesai = ref(false)
const selesaiForm = ref({ alasan: '', tanggal: today })
const busy = ref(false)
const actionError = ref('')

const perkForm = ref({ kaderId: '', tanggal: today, catatan: '' })
const perkEdit = ref(null)

async function load() {
  loading.value = true

  loadError.value = null

  try {
    k.value = (await getKhos(route.params.id)).data
  } catch (err) {
    loadError.value = err

    k.value = null
  } finally {
    loading.value = false
  }
}

watch(() => route.params.id, load, { immediate: true })

getReferensi()
  .then((r) => (komisariatOptions.value = r.data.komisariat))
  .catch(() => {})

const aktifStatus = computed(() => k.value?.status === 'Aktif')

// Revisi Tahap 4: semua akun (Admin & Member, termasuk akun Pemandu) mencatat
// pertemuan, absensi & perkembangan untuk kelompok mana pun (boleh lintas komisariat).
const canRecord = computed(() => Boolean(k.value && auth.user))

const bisaCatat = computed(() => aktifStatus.value && canRecord.value)

const bisaKelola = computed(() => aktifStatus.value && auth.isAdmin)

const tindakLanjut = computed(() =>
  k.value ? alasanTindakLanjut({ ...k.value, jumlahAnggota: k.value.anggota.filter((a) => a.aktif).length }, today) : [],
)

const anggotaAktif = computed(() => (k.value?.anggota || []).filter((a) => a.aktif))

const komisariatAnggota = computed(() => [...new Set(anggotaAktif.value.map((a) => a.komisariat).filter(Boolean))])

const anggotaKeluar = computed(() => (k.value?.anggota || []).filter((a) => !a.aktif))

// Rekap kehadiran per anggota dari seluruh pertemuan kelompok.
function kehadiran(kaderId) {
  const r = Object.fromEntries(STATUS_ABSENSI.map((s) => [s, 0]))

  let total = 0

  for (const p of k.value?.pertemuan || []) {
    const s = p.absensi[kaderId]

    if (s) {
      r[s]++

      total++
    }
  }

  return { ...r, total }
}

const pertemuanList = computed(() => {
  const list = k.value?.pertemuan || []

  return list.map((p, i) => ({ ...p, nomor: list.length - i, total: Object.keys(p.absensi).length }))
})

const tabs = computed(() => [
  { id: 'anggota', label: `Anggota (${anggotaAktif.value.length})` },
  { id: 'pertemuan', label: `Pertemuan (${k.value?.pertemuan.length || 0})` },
  ...(k.value?.perkembangan ? [{ id: 'perkembangan', label: `Perkembangan (${k.value.perkembangan.length})` }] : []),
])

function applyResult(data, message) {
  k.value = data

  toast.success(message || 'Tersimpan.')
}

function onModalSaved(data, message) {
  showForm.value = false

  showAnggota.value = false

  applyResult(data, message)
}

async function handleConflict(err) {
  if (err.isConflict) {
    toast.error(err.message)

    await load()

    return true
  }

  return false
}

function bukaPertemuan(p = null) {
  editPertemuan.value = p

  showPertemuan.value = true
}

function onPertemuanSaved(data, message) {
  showPertemuan.value = false

  applyResult(data, message)

  activeTab.value = 'pertemuan'
}

async function kirimSelesai() {
  if (!selesaiForm.value.alasan.trim()) {
    actionError.value = 'Alasan wajib diisi.'

    return
  }

  busy.value = true

  actionError.value = ''

  try {
    const result = await selesaiKhos(k.value.id, {
      version: k.value.version,
      alasan: selesaiForm.value.alasan.trim(),
      tanggalSelesai: selesaiForm.value.tanggal,
    })

    showSelesai.value = false

    applyResult(result.data, result.message)
  } catch (err) {
    if (!(await handleConflict(err))) actionError.value = err.message
  } finally {
    busy.value = false
  }
}

async function simpanPerkembangan() {
  const f = perkForm.value

  if (!f.kaderId || !f.tanggal || !f.catatan.trim()) {
    actionError.value = 'Anggota, tanggal, dan catatan wajib diisi.'

    return
  }

  busy.value = true

  actionError.value = ''

  try {
    const result = await createPerkembangan(k.value.id, { kaderId: f.kaderId, tanggal: f.tanggal, catatan: f.catatan.trim() })

    perkForm.value = { kaderId: '', tanggal: today, catatan: '' }

    applyResult(result.data, result.message)
  } catch (err) {
    actionError.value = err.message
  } finally {
    busy.value = false
  }
}

async function simpanEditPerkembangan() {
  const e = perkEdit.value

  if (!e.catatan.trim()) {
    actionError.value = 'Catatan wajib diisi.'

    return
  }

  busy.value = true

  actionError.value = ''

  try {
    const result = await updatePerkembangan(e.id, { version: e.version, tanggal: e.tanggal, catatan: e.catatan.trim() })

    perkEdit.value = null

    applyResult(result.data, result.message)
  } catch (err) {
    if (!(await handleConflict(err))) actionError.value = err.message
  } finally {
    busy.value = false
  }
}

const WARNA_ABSEN = {
  Hadir: 'text-green-700',
  Izin: 'text-blue-700',
  Sakit: 'text-amber-700',
  Alpa: 'text-red-600',
}
</script>

<template>
  <div class="mx-auto max-w-7xl">
    <button class="mb-5 text-sm font-semibold text-gray-500 transition hover:text-[#075b34]" @click="router.push('/mk-khos')">← Kembali ke MK Khos</button>

    <div v-if="loading && !k" class="rounded-3xl border border-gray-100 bg-white p-10 text-center text-sm text-gray-400">Memuat kelompok…</div>

    <section v-else-if="loadError" class="rounded-3xl border border-gray-100 bg-white p-10 text-center shadow-sm">
      <h1 class="text-xl font-black text-gray-800">{{ loadError.isNotFound ? 'Kelompok tidak ditemukan' : 'Gagal memuat kelompok' }}</h1>
      <p class="mt-2 text-sm text-gray-400">{{ loadError.message }}</p>
      <button v-if="!loadError.isNotFound" class="mt-6 rounded-xl bg-[#075b34] px-5 py-3 text-sm font-bold text-white" @click="load">Coba lagi</button>
    </section>

    <template v-else-if="k">
      <!-- HEADER -->
      <section class="rounded-3xl bg-[#075b34] p-6 text-white shadow-sm sm:p-8">
        <div class="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div>
            <div class="flex flex-wrap gap-2">
              <span class="rounded-full bg-white/15 px-3 py-1 text-xs font-bold">{{ k.jenjang ? formatJenjang(k.jenjang) : 'Campuran' }}</span>
              <span :class="['rounded-full px-3 py-1 text-xs font-bold', aktifStatus ? 'bg-green-400/20' : 'bg-white/10 text-green-100']">● {{ k.status }}</span>
            </div>
            <h1 class="mt-4 text-2xl font-black sm:text-3xl">{{ k.nama }}</h1>
            <p class="mt-2 text-sm text-green-100">{{ k.komisariat }}<template v-if="komisariatAnggota.length > 1"> · anggota dari {{ komisariatAnggota.length }} komisariat</template></p>
          </div>

          <div v-if="bisaKelola" class="flex flex-wrap gap-2">
            <button class="rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#075b34] hover:bg-green-50" @click="showForm = true">Edit Kelompok</button>
            <button class="rounded-xl border border-white/40 px-4 py-2.5 text-sm font-bold text-white hover:bg-white/10" @click="(selesaiForm = { alasan: '', tanggal: today }), (actionError = ''), (showSelesai = true)">
              Selesaikan
            </button>
          </div>
        </div>
      </section>

      <div v-if="tindakLanjut.length" class="mt-4 flex flex-wrap gap-2 rounded-2xl border border-red-100 bg-red-50 p-4">
        <span class="text-sm font-bold text-[#d8232a]">Perlu tindak lanjut:</span>
        <span v-for="a in tindakLanjut" :key="a" class="rounded-lg bg-white px-2 py-0.5 text-xs font-bold text-[#d8232a]">{{ a }}</span>
      </div>

      <div v-if="!aktifStatus" class="mt-4 rounded-2xl border border-gray-200 bg-gray-50 p-4 text-sm text-gray-600">
        Kelompok selesai pada <b>{{ formatTanggal(k.tanggalSelesai) }}</b>. Alasan: {{ k.alasanSelesai || '-' }}. Data hanya dapat dibaca.
      </div>

      <!-- INFO -->
      <section class="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div class="info">
          <p class="info-lbl">PEMANDU</p>
          <RouterLink :to="`/pemandu/${k.pemandu.kaderId}`" class="mt-2 block font-black text-gray-800 hover:text-[#075b34]">{{ k.pemandu.nama || '-' }}</RouterLink>
          <p v-if="!k.pemandu.operasional" class="mt-1 text-xs font-semibold text-amber-700">Tidak lagi Pemandu operasional — perlu diganti</p>
        </div>
        <div class="info">
          <p class="info-lbl">ANGGOTA AKTIF</p>
          <p class="mt-2 text-2xl font-black text-[#075b34]">{{ anggotaAktif.length }}</p>
        </div>
        <div class="info">
          <p class="info-lbl">PERTEMUAN</p>
          <p class="mt-2 text-2xl font-black text-[#075b34]">{{ k.pertemuan.length }}</p>
          <p class="text-xs text-gray-400">Terakhir: {{ k.pertemuanTerakhir ? formatTanggal(k.pertemuanTerakhir, 'short') : 'belum ada' }}</p>
        </div>
        <div class="info">
          <p class="info-lbl">MULAI</p>
          <p class="mt-2 font-black text-gray-800">{{ formatTanggal(k.tanggalMulai) }}</p>
        </div>
      </section>

      <p v-if="k.catatan" class="mt-4 rounded-2xl border border-gray-100 bg-white p-4 text-sm text-gray-600"><b>Catatan:</b> {{ k.catatan }}</p>

      <!-- CONTENT -->
      <section class="mt-5 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
        <div class="flex overflow-x-auto border-b border-gray-100 px-5">
          <button
            v-for="tab in tabs"
            :key="tab.id"
            :class="['whitespace-nowrap border-b-2 px-4 py-4 text-sm font-bold transition', activeTab === tab.id ? 'border-[#075b34] text-[#075b34]' : 'border-transparent text-gray-400 hover:text-gray-700']"
            @click="(activeTab = tab.id), (actionError = '')"
          >
            {{ tab.label }}
          </button>
        </div>

        <!-- ANGGOTA -->
        <div v-if="activeTab === 'anggota'" class="p-6">
          <div class="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 class="font-black text-gray-800">Anggota Kelompok</h2>
              <p class="mt-1 text-xs text-gray-400">Kehadiran dihitung dari seluruh pertemuan kelompok ini.</p>
            </div>
            <button v-if="bisaKelola" class="rounded-xl border border-green-200 px-4 py-2 text-xs font-bold text-[#075b34] hover:bg-green-50" @click="showAnggota = true">
              Kelola Anggota
            </button>
          </div>

          <div class="divide-y divide-gray-100">
            <div v-for="a in anggotaAktif" :key="a.kaderId" class="flex items-center gap-4 py-3">
              <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green-50 font-black text-[#075b34]">{{ (a.nama || '?').charAt(0) }}</div>
              <div class="min-w-0 flex-1">
                <RouterLink :to="`/kader/${a.kaderId}`" class="block truncate text-sm font-bold text-gray-800 hover:text-[#075b34]">{{ a.nama }}</RouterLink>
                <p class="mt-0.5 text-xs text-gray-400">
                  {{ formatJenjang(a.jenjang) }} · {{ a.komisariat || '-' }} · masuk {{ formatTanggal(a.tanggalMasuk, 'short') }}
                  <span v-if="a.statusKader === 'Mutasi'" class="font-semibold text-amber-700"> · Mutasi (tidak diabsen)</span>
                </p>
              </div>
              <div class="text-right">
                <p class="text-sm font-black text-[#075b34]">{{ kehadiran(a.kaderId).Hadir }}/{{ kehadiran(a.kaderId).total }}</p>
                <p class="text-[11px] text-gray-400">
                  hadir<template v-if="kehadiran(a.kaderId).Alpa"> · <span class="text-red-600">{{ kehadiran(a.kaderId).Alpa }} alpa</span></template>
                </p>
              </div>
            </div>

            <p v-if="!anggotaAktif.length" class="py-10 text-center text-sm text-gray-400">Belum ada anggota aktif.</p>
          </div>

          <details v-if="anggotaKeluar.length" class="mt-5 rounded-xl border border-gray-100 p-4">
            <summary class="cursor-pointer text-sm font-bold text-gray-600">Riwayat anggota keluar ({{ anggotaKeluar.length }})</summary>
            <div class="mt-3 divide-y divide-gray-100 text-sm">
              <div v-for="a in anggotaKeluar" :key="`${a.kaderId}-${a.tanggalMasuk}`" class="py-2">
                <span class="font-semibold text-gray-700">{{ a.nama }}</span>
                <span class="text-xs text-gray-400"> · {{ formatTanggal(a.tanggalMasuk, 'short') }} – {{ formatTanggal(a.tanggalKeluar, 'short') }}</span>
                <p v-if="a.alasanKeluar" class="text-xs text-gray-500">{{ a.alasanKeluar }}</p>
              </div>
            </div>
          </details>
        </div>

        <!-- PERTEMUAN -->
        <div v-if="activeTab === 'pertemuan'" class="p-6">
          <div class="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 class="font-black text-gray-800">Riwayat Pertemuan</h2>
              <p class="mt-1 text-xs text-gray-400">Pertemuan MK Khos beserta absensinya.</p>
            </div>
            <button v-if="bisaCatat" class="rounded-xl bg-[#075b34] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#064b2c]" @click="bukaPertemuan()">
              + Catat Pertemuan
            </button>
          </div>

          <div class="space-y-3">
            <details v-for="p in pertemuanList" :key="p.id" class="rounded-xl border border-gray-100">
              <summary class="flex cursor-pointer list-none flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green-50 font-black text-[#075b34]">{{ p.nomor }}</div>
                <div class="min-w-0 flex-1">
                  <p class="font-bold text-gray-800">
                    {{ p.materi.nama }} <span v-if="p.materi.lainnya" class="text-xs font-normal text-gray-400">(lainnya)</span>
                  </p>
                  <p class="mt-0.5 text-xs text-gray-400">{{ formatTanggal(p.tanggal) }} · {{ p.metode }}{{ p.dicatatOleh ? ` · dicatat ${p.dicatatOleh}` : '' }}</p>
                </div>
                <p class="text-xs font-semibold text-gray-500">
                  <span class="text-green-700">{{ p.rekap.hadir }} hadir</span> · {{ p.rekap.izin }} izin · {{ p.rekap.sakit }} sakit ·
                  <span class="text-red-600">{{ p.rekap.alpa }} alpa</span>
                </p>
              </summary>

              <div class="border-t border-gray-100 p-4 text-sm">
                <p v-if="p.catatan" class="mb-3 rounded-lg bg-gray-50 p-3 text-gray-600">{{ p.catatan }}</p>
                <div class="grid gap-1 sm:grid-cols-2">
                  <p v-for="(status, kaderId) in p.absensi" :key="kaderId" class="flex justify-between gap-3 rounded-lg px-2 py-1 odd:bg-gray-50">
                    <span class="truncate text-gray-700">{{ k.anggota.find((a) => a.kaderId === kaderId)?.nama || kaderId }}</span>
                    <span :class="['font-bold', WARNA_ABSEN[status]]">{{ status }}</span>
                  </p>
                </div>
                <button v-if="bisaCatat" class="mt-3 rounded-lg border border-green-200 px-3 py-1.5 text-xs font-bold text-[#075b34] hover:bg-green-50" @click="bukaPertemuan(p)">
                  Ubah pertemuan / absensi
                </button>
              </div>
            </details>

            <div v-if="!pertemuanList.length" class="rounded-2xl border border-dashed border-gray-200 p-10 text-center">
              <p class="font-bold text-gray-500">Belum ada pertemuan</p>
              <p v-if="bisaCatat" class="mt-1 text-xs text-gray-400">Catat pertemuan pertama kelompok ini.</p>
            </div>
          </div>
        </div>

        <!-- PERKEMBANGAN -->
        <div v-if="activeTab === 'perkembangan' && k.perkembangan" class="p-6">
          <h2 class="font-black text-gray-800">Catatan Perkembangan</h2>
          <p class="mt-1 text-xs text-gray-400">Catatan perkembangan tiap anggota kelompok.</p>

          <div v-if="bisaCatat" class="perk-form mt-4 grid gap-3 rounded-xl border border-gray-100 bg-gray-50 p-4 sm:grid-cols-3">
            <select v-model="perkForm.kaderId" class="perk-inp">
              <option value="" disabled>Pilih anggota</option>
              <option v-for="a in anggotaAktif" :key="a.kaderId" :value="a.kaderId">{{ a.nama }}</option>
            </select>
            <input v-model="perkForm.tanggal" type="date" :max="today" class="perk-inp" />
            <textarea v-model="perkForm.catatan" rows="2" maxlength="5000" placeholder="Catatan perkembangan…" class="perk-inp sm:col-span-3"></textarea>
            <div class="sm:col-span-3 sm:text-right">
              <button class="rounded-xl bg-[#075b34] px-4 py-2 text-xs font-bold text-white disabled:opacity-60" :disabled="busy" @click="simpanPerkembangan">
                {{ busy ? 'Menyimpan…' : 'Simpan Catatan' }}
              </button>
            </div>
          </div>

          <p v-if="actionError && !showSelesai" role="alert" class="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">{{ actionError }}</p>

          <div class="mt-4 space-y-3">
            <article v-for="e in k.perkembangan" :key="e.id" class="rounded-xl border border-gray-100 p-4 text-sm">
              <template v-if="perkEdit?.id === e.id">
                <div class="perk-form grid gap-2">
                  <input v-model="perkEdit.tanggal" type="date" :max="today" class="perk-inp" />
                  <textarea v-model="perkEdit.catatan" rows="3" maxlength="5000" class="perk-inp"></textarea>
                  <div class="flex justify-end gap-2">
                    <button class="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-bold text-gray-600" :disabled="busy" @click="perkEdit = null">Batal</button>
                    <button class="rounded-lg bg-[#075b34] px-3 py-1.5 text-xs font-bold text-white" :disabled="busy" @click="simpanEditPerkembangan">Simpan</button>
                  </div>
                </div>
              </template>

              <template v-else>
                <div class="flex items-start justify-between gap-3">
                  <p class="font-bold text-gray-800">
                    {{ e.nama }} <span class="text-xs font-normal text-gray-400">· {{ formatTanggal(e.tanggal) }}{{ e.dicatatOleh ? ` · ${e.dicatatOleh}` : '' }}</span>
                  </p>
                  <button v-if="bisaCatat" class="text-xs font-bold text-[#075b34] hover:underline" @click="perkEdit = { ...e }">Ubah</button>
                </div>
                <p class="mt-2 whitespace-pre-line text-gray-600">{{ e.catatan }}</p>
              </template>
            </article>

            <p v-if="!k.perkembangan.length" class="py-8 text-center text-sm text-gray-400">Belum ada catatan perkembangan.</p>
          </div>
        </div>
      </section>

      <!-- MODALS -->
      <KhosFormModal :open="showForm" :kelompok="k" :komisariat-options="komisariatOptions" @close="showForm = false" @saved="onModalSaved" />

      <AnggotaModal :open="showAnggota" :kelompok="k" @close="showAnggota = false" @saved="onModalSaved" />

      <PertemuanModal :open="showPertemuan" :kelompok="k" :pertemuan="editPertemuan" @close="showPertemuan = false" @saved="onPertemuanSaved" />

      <div v-if="showSelesai" class="fixed inset-0 z-90 flex items-center justify-center bg-slate-950/60 p-4" @click.self="showSelesai = false">
        <div role="dialog" aria-modal="true" class="selesai-form w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
          <h2 class="text-lg font-black text-gray-800">Selesaikan kelompok?</h2>
          <p class="mt-1 text-sm text-gray-500">
            Kelompok menjadi Selesai dan terkunci (hanya baca). Riwayat pertemuan dan kehadiran tetap tersimpan di profil kader.
          </p>

          <label class="mt-4 block text-xs font-bold text-gray-500">
            Tanggal selesai
            <input v-model="selesaiForm.tanggal" type="date" :min="k.tanggalMulai" :max="today" class="perk-inp mt-1.5 w-full" />
          </label>

          <label class="mt-3 block text-xs font-bold text-gray-500">
            Alasan *
            <textarea v-model="selesaiForm.alasan" rows="2" maxlength="1000" placeholder="mis. Seluruh anggota naik jenjang" class="perk-inp mt-1.5 w-full"></textarea>
          </label>

          <p v-if="actionError" role="alert" class="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">{{ actionError }}</p>

          <div class="mt-5 flex justify-end gap-2">
            <button class="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-bold text-gray-600" :disabled="busy" @click="showSelesai = false">Batal</button>
            <button class="rounded-xl bg-red-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60" :disabled="busy" @click="kirimSelesai">
              {{ busy ? 'Memproses…' : 'Ya, Selesaikan' }}
            </button>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
@reference "../assets/main.css";

.info {
  @apply rounded-2xl border border-gray-100 bg-white p-5 shadow-sm;
}

.info-lbl {
  @apply text-xs font-bold text-gray-400;
}

.perk-inp {
  @apply rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-[#075b34] focus:outline-none;
}
</style>
