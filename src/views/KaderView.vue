<script setup>
import { onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import { countKader, getReferensi, listKader } from '@/api/kader'
import KaderFormModal from '@/components/kader/KaderFormModal.vue'
import { useToast } from '@/composables/useToast'
import { useAuthStore } from '@/stores/auth'

const router = useRouter()
const auth = useAuthStore()
const toast = useToast()

/*
|--------------------------------------------------------------------------
| STATE
|--------------------------------------------------------------------------
| Data selalu diambil dari API (D1). Filter, pencarian, dan
| pagination diproses di server.
*/

const filters = reactive({
  search: '',
  kampus: '',
  komisariat: '',
  jenjang: '',
  status: '',
  peran: '',
})

const page = ref(1)
const limit = 25

const items = ref([])
const pagination = ref({ page: 1, total: 0, totalPages: 0 })
const loading = ref(false)
const loadError = ref(null)

const stats = ref({ total: null, aktif: null, kurangAktif: null, tidakAktif: null })
const referensi = ref({})

const showForm = ref(false)

let requestSeq = 0

async function loadList() {
  const seq = ++requestSeq

  loading.value = true

  loadError.value = null

  try {
    const result = await listKader({ ...filters, page: page.value, limit })

    if (seq !== requestSeq) return

    items.value = result.data

    pagination.value = result.pagination
  } catch (error) {
    if (seq !== requestSeq) return

    loadError.value = error

    items.value = []
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

async function loadStats() {
  try {
    const [total, aktif, kurangAktif, tidakAktif] = await Promise.all([
      countKader(),
      countKader({ status: 'Aktif' }),
      countKader({ status: 'Kurang Aktif' }),
      countKader({ status: 'Tidak Aktif' }),
    ])

    stats.value = { total, aktif, kurangAktif, tidakAktif }
  } catch {
    stats.value = { total: null, aktif: null, kurangAktif: null, tidakAktif: null }
  }
}

async function loadReferensi() {
  try {
    referensi.value = (await getReferensi()).data
  } catch {
    referensi.value = {}
  }
}

// Pencarian teks ditunda 350 ms agar tidak membanjiri server.
let searchTimer

watch(
  () => filters.search,
  () => {
    clearTimeout(searchTimer)

    searchTimer = setTimeout(() => {
      page.value = 1

      loadList()
    }, 350)
  },
)

watch(
  () => [filters.kampus, filters.komisariat, filters.jenjang, filters.status, filters.peran],
  () => {
    page.value = 1

    loadList()
  },
)

watch(page, loadList)

onMounted(() => {
  loadList()

  loadStats()

  loadReferensi()
})

function resetFilter() {
  Object.assign(filters, { search: '', kampus: '', komisariat: '', jenjang: '', status: '', peran: '' })
}

function onSaved(kader) {
  showForm.value = false

  toast.success(`Kader ${kader.nama} berhasil ditambahkan.`)

  loadList()

  loadStats()

  loadReferensi()
}

/*
|--------------------------------------------------------------------------
| UI HELPER
|--------------------------------------------------------------------------
*/

function statusClass(status) {
  if (status === 'Aktif') return 'bg-green-50 text-green-700'

  if (status === 'Kurang Aktif') return 'bg-amber-50 text-amber-700'

  if (status === 'Belum Diverifikasi') return 'bg-slate-100 text-slate-600'

  return 'bg-red-50 text-red-700'
}

function jenjangClass(jenjang) {
  if (jenjang === 'AB3') return 'bg-[#075b34] text-white'

  if (jenjang === 'AB2') return 'bg-green-100 text-green-800'

  if (jenjang === 'AB1') return 'bg-gray-100 text-gray-700'

  return 'bg-amber-50 text-amber-700'
}

function formatJenjang(jenjang) {
  if (!jenjang) return 'Belum diketahui'

  return jenjang.replace('AB', 'AB ')
}

const fmt = (value) => (value === null ? '…' : value)

function bukaDetail(id) {
  router.push(`/kader/${id}`)
}
</script>

<template>
  <div class="mx-auto max-w-7xl">
    <!-- HEADER -->
    <section class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p class="text-sm font-semibold text-[#075b34]">Database</p>

        <h1 class="mt-1 text-2xl font-black text-gray-800">Database Kader</h1>

        <p class="mt-1 text-sm text-gray-500">Kelola dan pantau data kader KAMMI Semarang.</p>
      </div>

      <button
        v-if="auth.can('canEdit')"
        class="rounded-xl bg-[#075b34] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#064b2c]"
        @click="showForm = true"
      >
        + Tambah Kader
      </button>
    </section>

    <!-- STATS -->
    <section class="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <div class="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <p class="text-xs font-semibold uppercase tracking-wide text-gray-400">Total Kader</p>

        <p class="mt-2 text-3xl font-black text-gray-800">{{ fmt(stats.total) }}</p>

        <p class="mt-1 text-xs text-gray-400">Kader operasional (tanpa Mutasi)</p>
      </div>

      <div class="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <p class="text-xs font-semibold uppercase tracking-wide text-gray-400">Aktif</p>

        <p class="mt-2 text-3xl font-black text-[#075b34]">{{ fmt(stats.aktif) }}</p>

        <p class="mt-1 text-xs text-gray-400">Kader aktif</p>
      </div>

      <div class="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <p class="text-xs font-semibold uppercase tracking-wide text-gray-400">Kurang Aktif</p>

        <p class="mt-2 text-3xl font-black text-amber-500">{{ fmt(stats.kurangAktif) }}</p>

        <p class="mt-1 text-xs text-gray-400">Perlu perhatian</p>
      </div>

      <div class="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <p class="text-xs font-semibold uppercase tracking-wide text-gray-400">Tidak Aktif</p>

        <p class="mt-2 text-3xl font-black text-[#d8232a]">{{ fmt(stats.tidakAktif) }}</p>

        <p class="mt-1 text-xs text-gray-400">Tidak aktif</p>
      </div>
    </section>

    <!-- FILTER -->
    <section class="mt-6 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
      <div class="grid gap-3 lg:grid-cols-5">
        <label class="relative lg:col-span-2">
          <span class="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2"> 🔍 </span>

          <input
            v-model="filters.search"
            type="text"
            placeholder="Cari nama, kampus, komisariat, fakultas, jurusan..."
            class="w-full rounded-xl border border-gray-200 bg-gray-50 py-3 pl-11 pr-4 text-sm text-gray-700 placeholder:text-gray-400 outline-none transition focus:border-[#075b34] focus:bg-white"
          />
        </label>

        <select v-model="filters.kampus" class="filter-select">
          <option value="">Semua Kampus</option>
          <option v-for="kampus in referensi.kampus || []" :key="kampus" :value="kampus">{{ kampus }}</option>
        </select>

        <select v-model="filters.jenjang" class="filter-select">
          <option value="">Semua Jenjang</option>
          <option value="AB1">AB 1</option>
          <option value="AB2">AB 2</option>
          <option value="AB3">AB 3</option>
        </select>

        <select v-model="filters.status" class="filter-select">
          <option value="">Semua Status</option>
          <option v-for="s in referensi.statusKader || []" :key="s" :value="s">{{ s }}</option>
        </select>
      </div>

      <div class="mt-3 flex flex-wrap items-center gap-3">
        <select v-model="filters.komisariat" class="filter-select w-full sm:w-auto">
          <option value="">Semua Komisariat</option>
          <option v-for="komisariat in referensi.komisariat || []" :key="komisariat" :value="komisariat">{{ komisariat }}</option>
        </select>

        <select v-model="filters.peran" class="filter-select w-full sm:w-auto">
          <option value="">Semua Peran</option>
          <option value="pemandu">Pemandu</option>
          <option value="instruktur">Instruktur</option>
        </select>

        <button class="text-sm font-semibold text-gray-500 hover:text-[#075b34]" @click="resetFilter">Reset filter</button>
      </div>
    </section>

    <!-- TABLE -->
    <section class="mt-5 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
      <div class="flex items-center justify-between border-b border-gray-100 px-5 py-4">
        <div>
          <h2 class="font-bold text-gray-800">Data Kader</h2>

          <p class="mt-1 text-xs text-gray-400">
            {{ loading ? 'Memuat…' : `${pagination.total} kader sesuai filter` }}
          </p>
        </div>
      </div>

      <!-- ERROR -->
      <div v-if="loadError" class="px-5 py-12 text-center">
        <p class="font-bold text-red-600">Gagal memuat data kader</p>

        <p class="mt-1 text-sm text-gray-500">{{ loadError.message }}</p>

        <button class="mt-4 rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold hover:bg-gray-50" @click="loadList">
          Coba lagi
        </button>
      </div>

      <div v-else class="overflow-x-auto">
        <table :class="['w-full min-w-237.5 text-left transition', loading && 'opacity-50']">
          <thead class="bg-gray-50">
            <tr class="text-xs font-bold uppercase tracking-wide text-gray-400">
              <th class="px-5 py-4">Kader</th>
              <th class="px-5 py-4">Kampus</th>
              <th class="px-5 py-4">Komisariat</th>
              <th class="px-5 py-4">Angkatan</th>
              <th class="px-5 py-4">Jenjang</th>
              <th class="px-5 py-4">Status</th>
              <th class="px-5 py-4 text-right">Aksi</th>
            </tr>
          </thead>

          <tbody class="divide-y divide-gray-100">
            <tr v-for="item in items" :key="item.id" class="cursor-pointer transition hover:bg-gray-50/70" @click="bukaDetail(item.id)">
              <td class="px-5 py-4">
                <div class="flex items-center gap-3">
                  <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green-50 font-bold text-[#075b34]">
                    {{ item.nama?.charAt(0) }}
                  </div>

                  <div>
                    <p class="text-sm font-bold text-gray-800">{{ item.nama }}</p>

                    <p class="mt-0.5 text-xs text-gray-400">
                      {{ item.fakultas || '-' }} • {{ item.jenisKelamin || '-' }}
                      <template v-if="item.peran?.pemandu"> • <span class="font-semibold text-[#075b34]">Pemandu</span></template>
                      <template v-if="item.peran?.instruktur"> • <span class="font-semibold text-blue-700">Instruktur</span></template>
                    </p>
                  </div>
                </div>
              </td>

              <td class="px-5 py-4 text-sm text-gray-600">
                <p class="font-medium">{{ item.kampus || '-' }}</p>
                <p v-if="item.jurusan" class="mt-0.5 text-xs text-gray-400">{{ item.jurusan }}</p>
              </td>

              <td class="px-5 py-4 text-sm text-gray-600">{{ item.komisariat || '-' }}</td>

              <td class="px-5 py-4 text-sm text-gray-600">{{ item.angkatan || '-' }}</td>

              <td class="px-5 py-4">
                <div class="flex flex-col items-start gap-1">
                  <span :class="['rounded-full px-3 py-1 text-xs font-bold', jenjangClass(item.jenjang)]">
                    {{ formatJenjang(item.jenjang) }}
                  </span>

                  <span v-if="item.level" class="text-[11px] font-medium text-gray-400">{{ item.level }}</span>
                </div>
              </td>

              <td class="px-5 py-4">
                <span :class="['rounded-full px-3 py-1 text-xs font-semibold', statusClass(item.statusKader)]">
                  {{ item.statusKader }}
                </span>
              </td>

              <td class="px-5 py-4 text-right">
                <button class="rounded-lg px-3 py-2 text-sm font-bold text-[#075b34] transition hover:bg-green-50" @click.stop="bukaDetail(item.id)">
                  Detail →
                </button>
              </td>
            </tr>

            <tr v-if="!loading && items.length === 0">
              <td colspan="7" class="px-5 py-16 text-center">
                <div class="text-3xl">🔎</div>

                <p class="mt-3 font-bold text-gray-700">Data tidak ditemukan</p>

                <p class="mt-1 text-sm text-gray-400">Coba ubah kata kunci atau filter.</p>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- PAGINATION -->
      <div v-if="pagination.totalPages > 1" class="flex items-center justify-between border-t border-gray-100 px-5 py-4 text-sm">
        <p class="text-gray-500">Halaman {{ pagination.page }} dari {{ pagination.totalPages }}</p>

        <div class="flex gap-2">
          <button
            class="rounded-lg border border-gray-200 px-3 py-2 font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40"
            :disabled="page <= 1 || loading"
            @click="page--"
          >
            ← Sebelumnya
          </button>

          <button
            class="rounded-lg border border-gray-200 px-3 py-2 font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40"
            :disabled="page >= pagination.totalPages || loading"
            @click="page++"
          >
            Berikutnya →
          </button>
        </div>
      </div>
    </section>

    <KaderFormModal :open="showForm" :referensi="referensi" @close="showForm = false" @saved="onSaved" />
  </div>
</template>

<style scoped>
@reference "../assets/main.css";

.filter-select {
  @apply rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700 outline-none focus:border-[#075b34];
}
</style>
