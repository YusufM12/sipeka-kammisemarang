<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import { formatJenjang, formatTanggal } from '@/api/khos'
import { KATEGORI_PERHATIAN, getRingkasan } from '@/api/monitoring'
import { listPengajuan, todayWib } from '@/api/pengajuan'
import { useAuthStore } from '@/stores/auth'

/*
|--------------------------------------------------------------------------
| DASHBOARD (ringkasan dari /api/monitoring/ringkasan)
|--------------------------------------------------------------------------
| Admin: seluruh KAMMI Semarang. Member: komisariat akunnya sebagai fokus
| (Member boleh melihat komisariat lain di halaman Monitoring).
*/

const router = useRouter()
const auth = useAuthStore()

const today = todayWib()

const r = ref(null)
const batas = ref({})
const jadwal = ref([])
const loading = ref(true)
const loadError = ref(null)

// Fokus dashboard: Admin semua komisariat, Member komisariat akunnya.
const fokus = computed(() => (auth.isAdmin ? '' : auth.user?.komisariat || ''))

async function load() {
  loading.value = true

  loadError.value = null

  try {
    const [ringkasan, terjadwal] = await Promise.all([
      getRingkasan(fokus.value),
      listPengajuan({ status: 'Disetujui', dari: today, komisariat: fokus.value, limit: 100 }).catch(() => ({ data: [] })),
    ])

    r.value = ringkasan.data

    batas.value = ringkasan.batas

    jadwal.value = [...terjadwal.data].sort((a, b) => a.tanggal.localeCompare(b.tanggal)).slice(0, 5)
  } catch (err) {
    loadError.value = err
  } finally {
    loading.value = false
  }
}

onMounted(load)

const cakupan = computed(() => (auth.isAdmin ? 'KAMMI Semarang' : auth.user?.komisariat || 'komisariat Anda'))

const tanggalHariIni = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${today}T00:00:00`))

const jenjang = computed(() => {
  const list = r.value?.kader.perJenjang || []

  const total = r.value?.kader.total || 1

  return ['AB1', 'AB2', 'AB3'].map((j) => {
    const jumlah = list.find((x) => x.jenjang === j)?.jumlah || 0

    return { id: j, label: formatJenjang(j), jumlah, persen: Math.round((jumlah / total) * 100) }
  })
})

const jenjangKosong = computed(() => r.value?.kader.perJenjang.find((x) => x.jenjang === 'Belum diketahui')?.jumlah || 0)

// Daftar hal yang perlu ditindaklanjuti (hanya yang > 0).
const perhatian = computed(() => {
  if (!r.value) return []

  const d = r.value

  const kat = d.perhatian.perKategori

  const items = [
    { n: d.pengajuanMk.menunggu, label: 'pengajuan MK Klasikal menunggu diproses', to: '/pengajuan', hanyaAdmin: true },
    { n: d.pengajuanMk.perluRevisi, label: 'pengajuan perlu revisi', to: '/pengajuan' },
    { n: d.khos.kelompokTanpaPertemuan, label: `kelompok MK Khos tanpa pertemuan > ${batas.value.hariTanpaPertemuan} hari`, to: '/monitoring' },
    { n: d.pemandu.bebanBerlebih, label: `Pemandu melebihi rasio 1:${batas.value.maksMenteePemandu}`, to: '/monitoring' },
    { n: kat.KEHADIRAN_RENDAH, label: `kader ${KATEGORI_PERHATIAN.KEHADIRAN_RENDAH.label.toLowerCase()}`, to: '/monitoring' },
    { n: kat.TANPA_PEMANDU, label: 'kader belum punya Pemandu', to: '/monitoring' },
    { n: kat.PEMANDU_TIDAK_OPERASIONAL, label: 'kader dengan Pemandu tidak operasional', to: '/monitoring' },
    { n: kat.STATUS_TIDAK_AKTIF + kat.STATUS_KURANG_AKTIF, label: 'kader kurang / tidak aktif', to: '/monitoring' },
    { n: kat.BELUM_DIVERIFIKASI + kat.JENJANG_KOSONG, label: 'data kader belum lengkap', to: '/monitoring' },
  ]

  return items.filter((i) => i.n > 0 && (!i.hanyaAdmin || auth.isAdmin))
})
</script>

<template>
  <div class="mx-auto max-w-7xl">
    <!-- HEADER -->
    <section class="flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <p class="text-sm font-semibold text-[#075b34]">Dashboard</p>
        <h1 class="mt-1 text-2xl font-black text-gray-800">Assalamu'alaikum, {{ auth.displayName }} 👋</h1>
        <p class="mt-1 max-w-2xl text-sm leading-6 text-gray-500">Ringkasan kondisi kaderisasi {{ cakupan }}.</p>
      </div>
      <p class="text-sm font-semibold text-gray-500">{{ tanggalHariIni }}</p>
    </section>

    <!-- HERO -->
    <section class="relative mt-6 overflow-hidden rounded-3xl bg-[#075b34] p-6 text-white shadow-sm lg:p-8">
      <div class="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/5"></div>
      <div class="absolute -bottom-20 right-28 h-44 w-44 rounded-full bg-white/5"></div>

      <div class="relative">
        <p class="text-xs font-bold uppercase tracking-wider text-green-100">Kondisi Kaderisasi</p>
        <h2 class="mt-2 max-w-2xl text-2xl font-black leading-tight lg:text-3xl">
          <template v-if="loading">Memuat ringkasan…</template>
          <template v-else-if="r">{{ r.kader.total }} kader · {{ r.kader.persenPembinaan }}% ikut pembinaan</template>
          <template v-else>Ringkasan belum dapat dimuat</template>
        </h2>
        <p class="mt-3 max-w-xl text-sm leading-6 text-green-100">Gambaran singkat. Buka Monitoring untuk rincian kader dan kelompok yang perlu ditindaklanjuti.</p>

        <div class="mt-6 flex flex-wrap gap-3">
          <button class="rounded-xl bg-white px-4 py-2.5 text-sm font-black text-[#075b34] hover:bg-green-50" @click="router.push('/kader')">Database Kader</button>
          <button class="hero-btn" @click="router.push('/monitoring')">Lihat Monitoring</button>
          <button class="hero-btn" @click="router.push('/pengajuan')">
            {{ auth.isAdmin ? 'Cek Pengajuan' : 'Ajukan MK Klasikal' }}
            <span v-if="auth.isAdmin && r?.pengajuanMk.menunggu" class="ml-1 rounded-full bg-white px-2 text-xs text-[#075b34]">{{ r.pengajuanMk.menunggu }}</span>
          </button>
        </div>
      </div>
    </section>

    <div v-if="loadError" class="mt-6 rounded-2xl border border-red-100 bg-red-50 p-6 text-center">
      <p class="font-bold text-red-700">{{ loadError.message }}</p>
      <button v-if="!loadError.isForbidden" class="mt-3 rounded-xl bg-[#075b34] px-4 py-2 text-sm font-bold text-white" @click="load">Coba lagi</button>
    </div>

    <template v-else-if="r">
      <!-- SUMMARY CARDS -->
      <section class="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article class="card">
          <p class="card-lbl">Total Kader</p>
          <p class="mt-2 text-3xl font-black text-gray-800">{{ r.kader.total }}</p>
          <p class="mt-1 text-xs text-gray-400">{{ r.kader.aktif }} aktif · {{ r.kader.kurangAktif + r.kader.tidakAktif }} kurang/tidak aktif</p>
          <button class="card-link" @click="router.push('/kader')">Lihat Database Kader →</button>
        </article>

        <article class="card">
          <p class="card-lbl">Pemandu</p>
          <p class="mt-2 text-3xl font-black text-[#075b34]">{{ r.kader.pemandu }}</p>
          <p class="mt-1 text-xs text-gray-400">{{ r.kader.instruktur }} instruktur · {{ r.kader.punyaPemandu }} kader ber-Pemandu</p>
          <button class="card-link" @click="router.push('/pemandu')">Lihat Pemandu →</button>
        </article>

        <article class="card">
          <p class="card-lbl">MK Khos Aktif</p>
          <p class="mt-2 text-3xl font-black text-[#075b34]">{{ r.khos.kelompokAktif }}</p>
          <p class="mt-1 text-xs text-gray-400">{{ r.khos.anggotaAktif }} binaan · {{ r.khos.pertemuanPeriode }} pertemuan dalam {{ batas.hariTanpaPertemuan }} hari</p>
          <button class="card-link" @click="router.push('/mk-khos')">Lihat MK Khos →</button>
        </article>

        <article class="card">
          <p class="card-lbl">MK Klasikal</p>
          <p class="mt-2 text-3xl font-black text-[#075b34]">{{ r.pengajuanMk.disetujui }}</p>
          <p class="mt-1 text-xs text-gray-400">terjadwal · {{ r.pengajuanMk.selesai }} selesai · {{ r.pengajuanMk.menunggu }} menunggu</p>
          <button class="card-link" @click="router.push('/mk-klasikal')">Lihat MK Klasikal →</button>
        </article>
      </section>

      <!-- DISTRIBUSI & PEMBINAAN -->
      <section class="mt-6 grid gap-4 lg:grid-cols-3">
        <div class="card lg:col-span-2">
          <h2 class="font-black text-gray-800">Distribusi Jenjang</h2>
          <p class="mt-1 text-xs text-gray-400">Kader operasional (tidak termasuk Mutasi).</p>
          <div class="mt-5 grid gap-3 sm:grid-cols-3">
            <div v-for="j in jenjang" :key="j.id" class="rounded-xl border border-gray-100 p-4">
              <p class="text-xs font-bold text-gray-400">{{ j.label }}</p>
              <p class="mt-1 text-2xl font-black text-gray-800">{{ j.jumlah }}</p>
              <div class="mt-3 h-2 rounded-full bg-gray-100"><div class="h-2 rounded-full bg-[#075b34]" :style="{ width: `${j.persen}%` }"></div></div>
              <p class="mt-1 text-[11px] text-gray-400">{{ j.persen }}%</p>
            </div>
          </div>
          <p v-if="jenjangKosong" class="mt-3 text-xs font-semibold text-amber-700">{{ jenjangKosong }} kader belum diketahui jenjangnya.</p>
        </div>

        <div class="card">
          <h2 class="font-black text-gray-800">Pembinaan</h2>
          <p class="mt-1 text-xs text-gray-400">Kader yang mengikuti pembinaan.</p>
          <div class="mt-5 flex items-center gap-5">
            <div class="relative flex h-24 w-24 shrink-0 items-center justify-center rounded-full" :style="{ background: `conic-gradient(#075b34 ${r.kader.persenPembinaan * 3.6}deg, #f3f4f6 0deg)` }">
              <div class="flex h-18 w-18 items-center justify-center rounded-full bg-white text-xl font-black text-[#075b34]">{{ r.kader.persenPembinaan }}%</div>
            </div>
            <div class="text-sm">
              <p class="font-bold text-gray-700">{{ r.kader.ikutPembinaan }} ikut</p>
              <p class="text-gray-400">{{ r.kader.total - r.kader.ikutPembinaan }} belum</p>
            </div>
          </div>
        </div>
      </section>

      <!-- BOTTOM -->
      <section class="mt-6 grid gap-4 lg:grid-cols-2">
        <div class="card">
          <div class="flex items-center justify-between">
            <h2 class="font-black text-gray-800">Jadwal MK Klasikal Terdekat</h2>
            <RouterLink to="/mk-klasikal" class="text-xs font-black text-[#075b34] hover:underline">Semua →</RouterLink>
          </div>

          <div class="mt-4 divide-y divide-gray-100">
            <div v-for="p in jadwal" :key="p.id" class="flex items-center gap-4 py-3">
              <div class="w-14 shrink-0 rounded-xl bg-green-50 py-1.5 text-center">
                <p class="text-lg font-black leading-none text-[#075b34]">{{ p.tanggal.slice(8, 10) }}</p>
                <p class="text-[10px] font-bold uppercase text-[#075b34]">{{ formatTanggal(p.tanggal, 'short').split(' ')[1] }}</p>
              </div>
              <div class="min-w-0 flex-1">
                <p class="truncate text-sm font-bold text-gray-800">{{ p.namaKegiatan }}</p>
                <p class="truncate text-xs text-gray-400">{{ p.materi }} · {{ p.komisariat }}{{ p.waktu ? ` · ${p.waktu}` : '' }}</p>
              </div>
              <span v-if="p.tanggal === today" class="rounded-full bg-[#075b34] px-2 py-0.5 text-[10px] font-bold text-white">HARI INI</span>
            </div>
            <p v-if="!jadwal.length" class="py-8 text-center text-sm text-gray-400">Belum ada MK Klasikal terjadwal.</p>
          </div>
        </div>

        <div class="card">
          <h2 class="font-black text-gray-800">Perlu Tindak Lanjut</h2>
          <div class="mt-4 space-y-2">
            <RouterLink v-for="i in perhatian" :key="i.label" :to="i.to" class="flex items-center gap-3 rounded-xl border border-gray-100 px-4 py-3 hover:border-red-200 hover:bg-red-50/40">
              <span class="min-w-10 rounded-lg bg-red-50 px-2 py-1 text-center text-sm font-black text-[#d8232a]">{{ i.n }}</span>
              <span class="text-sm font-semibold text-gray-700">{{ i.label }}</span>
            </RouterLink>
            <p v-if="!perhatian.length" class="py-8 text-center text-sm text-gray-400">Tidak ada yang perlu ditindaklanjuti. 👍</p>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
@reference "../assets/main.css";

.card {
  @apply rounded-2xl border border-gray-100 bg-white p-5 shadow-sm;
}

.card-lbl {
  @apply text-xs font-bold uppercase text-gray-400;
}

.card-link {
  @apply mt-4 text-xs font-black text-[#075b34] hover:underline;
}

.hero-btn {
  @apply rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-black text-white transition hover:bg-white/20;
}
</style>
