<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'

import { getReferensi } from '@/api/kader'
import { STATUS_PENGAJUAN, getPengajuan, listPengajuan } from '@/api/pengajuan'
import AbsenModal from '@/components/pengajuan/AbsenModal.vue'
import PengajuanDetailModal from '@/components/pengajuan/PengajuanDetailModal.vue'
import PengajuanFormModal from '@/components/pengajuan/PengajuanFormModal.vue'
import { useToast } from '@/composables/useToast'
import { useAuthStore } from '@/stores/auth'

/*
|--------------------------------------------------------------------------
| PENGAJUAN MK KLASIKAL & JADWAL MK KLASIKAL
|--------------------------------------------------------------------------
| mode 'pengajuan': Pusat Pengajuan (semua status).
| mode 'klasikal' : kegiatan MK Klasikal = pengajuan Disetujui & Selesai.
| Member hanya melihat pengajuan komisariatnya (dibatasi API).
*/

const props = defineProps({
  mode: { type: String, default: 'pengajuan' },
})

const auth = useAuthStore()
const toast = useToast()

const isKlasikal = computed(() => props.mode === 'klasikal')

const TABS = {
  pengajuan: [
    { id: '', label: 'Semua' },
    { id: 'Diajukan', label: 'Menunggu' },
    { id: 'Perlu Revisi', label: 'Perlu Revisi' },
    { id: 'Disetujui', label: 'Disetujui' },
    { id: 'Selesai', label: 'Selesai' },
    { id: 'Ditolak', label: 'Ditolak' },
    { id: 'Dibatalkan', label: 'Dibatalkan' },
  ],
  klasikal: [
    { id: 'Disetujui', label: 'Terjadwal' },
    { id: 'Selesai', label: 'Selesai' },
  ],
}

const tabs = computed(() => TABS[isKlasikal.value ? 'klasikal' : 'pengajuan'])

const filters = reactive({ status: isKlasikal.value ? 'Disetujui' : '', search: '', komisariat: '' })
const page = ref(1)
const limit = 25

const items = ref([])
const pagination = ref({ page: 1, total: 0, totalPages: 0 })
const loading = ref(false)
const loadError = ref(null)
const counts = ref({})
const komisariatOptions = ref([])

const detail = ref(null)
const showDetail = ref(false)
const showForm = ref(false)
const editing = ref(null)
const showAbsen = ref(false)

function tinjau(p) {
  detail.value = p

  showAbsen.value = true
}

function onAbsenDone(p, message) {
  showAbsen.value = false

  detail.value = p

  showDetail.value = true

  toast.success(message || 'Absen tervalidasi.')

  refreshAll()
}

let seq = 0

async function load() {
  const current = ++seq

  loading.value = true

  loadError.value = null

  try {
    const result = await listPengajuan({ ...filters, page: page.value, limit })

    if (current !== seq) return

    items.value = result.data

    pagination.value = result.pagination
  } catch (error) {
    if (current === seq) loadError.value = error
  } finally {
    if (current === seq) loading.value = false
  }
}

async function loadCounts() {
  const entries = await Promise.all(
    tabs.value.map(async (tab) => {
      try {
        const r = await listPengajuan({ status: tab.id, komisariat: filters.komisariat, limit: 1 })

        return [tab.id, r.pagination.total]
      } catch {
        return [tab.id, null]
      }
    }),
  )

  counts.value = Object.fromEntries(entries)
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
  () => [filters.status, filters.komisariat],
  () => {
    page.value = 1

    load()
  },
)

watch(() => filters.komisariat, loadCounts)

watch(page, load)

watch(
  () => props.mode,
  () => {
    filters.status = isKlasikal.value ? 'Disetujui' : ''

    loadCounts()
  },
)

onMounted(async () => {
  load()

  loadCounts()

  // Semua akun boleh memfilter komisariat (Member melihat seluruh pengajuan).
  try {
    komisariatOptions.value = (await getReferensi()).data.komisariat
  } catch {
    komisariatOptions.value = []
  }
})

async function buka(item) {
  try {
    detail.value = (await getPengajuan(item.id)).data

    showDetail.value = true
  } catch (error) {
    toast.error(error)
  }
}

function ajukan() {
  editing.value = null

  showForm.value = true
}

function edit(p) {
  editing.value = p

  showForm.value = true
}

function refreshAll() {
  load()

  loadCounts()
}

function onSaved(p, message) {
  showForm.value = false

  detail.value = p

  showDetail.value = true

  toast.success(message || 'Pengajuan tersimpan.')

  refreshAll()
}

function onChanged(p, message) {
  detail.value = p

  toast.success(message || 'Pengajuan diperbarui.')

  refreshAll()
}

async function onReload() {
  showForm.value = false

  if (editing.value) {
    detail.value = (await getPengajuan(editing.value.id)).data

    showDetail.value = true
  }

  refreshAll()

  toast.info('Data terbaru dimuat. Silakan ulangi perubahan Anda.')
}

// Revisi Tahap 4: semua akun melihat seluruh pengajuan; Member hanya
// mengelola (edit, batal, absen) milik komisariatnya. API juga menolak.
const canManage = computed(() => Boolean(detail.value) && (auth.isAdmin || (Boolean(auth.user?.komisariat) && detail.value.komisariat === auth.user.komisariat)))

const bolehAjukan = computed(() => auth.can('canSubmitMK') && (auth.isAdmin || Boolean(auth.user?.komisariat)))

function formatTanggal(value) {
  if (!value) return '-'

  return new Date(`${value}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
}
</script>

<template>
  <div class="mx-auto max-w-7xl">
    <section class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p class="text-sm font-semibold text-[#075b34]">{{ isKlasikal ? 'Pembinaan' : 'Layanan' }}</p>
        <h1 class="mt-1 text-2xl font-black text-gray-800">{{ isKlasikal ? 'MK Klasikal' : 'Pusat Pengajuan' }}</h1>
        <p class="mt-1 text-sm text-gray-500">
          {{
            isKlasikal
              ? 'Kegiatan MK Klasikal yang telah disetujui dan riwayat kehadirannya.'
              : 'Pengajuan MK Klasikal dari komisariat beserta proses verifikasinya.'
          }}
        </p>
      </div>

      <button v-if="bolehAjukan" class="rounded-xl bg-[#075b34] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#064b2c]" @click="ajukan">
        + Ajukan MK Klasikal
      </button>
    </section>

    <p v-if="!auth.isAdmin && !auth.user?.komisariat" class="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      Akun Anda belum memiliki komisariat, sehingga belum dapat mengajukan MK Klasikal. Hubungi Super Admin.
    </p>

    <!-- TABS -->
    <section class="mt-6 flex flex-wrap gap-2">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        :class="[
          'rounded-xl px-4 py-2 text-sm font-bold transition',
          filters.status === tab.id ? 'bg-[#075b34] text-white' : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50',
        ]"
        @click="filters.status = tab.id"
      >
        {{ tab.label }}
        <span v-if="counts[tab.id] !== undefined && counts[tab.id] !== null" class="ml-1 opacity-70">({{ counts[tab.id] }})</span>
      </button>
    </section>

    <!-- FILTER -->
    <section class="mt-4 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
      <div class="grid gap-3 sm:grid-cols-3">
        <label class="relative sm:col-span-2">
          <span class="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2"> 🔍 </span>
          <input
            v-model="filters.search"
            type="text"
            placeholder="Cari nama kegiatan, materi, atau kode…"
            class="w-full rounded-xl border border-gray-200 bg-gray-50 py-3 pl-11 pr-4 text-sm text-gray-700 placeholder:text-gray-400 outline-none focus:border-[#075b34] focus:bg-white"
          />
        </label>

        <select v-model="filters.komisariat" class="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700 outline-none focus:border-[#075b34]">
          <option value="">Semua Komisariat</option>
          <option v-for="k in komisariatOptions" :key="k" :value="k">{{ k }}</option>
        </select>
      </div>
    </section>

    <!-- LIST -->
    <section class="mt-5 rounded-2xl border border-gray-100 bg-white shadow-sm">
      <div class="border-b border-gray-100 px-5 py-4">
        <p class="text-xs text-gray-400">{{ loading ? 'Memuat…' : `${pagination.total} kegiatan` }}</p>
      </div>

      <div v-if="loadError" class="px-5 py-12 text-center">
        <p class="font-bold text-red-600">Gagal memuat pengajuan</p>
        <p class="mt-1 text-sm text-gray-500">{{ loadError.message }}</p>
        <button class="mt-4 rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold hover:bg-gray-50" @click="load">Coba lagi</button>
      </div>

      <div v-else :class="['divide-y divide-gray-100', loading && 'opacity-50']">
        <button v-for="item in items" :key="item.id" class="flex w-full flex-col gap-3 px-5 py-4 text-left transition hover:bg-gray-50 sm:flex-row sm:items-center" @click="buka(item)">
          <div class="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-green-50 text-[#075b34]">
            <span class="text-lg font-black leading-none">{{ item.tanggal.slice(8, 10) }}</span>
            <span class="text-[10px] font-bold uppercase">{{ new Date(`${item.tanggal}T00:00:00`).toLocaleDateString('id-ID', { month: 'short' }) }}</span>
          </div>

          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <span :class="['rounded-full px-2.5 py-0.5 text-[11px] font-bold', STATUS_PENGAJUAN[item.status]?.cls]">{{ STATUS_PENGAJUAN[item.status]?.label }}</span>
              <span class="text-xs text-gray-400">{{ item.kode }} · {{ item.komisariat }}</span>
            </div>
            <p class="mt-1 font-bold text-gray-800">{{ item.namaKegiatan }}</p>
            <p class="text-xs text-gray-500">
              {{ item.materi }} · {{ formatTanggal(item.tanggal) }}{{ item.waktu ? ` ${item.waktu}` : '' }} ·
              Pemateri: {{ item.pemateri ? item.pemateri.nama || item.pemateri.usulan : 'belum ditentukan' }}
            </p>
          </div>

          <div class="text-right text-xs text-gray-500">
            <p v-if="item.status === 'Selesai'" class="font-bold text-gray-700">{{ item.jumlahHadir }} hadir</p>
            <p v-else-if="item.status === 'Disetujui'" class="font-semibold text-[#075b34]">Tinjau untuk absen →</p>
          </div>
        </button>

        <div v-if="!loading && !items.length" class="px-5 py-16 text-center">
          <div class="text-3xl">📋</div>
          <p class="mt-3 font-bold text-gray-700">Belum ada kegiatan</p>
          <p class="mt-1 text-sm text-gray-400">{{ bolehAjukan ? 'Klik "Ajukan MK Klasikal" untuk membuat pengajuan.' : 'Tidak ada data sesuai filter.' }}</p>
        </div>
      </div>

      <div v-if="pagination.totalPages > 1" class="flex items-center justify-between border-t border-gray-100 px-5 py-4 text-sm">
        <p class="text-gray-500">Halaman {{ pagination.page }} dari {{ pagination.totalPages }}</p>
        <div class="flex gap-2">
          <button class="rounded-lg border border-gray-200 px-3 py-2 font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40" :disabled="page <= 1" @click="page--">←</button>
          <button class="rounded-lg border border-gray-200 px-3 py-2 font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40" :disabled="page >= pagination.totalPages" @click="page++">→</button>
        </div>
      </div>
    </section>

    <PengajuanDetailModal
      :open="showDetail"
      :pengajuan="detail"
      :is-admin="auth.isAdmin"
      :can-manage="canManage"
      @close="showDetail = false"
      @changed="onChanged"
      @edit="edit"
      @tinjau="tinjau"
    />

    <AbsenModal :open="showAbsen" :pengajuan="detail" @close="showAbsen = false" @done="onAbsenDone" />

    <PengajuanFormModal
      :open="showForm"
      :pengajuan="editing"
      :is-admin="auth.isAdmin"
      :user-komisariat="auth.user?.komisariat"
      :komisariat-options="komisariatOptions"
      @close="showForm = false"
      @saved="onSaved"
      @reload="onReload"
    />
  </div>
</template>
