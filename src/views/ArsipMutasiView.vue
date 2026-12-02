<script setup>
import { onMounted, reactive, ref, watch } from 'vue'

import { apiGet, apiPost } from '@/api/client'
import { getReferensi } from '@/api/kader'
import { useToast } from '@/composables/useToast'

/*
|--------------------------------------------------------------------------
| ARSIP MUTASI (Admin & Super Admin)
|--------------------------------------------------------------------------
| Kader Mutasi tetap tersimpan dengan ID yang sama. Pemulihan
| mengembalikan status sebelum Mutasi (bukan otomatis Aktif);
| data lain tidak ditimpa snapshot lama.
*/

const toast = useToast()

const filters = reactive({ search: '', komisariat: '', jenjang: '', pemandu: '' })
const page = ref(1)
const limit = 25

const items = ref([])
const pagination = ref({ page: 1, total: 0, totalPages: 0 })
const loading = ref(false)
const loadError = ref(null)
const referensi = ref({})

const openId = ref(null)
const detail = ref(null)
const detailLoading = ref(false)
const restoring = ref(false)

let seq = 0

async function load() {
  const current = ++seq

  loading.value = true

  loadError.value = null

  try {
    const result = await apiGet('/api/arsip-mutasi', { ...filters, page: page.value, limit })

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
  () => [filters.komisariat, filters.jenjang, filters.pemandu],
  () => {
    page.value = 1

    load()
  },
)

watch(page, load)

onMounted(async () => {
  load()

  try {
    referensi.value = (await getReferensi()).data
  } catch {
    referensi.value = {}
  }
})

async function toggle(item) {
  if (openId.value === item.kaderId) {
    openId.value = null

    return
  }

  openId.value = item.kaderId

  detail.value = null

  detailLoading.value = true

  try {
    detail.value = (await apiGet(`/api/arsip-mutasi/${encodeURIComponent(item.kaderId)}`)).data
  } catch (error) {
    toast.error(error)

    openId.value = null
  } finally {
    detailLoading.value = false
  }
}

async function pulihkan() {
  const d = detail.value

  const statusSebelum = d.snapshot.kader.statusKader

  const ok = window.confirm(
    `Pulihkan ${d.nama} ke database operasional?\n\n` +
      `Status akan dikembalikan ke "${statusSebelum}" (status sebelum Mutasi). ` +
      'ID, profil Pemandu, dan riwayat tetap sama.',
  )

  if (!ok) return

  restoring.value = true

  try {
    await apiPost(`/api/arsip-mutasi/${encodeURIComponent(d.kaderId)}/restore`, { version: d.version })

    toast.success(`${d.nama} dipulihkan dengan status ${statusSebelum}.`)

    openId.value = null

    load()
  } catch (error) {
    toast.error(error)

    if (error.status === 409 || error.status === 404) load()
  } finally {
    restoring.value = false
  }
}

const formatJenjang = (jenjang) => (jenjang ? jenjang.replace('AB', 'AB ') : '-')

function formatTanggal(value) {
  if (!value) return '-'

  return new Date(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
</script>

<template>
  <div class="mx-auto max-w-7xl">
    <section>
      <p class="text-sm font-semibold text-[#075b34]">Database</p>

      <h1 class="mt-1 text-2xl font-black text-gray-800">Arsip Kader Mutasi</h1>

      <p class="mt-1 text-sm text-gray-500">
        Kader yang sudah Mutasi beserta snapshot data terakhirnya. Tidak mencatat daerah tujuan Mutasi.
      </p>
    </section>

    <!-- FILTER -->
    <section class="mt-6 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
      <div class="grid gap-3 lg:grid-cols-5">
        <label class="relative lg:col-span-2">
          <span class="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2"> 🔍 </span>
          <input
            v-model="filters.search"
            type="text"
            placeholder="Cari nama, kampus, komisariat..."
            class="w-full rounded-xl border border-gray-200 bg-gray-50 py-3 pl-11 pr-4 text-sm text-gray-700 placeholder:text-gray-400 outline-none focus:border-[#075b34] focus:bg-white"
          />
        </label>

        <select v-model="filters.komisariat" class="filter-select">
          <option value="">Semua Komisariat</option>
          <option v-for="k in referensi.komisariat || []" :key="k" :value="k">{{ k }}</option>
        </select>

        <select v-model="filters.jenjang" class="filter-select">
          <option value="">Semua Jenjang</option>
          <option value="AB1">AB 1</option>
          <option value="AB2">AB 2</option>
          <option value="AB3">AB 3</option>
        </select>

        <select v-model="filters.pemandu" class="filter-select">
          <option value="">Pemandu & bukan</option>
          <option value="true">Pernah Pemandu</option>
          <option value="false">Bukan Pemandu</option>
        </select>
      </div>
    </section>

    <!-- LIST -->
    <section class="mt-5 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
      <div class="border-b border-gray-100 px-5 py-4">
        <h2 class="font-bold text-gray-800">Daftar Arsip</h2>
        <p class="mt-1 text-xs text-gray-400">{{ loading ? 'Memuat…' : `${pagination.total} kader di arsip` }}</p>
      </div>

      <div v-if="loadError" class="px-5 py-12 text-center">
        <p class="font-bold text-red-600">Gagal memuat arsip</p>
        <p class="mt-1 text-sm text-gray-500">{{ loadError.message }}</p>
        <button class="mt-4 rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold hover:bg-gray-50" @click="load">Coba lagi</button>
      </div>

      <div v-else :class="['divide-y divide-gray-100', loading && 'opacity-50']">
        <div v-for="item in items" :key="item.kaderId">
          <button class="flex w-full items-center gap-4 px-5 py-4 text-left transition hover:bg-gray-50" @click="toggle(item)">
            <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 font-bold text-blue-700">
              {{ item.nama?.charAt(0) }}
            </div>

            <div class="min-w-0 flex-1">
              <p class="text-sm font-bold text-gray-800">{{ item.nama }}</p>
              <p class="text-xs text-gray-400">
                {{ item.komisariat || '-' }} • {{ item.kampus || '-' }} • {{ formatJenjang(item.jenjang) }}
                <template v-if="item.peran.pemandu"> • Pemandu</template>
              </p>
            </div>

            <div class="hidden text-right sm:block">
              <p class="text-xs text-gray-400">Diarsipkan</p>
              <p class="text-sm font-semibold text-gray-600">{{ formatTanggal(item.diarsipkanPada) }}</p>
            </div>

            <span class="text-gray-400">{{ openId === item.kaderId ? '▲' : '▼' }}</span>
          </button>

          <!-- DETAIL SNAPSHOT -->
          <div v-if="openId === item.kaderId" class="bg-gray-50/70 px-5 py-5">
            <p v-if="detailLoading" class="text-sm text-gray-400">Memuat snapshot…</p>

            <template v-else-if="detail">
              <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div class="rounded-xl bg-white p-4">
                  <p class="text-[10px] font-bold text-gray-400">STATUS SEBELUM MUTASI</p>
                  <p class="mt-1 font-black text-gray-800">{{ detail.snapshot.kader.statusKader }}</p>
                </div>

                <div class="rounded-xl bg-white p-4">
                  <p class="text-[10px] font-bold text-gray-400">PERAN</p>
                  <p class="mt-1 font-black text-gray-800">
                    {{ [detail.snapshot.kader.isPemandu ? 'Pemandu' : '', detail.snapshot.kader.isInstruktur ? 'Instruktur' : ''].filter(Boolean).join(' & ') || 'Kader' }}
                  </p>
                </div>

                <div class="rounded-xl bg-white p-4">
                  <p class="text-[10px] font-bold text-gray-400">MENTEE SAAT MUTASI</p>
                  <p class="mt-1 font-black text-gray-800">{{ detail.snapshot.mentee.length }}</p>
                </div>

                <div class="rounded-xl bg-white p-4">
                  <p class="text-[10px] font-bold text-gray-400">LEVEL / PEMBINAAN</p>
                  <p class="mt-1 font-black text-gray-800">
                    {{ detail.snapshot.kader.level || '-' }} / {{ detail.snapshot.kader.statusPembinaan || '-' }}
                  </p>
                </div>
              </div>

              <p v-if="detail.snapshot.mentee.length" class="mt-3 text-xs text-amber-700">
                Relasi mentee dipertahankan. Mentee yang belum dialihkan ke Pemandu lain akan kembali dibina bila kader ini dipulihkan.
              </p>

              <div v-if="detail.snapshot.profilPemandu" class="mt-4 rounded-xl bg-white p-4 text-sm text-gray-600">
                <p class="text-[10px] font-bold text-gray-400">PROFIL PEMANDU (TETAP TERSIMPAN)</p>
                <p class="mt-1">
                  Kesediaan: {{ detail.snapshot.profilPemandu.kesediaan || '-' }} · DPMK: {{ detail.snapshot.profilPemandu.tahunDpmk || '-' }} ·
                  Materi: {{ (detail.snapshot.profilPemandu.materi || []).join(', ') || '-' }}
                </p>
              </div>

              <div class="mt-5 flex justify-end">
                <button
                  class="rounded-xl bg-[#075b34] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#064b2c] disabled:opacity-60"
                  :disabled="restoring"
                  @click="pulihkan"
                >
                  {{ restoring ? 'Memulihkan…' : 'Pulihkan Kader' }}
                </button>
              </div>
            </template>
          </div>
        </div>

        <div v-if="!loading && !items.length" class="px-5 py-16 text-center">
          <div class="text-3xl">🗃</div>
          <p class="mt-3 font-bold text-gray-700">Belum ada kader di arsip</p>
          <p class="mt-1 text-sm text-gray-400">Kader yang di-Mutasi dari halaman detail kader akan muncul di sini.</p>
        </div>
      </div>

      <div v-if="pagination.totalPages > 1" class="flex items-center justify-between border-t border-gray-100 px-5 py-4 text-sm">
        <p class="text-gray-500">Halaman {{ pagination.page }} dari {{ pagination.totalPages }}</p>

        <div class="flex gap-2">
          <button class="rounded-lg border border-gray-200 px-3 py-2 font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40" :disabled="page <= 1 || loading" @click="page--">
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
  </div>
</template>

<style scoped>
@reference "../assets/main.css";

.filter-select {
  @apply rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700 outline-none focus:border-[#075b34];
}
</style>
