<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import { getReferensi } from '@/api/kader'
import { alasanTindakLanjut, fetchAll, formatJenjang, formatTanggal } from '@/api/khos'
import { todayWib } from '@/api/pengajuan'
import KhosFormModal from '@/components/khos/KhosFormModal.vue'
import { useToast } from '@/composables/useToast'
import { useAuthStore } from '@/stores/auth'

/*
|--------------------------------------------------------------------------
| MK KHOS — daftar kelompok (data dari API)
|--------------------------------------------------------------------------
| Semua role boleh membaca seluruh kelompok. Admin membuat/mengelola
| kelompok; Admin & Member mencatat pertemuan. Kelompok boleh >1 komisariat.
*/

const router = useRouter()
const auth = useAuthStore()
const toast = useToast()

const items = ref([])
const loading = ref(false)
const loadError = ref(null)
const komisariatOptions = ref([])
const showForm = ref(false)

const search = ref('')
const komisariatFilter = ref('')
const jenjangFilter = ref('')
const statusFilter = ref('Aktif')
const hanyaTindakLanjut = ref(false)

const today = todayWib()

async function load() {
  loading.value = true

  loadError.value = null

  try {
    items.value = (await fetchAll('/api/khos')).map((k) => ({ ...k, tindakLanjut: alasanTindakLanjut(k, today) }))
  } catch (err) {
    loadError.value = err
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  load()

  getReferensi()
    .then((r) => (komisariatOptions.value = r.data.komisariat))
    .catch(() => {})
})

const aktif = computed(() => items.value.filter((k) => k.status === 'Aktif'))

const stats = computed(() => ({
  total: items.value.length,
  aktif: aktif.value.length,
  binaan: aktif.value.reduce((n, k) => n + k.jumlahAnggota, 0),
  tindakLanjut: aktif.value.filter((k) => k.tindakLanjut.length).length,
}))

const daftarKomisariat = computed(() => [...new Set(items.value.flatMap((k) => k.komisariatList || []))].sort((a, b) => a.localeCompare(b, 'id')))

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()

  return items.value.filter(
    (k) =>
      (!q || k.nama.toLowerCase().includes(q) || (k.pemandu.nama || '').toLowerCase().includes(q)) &&
      (!komisariatFilter.value || (k.komisariatList || []).includes(komisariatFilter.value)) &&
      (!jenjangFilter.value || (jenjangFilter.value === '-' ? !k.jenjang : k.jenjang === jenjangFilter.value)) &&
      (!statusFilter.value || k.status === statusFilter.value) &&
      (!hanyaTindakLanjut.value || k.tindakLanjut.length),
  )
})

function onSaved(kelompok, message) {
  showForm.value = false

  toast.success(message || 'Kelompok dibuat.')

  router.push(`/mk-khos/${kelompok.id}`)
}

function filterTindakLanjut() {
  statusFilter.value = 'Aktif'

  hanyaTindakLanjut.value = true
}
</script>

<template>
  <div class="mx-auto max-w-7xl">
    <!-- HEADER -->
    <section class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p class="text-sm font-semibold text-[#075b34]">Pembinaan</p>
        <h1 class="mt-1 text-2xl font-black text-gray-800">MK Khos</h1>
        <p class="mt-1 text-sm text-gray-500">Kelompok pembinaan (mentee Pemandu) KAMMI Semarang.</p>
      </div>

      <button
        v-if="auth.isAdmin"
        class="rounded-xl bg-[#075b34] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#064b2c]"
        @click="showForm = true"
      >
        + Buat Kelompok
      </button>
    </section>

    <!-- STATS -->
    <section class="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <div class="stat">
        <p class="stat-lbl">Total Kelompok</p>
        <p class="mt-2 text-3xl font-black text-gray-800">{{ stats.total }}</p>
        <p class="mt-1 text-xs text-gray-400">Aktif & selesai</p>
      </div>
      <div class="stat">
        <p class="stat-lbl">Aktif</p>
        <p class="mt-2 text-3xl font-black text-[#075b34]">{{ stats.aktif }}</p>
        <p class="mt-1 text-xs text-gray-400">Kelompok berjalan</p>
      </div>
      <div class="stat">
        <p class="stat-lbl">Total Binaan</p>
        <p class="mt-2 text-3xl font-black text-[#075b34]">{{ stats.binaan }}</p>
        <p class="mt-1 text-xs text-gray-400">Anggota kelompok aktif</p>
      </div>
      <button type="button" class="stat text-left transition hover:border-red-200" @click="filterTindakLanjut">
        <p class="stat-lbl">Perlu Tindak Lanjut</p>
        <p class="mt-2 text-3xl font-black text-[#d8232a]">{{ stats.tindakLanjut }}</p>
        <p class="mt-1 text-xs text-gray-400">Klik untuk menampilkan</p>
      </button>
    </section>

    <!-- FILTER -->
    <section class="mt-6 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
      <div class="grid gap-3 lg:grid-cols-5">
        <input v-model="search" type="text" placeholder="Cari kelompok atau pemandu…" class="fld lg:col-span-2" />

        <select v-model="komisariatFilter" class="fld">
          <option value="">Semua Komisariat</option>
          <option v-for="k in daftarKomisariat" :key="k" :value="k">{{ k }}</option>
        </select>

        <select v-model="jenjangFilter" class="fld">
          <option value="">Semua Jenjang</option>
          <option value="AB1">AB 1</option>
          <option value="AB2">AB 2</option>
          <option value="AB3">AB 3</option>
          <option value="-">Campuran</option>
        </select>

        <select v-model="statusFilter" class="fld">
          <option value="">Semua Status</option>
          <option value="Aktif">Aktif</option>
          <option value="Selesai">Selesai</option>
        </select>
      </div>

      <label class="mt-3 flex items-center gap-2 text-xs font-semibold text-gray-600">
        <input v-model="hanyaTindakLanjut" type="checkbox" class="accent-[#d8232a]" /> Hanya yang perlu tindak lanjut
      </label>
    </section>

    <!-- LIST -->
    <section class="mt-5">
      <p class="mb-4 text-xs text-gray-400">Menampilkan {{ filtered.length }} kelompok</p>

      <div v-if="loading" class="rounded-2xl border border-gray-100 bg-white p-10 text-center text-sm text-gray-400">Memuat kelompok…</div>

      <div v-else-if="loadError" class="rounded-2xl border border-red-100 bg-red-50 p-8 text-center">
        <p class="font-bold text-red-700">{{ loadError.message }}</p>
        <button class="mt-4 rounded-xl bg-[#075b34] px-4 py-2 text-sm font-bold text-white" @click="load">Coba lagi</button>
      </div>

      <div v-else class="grid gap-4 lg:grid-cols-2">
        <article
          v-for="item in filtered"
          :key="item.id"
          class="cursor-pointer rounded-2xl border border-gray-100 bg-white p-5 shadow-sm transition hover:border-green-200 hover:shadow-md"
          @click="router.push(`/mk-khos/${item.id}`)"
        >
          <div class="flex items-start justify-between gap-4">
            <div>
              <h3 class="font-black text-gray-800">{{ item.nama }}</h3>
              <p class="mt-1 text-xs text-gray-400">{{ item.komisariat }} · {{ item.jenjang ? formatJenjang(item.jenjang) : 'Campuran' }}</p>
            </div>

            <span :class="['shrink-0 rounded-full px-3 py-1 text-xs font-bold', item.status === 'Aktif' ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500']">
              {{ item.status }}
            </span>
          </div>

          <div class="mt-4 flex items-center gap-3 rounded-xl bg-gray-50 p-3">
            <div class="flex h-9 w-9 items-center justify-center rounded-lg bg-[#075b34] text-xs font-black text-white">
              {{ (item.pemandu.nama || '?').charAt(0) }}
            </div>
            <div class="min-w-0">
              <p class="text-[11px] font-bold uppercase tracking-wide text-gray-400">Pemandu</p>
              <p class="truncate text-sm font-bold text-gray-700">{{ item.pemandu.nama || '-' }}</p>
            </div>
          </div>

          <div class="mt-4 grid grid-cols-3 gap-3">
            <div class="rounded-xl border border-gray-100 p-3">
              <p class="text-[10px] font-bold text-gray-400">ANGGOTA</p>
              <p class="mt-1 text-lg font-black text-gray-700">{{ item.jumlahAnggota }}</p>
            </div>
            <div class="rounded-xl border border-gray-100 p-3">
              <p class="text-[10px] font-bold text-gray-400">PERTEMUAN</p>
              <p class="mt-1 text-lg font-black text-gray-700">{{ item.jumlahPertemuan }}</p>
            </div>
            <div class="rounded-xl border border-gray-100 p-3">
              <p class="text-[10px] font-bold text-gray-400">TERAKHIR</p>
              <p class="mt-1 text-xs font-black text-gray-700">{{ item.pertemuanTerakhir ? formatTanggal(item.pertemuanTerakhir, 'short') : 'Belum ada' }}</p>
            </div>
          </div>

          <div v-if="item.tindakLanjut.length" class="mt-4 flex flex-wrap gap-1.5">
            <span v-for="a in item.tindakLanjut" :key="a" class="rounded-lg bg-red-50 px-2 py-1 text-[11px] font-bold text-[#d8232a]">⚠ {{ a }}</span>
          </div>
        </article>

        <div v-if="!filtered.length" class="col-span-full rounded-2xl border border-dashed border-gray-200 bg-white p-10 text-center">
          <p class="font-bold text-gray-600">{{ items.length ? 'Kelompok tidak ditemukan' : 'Belum ada kelompok MK Khos' }}</p>
          <p class="mt-1 text-sm text-gray-400">{{ items.length ? 'Coba ubah pencarian atau filter.' : auth.isAdmin ? 'Klik "+ Buat Kelompok" untuk memulai.' : 'Kelompok dibuat oleh Admin.' }}</p>
        </div>
      </div>
    </section>

    <KhosFormModal :open="showForm" :komisariat-options="komisariatOptions" @close="showForm = false" @saved="onSaved" />
  </div>
</template>

<style scoped>
@reference "../assets/main.css";

.stat {
  @apply rounded-2xl border border-gray-100 bg-white p-5 shadow-sm;
}

.stat-lbl {
  @apply text-xs font-bold uppercase tracking-wide text-gray-400;
}

.fld {
  @apply rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700 outline-none focus:border-[#075b34] focus:bg-white;
}
</style>
