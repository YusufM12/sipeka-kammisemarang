<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { getKader, getReferensi, getRiwayatMk, mutasiKader } from '@/api/kader'
import KaderFormModal from '@/components/kader/KaderFormModal.vue'
import { useToast } from '@/composables/useToast'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToast()

const activeTab = ref('profil')

const kader = ref(null)
const loading = ref(true)
const loadError = ref(null)

const pemandu = ref(null) // { nama, operasional }
const riwayat = ref(null)
const riwayatError = ref(null)
const referensi = ref({})

const showEdit = ref(false)
const mutasiLoading = ref(false)

const tabs = [
  { id: 'profil', label: 'Profil' },
  { id: 'pembinaan', label: 'Pembinaan' },
  { id: 'kaderisasi', label: 'Kaderisasi' },
]

/*
|--------------------------------------------------------------------------
| DATA
|--------------------------------------------------------------------------
*/

async function loadPemandu(pemanduId) {
  pemandu.value = null

  if (!pemanduId) return

  try {
    const result = await getKader(pemanduId)

    pemandu.value = { id: pemanduId, nama: result.data.nama, operasional: Boolean(result.data.peran?.pemandu) }
  } catch {
    // 404: Pemandu sudah Mutasi -> relasi dipertahankan, perlu ditinjau.
    pemandu.value = { id: pemanduId, nama: null, operasional: false }
  }
}

// Revisi Tahap 4: riwayat pembinaan terlihat untuk semua akun (lintas komisariat).
const bolehLihatRiwayat = computed(() => Boolean(auth.user && kader.value))

async function loadRiwayat() {
  riwayat.value = null

  riwayatError.value = null

  if (!bolehLihatRiwayat.value) return

  try {
    riwayat.value = (await getRiwayatMk(kader.value.id)).data
  } catch (error) {
    riwayatError.value = error
  }
}

async function load() {
  loading.value = true

  loadError.value = null

  try {
    kader.value = (await getKader(route.params.id)).data

    await Promise.all([loadPemandu(kader.value.pemanduId), loadRiwayat()])
  } catch (error) {
    kader.value = null

    loadError.value = error
  } finally {
    loading.value = false
  }
}

watch(() => route.params.id, load, { immediate: true })

async function bukaEdit() {
  if (!referensi.value.statusKader) {
    try {
      referensi.value = (await getReferensi()).data
    } catch {
      referensi.value = {}
    }
  }

  showEdit.value = true
}

function onSaved(updated) {
  showEdit.value = false

  kader.value = updated

  loadPemandu(updated.pemanduId)

  toast.success('Data kader berhasil diperbarui.')
}

async function onReload() {
  showEdit.value = false

  await load()

  toast.info('Data terbaru dimuat. Silakan ulangi perubahan Anda.')
}

async function lakukanMutasi() {
  const ok = window.confirm(
    `Pindahkan ${kader.value.nama} ke Arsip Mutasi?\n\n` +
      'Kader akan keluar dari daftar operasional dan Database Pemandu. Data, profil Pemandu, ' +
      'dan riwayat tetap tersimpan dan dapat dipulihkan oleh Admin.',
  )

  if (!ok) return

  mutasiLoading.value = true

  try {
    await mutasiKader(kader.value.id, kader.value.version)

    toast.success(`${kader.value.nama} dipindahkan ke Arsip Mutasi.`)

    router.push('/kader')
  } catch (error) {
    toast.error(error)

    if (error.status === 409) load()
  } finally {
    mutasiLoading.value = false
  }
}

/*
|--------------------------------------------------------------------------
| TAMPILAN
|--------------------------------------------------------------------------
*/

const inisial = computed(() =>
  (kader.value?.nama || '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((nama) => nama.charAt(0))
    .join('')
    .toUpperCase(),
)

const daftarPeran = computed(() => {
  const peran = []

  if (kader.value?.peran?.pemandu) peran.push('Pemandu')

  if (kader.value?.peran?.instruktur) peran.push('Instruktur')

  return peran
})

const statusClass = computed(() => {
  const status = kader.value?.statusKader

  if (status === 'Aktif') return 'bg-green-400/20 text-green-50'

  if (status === 'Kurang Aktif') return 'bg-amber-400/20 text-amber-50'

  if (status === 'Belum Diverifikasi') return 'bg-white/15 text-white'

  return 'bg-red-400/20 text-red-50'
})

const totalKhosHadir = computed(() => riwayat.value?.khos.reduce((sum, k) => sum + k.kehadiran.hadir, 0) ?? null)

const totalKhosPertemuan = computed(() => riwayat.value?.khos.reduce((sum, k) => sum + k.kehadiran.totalPertemuan, 0) ?? null)

const totalKlasikalHadir = computed(() => riwayat.value?.klasikal.filter((k) => k.hadir === true).length ?? null)

const kelompokAktif = computed(() => riwayat.value?.khos.find((k) => k.aktif) || null)

function formatJenjang(jenjang) {
  return jenjang ? jenjang.replace('AB', 'AB ') : 'Belum diketahui'
}

function formatTanggal(value) {
  if (!value) return '-'

  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
}

function kembali() {
  router.push('/kader')
}
</script>

<template>
  <div class="mx-auto max-w-7xl">
    <!-- LOADING -->
    <section v-if="loading && !kader" class="rounded-3xl border border-gray-100 bg-white p-10 text-center shadow-sm">
      <div class="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-green-100 border-t-[#075b34]"></div>

      <p class="mt-3 text-sm text-gray-400">Memuat data kader…</p>
    </section>

    <!-- NOT FOUND / ERROR -->
    <section v-else-if="!kader" class="rounded-3xl border border-gray-100 bg-white p-10 text-center shadow-sm">
      <div class="text-4xl">🔎</div>

      <h1 class="mt-4 text-xl font-black text-gray-800">
        {{ loadError?.status === 404 ? 'Kader tidak ditemukan' : 'Gagal memuat data kader' }}
      </h1>

      <p class="mt-2 text-sm text-gray-400">
        {{ loadError?.status === 404 ? 'Kader tidak ada atau sudah dipindahkan ke Arsip Mutasi.' : loadError?.message }}
      </p>

      <button class="mt-6 rounded-xl bg-[#075b34] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#064b2c]" @click="kembali">
        Kembali ke Database Kader
      </button>
    </section>

    <template v-else>
      <button class="mb-5 flex items-center gap-2 text-sm font-semibold text-gray-500 transition hover:text-[#075b34]" @click="kembali">
        ← Kembali ke Database Kader
      </button>

      <!-- PROFILE HERO -->
      <section class="relative overflow-hidden rounded-3xl bg-[#075b34] p-6 text-white shadow-sm sm:p-8">
        <div class="absolute -right-16 -top-20 h-56 w-56 rounded-full bg-white/5"></div>

        <div class="absolute -bottom-28 right-28 h-56 w-56 rounded-full bg-[#d8232a]/20"></div>

        <div class="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div class="flex items-center gap-5">
            <div class="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-white text-2xl font-black text-[#075b34]">
              {{ inisial }}
            </div>

            <div>
              <div class="mb-2 flex flex-wrap items-center gap-2">
                <span class="rounded-full bg-white/15 px-3 py-1 text-xs font-bold">{{ formatJenjang(kader.jenjang) }}</span>

                <span v-if="kader.level" class="rounded-full bg-white/15 px-3 py-1 text-xs font-bold">{{ kader.level }}</span>

                <span :class="['rounded-full px-3 py-1 text-xs font-bold', statusClass]">● {{ kader.statusKader }}</span>
              </div>

              <h1 class="text-2xl font-black sm:text-3xl">{{ kader.nama }}</h1>

              <p class="mt-2 text-sm text-green-100">{{ kader.komisariat || '-' }} • {{ kader.kampus || '-' }}</p>
            </div>
          </div>

          <div v-if="auth.can('canEdit')" class="flex flex-wrap gap-2">
            <button class="rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#075b34] transition hover:bg-green-50" @click="bukaEdit">
              Edit Data Kader
            </button>

            <button
              class="rounded-xl border border-white/40 px-5 py-3 text-sm font-bold text-white transition hover:bg-white/10 disabled:opacity-60"
              :disabled="mutasiLoading"
              @click="lakukanMutasi"
            >
              {{ mutasiLoading ? 'Memproses…' : 'Mutasi' }}
            </button>
          </div>
        </div>
      </section>

      <!-- QUICK INFO -->
      <section class="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div class="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <p class="text-xs font-semibold text-gray-400">JENJANG</p>

          <p class="mt-2 text-lg font-black text-gray-800">{{ formatJenjang(kader.jenjang) }}</p>

          <p v-if="kader.level" class="mt-1 text-xs font-semibold text-[#075b34]">{{ kader.level }}</p>
        </div>

        <div class="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <p class="text-xs font-semibold text-gray-400">PEMBINAAN</p>

          <p class="mt-2 text-lg font-black text-gray-800">{{ kader.statusPembinaan || '-' }}</p>
        </div>

        <div class="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <p class="text-xs font-semibold text-gray-400">MK KHOS (HADIR)</p>

          <template v-if="riwayat">
            <p class="mt-2 text-lg font-black text-gray-800">{{ totalKhosHadir }} / {{ totalKhosPertemuan }}</p>

            <p class="mt-1 text-xs text-gray-400">{{ kelompokAktif ? kelompokAktif.nama : 'Tidak di kelompok aktif' }}</p>
          </template>

          <p v-else class="mt-2 text-lg font-black text-gray-300">—</p>
        </div>

        <div class="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <p class="text-xs font-semibold text-gray-400">MK KLASIKAL (HADIR)</p>

          <p v-if="riwayat" class="mt-2 text-lg font-black text-gray-800">{{ totalKlasikalHadir }}</p>

          <p v-else class="mt-2 text-lg font-black text-gray-300">—</p>
        </div>
      </section>

      <!-- CONTENT -->
      <section class="mt-5 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
        <div class="flex overflow-x-auto border-b border-gray-100 px-5">
          <button
            v-for="tab in tabs"
            :key="tab.id"
            :class="[
              'whitespace-nowrap border-b-2 px-4 py-4 text-sm font-bold transition',
              activeTab === tab.id ? 'border-[#075b34] text-[#075b34]' : 'border-transparent text-gray-400 hover:text-gray-700',
            ]"
            @click="activeTab = tab.id"
          >
            {{ tab.label }}
          </button>
        </div>

        <!-- PROFIL -->
        <div v-if="activeTab === 'profil'" class="p-6">
          <div class="mb-6">
            <h2 class="font-black text-gray-800">Informasi Kader</h2>

            <p class="mt-1 text-sm text-gray-400">Data dasar kader KAMMI Semarang.</p>
          </div>

          <div class="grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
            <div v-for="field in [
              ['ASAL KAMPUS', kader.kampus],
              ['FAKULTAS', kader.fakultas],
              ['JURUSAN', kader.jurusan],
              ['ANGKATAN', kader.angkatan],
              ['KOMISARIAT', kader.komisariat],
              ['JENIS KELAMIN', kader.jenisKelamin],
              ['STATUS KADER', kader.statusKader],
              ['STATUS PEMBINAAN', kader.statusPembinaan],
              ['KEMAUAN BERPERAN', kader.kemauanBerperan],
              ['LEVEL', kader.level],
            ]" :key="field[0]">
              <p class="text-xs font-semibold text-gray-400">{{ field[0] }}</p>

              <p class="mt-1 font-bold text-gray-700">{{ field[1] || '-' }}</p>
            </div>

            <div>
              <p class="text-xs font-semibold text-gray-400">PEMANDU</p>

              <p v-if="!pemandu" class="mt-1 font-bold text-gray-700">-</p>

              <RouterLink v-else-if="pemandu.nama" :to="`/kader/${pemandu.id}`" class="mt-1 block font-bold text-[#075b34] hover:underline">
                {{ pemandu.nama }}
              </RouterLink>

              <p v-else class="mt-1 text-sm font-bold text-amber-600">Pemandu tidak operasional (Mutasi) — perlu ditinjau</p>
            </div>

            <div>
              <p class="text-xs font-semibold text-gray-400">PERAN</p>

              <div v-if="daftarPeran.length" class="mt-2 flex flex-wrap gap-2">
                <span v-for="peran in daftarPeran" :key="peran" class="rounded-full bg-green-50 px-3 py-1 text-xs font-bold text-[#075b34]">
                  {{ peran }}
                </span>
              </div>

              <p v-else class="mt-1 font-bold text-gray-700">Kader</p>
            </div>
          </div>

          <p class="mt-8 text-xs text-gray-400">Terakhir diperbarui {{ formatTanggal(kader.updatedAt) }} · versi {{ kader.version }}</p>
        </div>

        <!-- PEMBINAAN -->
        <div v-if="activeTab === 'pembinaan'" class="p-6">
          <div class="mb-6">
            <h2 class="font-black text-gray-800">Pembinaan Kader</h2>

            <p class="mt-1 text-sm text-gray-400">Riwayat MK Khos, catatan perkembangan, dan MK Klasikal.</p>
          </div>

          <div v-if="!bolehLihatRiwayat" class="rounded-2xl border border-dashed border-gray-200 p-8 text-center text-sm text-gray-500">
            Riwayat pembinaan hanya dapat dilihat oleh Admin dan Member komisariat kader ini.
          </div>

          <div v-else-if="riwayatError" class="rounded-2xl border border-red-100 bg-red-50 p-6 text-sm text-red-700">
            {{ riwayatError.message }}
          </div>

          <div v-else-if="!riwayat" class="p-8 text-center text-sm text-gray-400">Memuat riwayat…</div>

          <div v-else class="grid gap-5 lg:grid-cols-2">
            <!-- KHOS -->
            <div class="rounded-2xl border border-gray-100 bg-gray-50/60 p-5">
              <p class="text-xs font-bold text-[#075b34]">MK KHOS</p>

              <h3 class="mt-2 font-black text-gray-800">Kelompok yang diikuti</h3>

              <p v-if="!riwayat.khos.length" class="mt-4 text-sm text-gray-400">Belum pernah tergabung di kelompok MK Khos.</p>

              <div v-for="k in riwayat.khos" :key="k.kelompokId" class="mt-4 rounded-xl border border-gray-100 bg-white p-4">
                <div class="flex items-start justify-between gap-3">
                  <div>
                    <p class="font-bold text-gray-800">{{ k.nama }}</p>

                    <p class="text-xs text-gray-400">
                      Pemandu: {{ k.pemandu.nama || '-' }} · {{ formatTanggal(k.tanggalMasuk) }} – {{ k.aktif ? 'sekarang' : formatTanggal(k.tanggalKeluar) }}
                    </p>
                  </div>

                  <span :class="['rounded-full px-2 py-1 text-[11px] font-bold', k.aktif ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500']">
                    {{ k.aktif ? 'Aktif' : 'Selesai' }}
                  </span>
                </div>

                <p class="mt-3 text-xs text-gray-500">
                  Hadir {{ k.kehadiran.hadir }} · Izin {{ k.kehadiran.izin }} · Sakit {{ k.kehadiran.sakit }} · Alpa {{ k.kehadiran.alpa }}
                  (dari {{ k.kehadiran.totalPertemuan }} pertemuan)
                </p>

                <p v-if="k.alasanKeluar" class="mt-1 text-xs italic text-gray-400">{{ k.alasanKeluar }}</p>
              </div>

              <h3 class="mt-6 font-black text-gray-800">Catatan perkembangan</h3>

              <p v-if="!riwayat.perkembangan.length" class="mt-2 text-sm text-gray-400">Belum ada catatan.</p>

              <div v-for="e in riwayat.perkembangan" :key="e.id" class="mt-3 border-l-2 border-[#075b34] pl-3">
                <p class="text-xs font-semibold text-gray-400">{{ formatTanggal(e.tanggal) }} · {{ e.kelompok }} · {{ e.dicatatOleh || '-' }}</p>

                <p class="mt-1 whitespace-pre-line text-sm text-gray-700">{{ e.catatan }}</p>
              </div>
            </div>

            <!-- KLASIKAL -->
            <div class="rounded-2xl border border-gray-100 bg-gray-50/60 p-5">
              <p class="text-xs font-bold text-[#075b34]">MK KLASIKAL</p>

              <h3 class="mt-2 font-black text-gray-800">Kegiatan yang diikuti</h3>

              <p v-if="!riwayat.klasikal.length" class="mt-4 text-sm text-gray-400">Belum terdaftar di kegiatan MK Klasikal.</p>

              <div v-for="p in riwayat.klasikal" :key="p.pengajuanId" class="mt-4 rounded-xl border border-gray-100 bg-white p-4">
                <div class="flex items-start justify-between gap-3">
                  <div>
                    <p class="font-bold text-gray-800">{{ p.namaKegiatan }}</p>

                    <p class="text-xs text-gray-400">{{ p.kode }} · {{ p.materi }} · {{ formatTanggal(p.tanggal) }}</p>
                  </div>

                  <span
                    :class="[
                      'rounded-full px-2 py-1 text-[11px] font-bold',
                      p.hadir === true ? 'bg-green-50 text-green-700' : p.hadir === false ? 'bg-red-50 text-red-700' : 'bg-gray-100 text-gray-500',
                    ]"
                  >
                    {{ p.hadir === true ? 'Hadir' : p.hadir === false ? 'Tidak hadir' : 'Terjadwal' }}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- KADERISASI -->
        <div v-if="activeTab === 'kaderisasi'" class="p-6">
          <div>
            <h2 class="font-black text-gray-800">Progress Kaderisasi</h2>

            <p class="mt-1 text-sm text-gray-400">Jenjang, level, dan peran kader.</p>
          </div>

          <div class="mt-6 rounded-2xl border border-green-100 bg-green-50/50 p-6">
            <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p class="text-xs font-bold text-[#075b34]">JENJANG SAAT INI</p>

                <p class="mt-2 text-3xl font-black text-gray-800">{{ formatJenjang(kader.jenjang) }}</p>
              </div>

              <div class="rounded-2xl bg-white px-6 py-4 text-center shadow-sm">
                <p class="text-xs text-gray-400">Level Saat Ini</p>

                <p class="mt-1 font-black text-[#075b34]">{{ kader.level || 'Belum ditetapkan' }}</p>
              </div>
            </div>
          </div>

          <div class="mt-7">
            <h3 class="font-black text-gray-800">Peran Kaderisasi</h3>

            <div class="mt-4 flex flex-wrap gap-3">
              <span class="rounded-xl bg-gray-100 px-4 py-3 text-sm font-bold text-gray-600">Kader</span>

              <span v-if="kader.peran?.pemandu" class="rounded-xl bg-green-50 px-4 py-3 text-sm font-bold text-[#075b34]">Pemandu</span>

              <span v-if="kader.peran?.instruktur" class="rounded-xl bg-blue-50 px-4 py-3 text-sm font-bold text-blue-700">Instruktur</span>
            </div>

            <p class="mt-4 max-w-3xl text-sm leading-6 text-gray-500">
              Pemandu dan Instruktur adalah dua peran terpisah yang ditetapkan pengelola kaderisasi, minimal jenjang AB 2. Jenjang
              tidak otomatis memberikan peran.
            </p>
          </div>
        </div>
      </section>
    </template>

    <KaderFormModal :open="showEdit" :kader="kader" :referensi="referensi" @close="showEdit = false" @saved="onSaved" @reload="onReload" />
  </div>
</template>
