<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import { formatJenjang, formatTanggal } from '@/api/khos'
import {
  KATEGORI_PERHATIAN,
  getBebanPemandu,
  getKandidatLevel,
  getRingkasan,
  labelAlasanKelompok,
  listKelompokTindakLanjut,
  listPerhatian,
} from '@/api/monitoring'
import KomisariatScope from '@/components/monitoring/KomisariatScope.vue'
import { useAuthStore } from '@/stores/auth'

/*
|--------------------------------------------------------------------------
| MONITORING KADERISASI (data dari /api/monitoring/*)
|--------------------------------------------------------------------------
| Kriteria & ambang mengikuti keputusan 2G (dikirim API lewat `batas`).
| Semua akun melihat semua komisariat (boleh filter). Pilihan awal:
| Admin = semua, Member = komisariat akunnya.
*/

const router = useRouter()
const auth = useAuthStore()

const komisariat = ref(auth.isAdmin ? '' : auth.user?.komisariat || '')
const activeTab = ref('perhatian')

const ringkasan = ref(null)
const batas = ref({})
const loading = ref(false)
const loadError = ref(null)

// Data per tab (dimuat saat tab dibuka / cakupan berubah).
const tab = ref({ data: null, loading: false, error: null, extra: null })
const kategori = ref('')
const page = ref(1)
const pagination = ref({ total: 0, totalPages: 0 })

const tabs = [
  { id: 'perhatian', label: 'Kader Perlu Perhatian' },
  { id: 'kelompok', label: 'Kelompok MK Khos' },
  { id: 'pemandu', label: 'Beban Pemandu' },
  { id: 'level', label: 'Kandidat Level AB 1' },
]

let ringkasanSeq = 0

async function loadRingkasan() {
  const seq = ++ringkasanSeq

  loading.value = true

  loadError.value = null

  try {
    const r = await getRingkasan(komisariat.value)

    if (seq !== ringkasanSeq) return

    ringkasan.value = r.data

    batas.value = r.batas
  } catch (err) {
    if (seq !== ringkasanSeq) return

    loadError.value = err

    ringkasan.value = null
  } finally {
    if (seq === ringkasanSeq) loading.value = false
  }
}

// Hanya respons dari permintaan terakhir yang dipakai
// (ganti tab/filter cepat tidak menimpa dengan data lama).
let tabSeq = 0

async function loadTab() {
  const k = komisariat.value

  const seq = ++tabSeq

  const next = { data: null, loading: true, error: null, extra: null }

  tab.value = next

  try {
    if (activeTab.value === 'perhatian') {
      const r = await listPerhatian({ komisariat: k, kategori: kategori.value, page: page.value, limit: 25 })

      if (seq === tabSeq) pagination.value = r.pagination

      next.data = r.data
    } else if (activeTab.value === 'kelompok') {
      const r = await listKelompokTindakLanjut(k)

      next.data = r.data

      if (seq === tabSeq) batas.value = { ...batas.value, ...r.batas }
    } else if (activeTab.value === 'pemandu') {
      const r = await getBebanPemandu(k)

      next.data = r.data

      next.extra = r.ringkasan
    } else {
      const r = await getKandidatLevel(k)

      next.data = r.data

      next.extra = { syarat: r.syaratKuantitatif, catatan: r.catatan }
    }
  } catch (err) {
    next.error = err
  }

  next.loading = false

  if (seq === tabSeq) tab.value = { ...next }
}

watch(
  komisariat,
  () => {
    page.value = 1

    loadRingkasan()

    loadTab()
  },
  { immediate: true },
)

watch(activeTab, () => {
  page.value = 1

  loadTab()
})

watch(kategori, () => {
  page.value = 1

  loadTab()
})

watch(page, (value, old) => {
  if (value !== old && activeTab.value === 'perhatian') loadTab()
})

const kader = computed(() => ringkasan.value?.kader)

const jenjangBars = computed(() => {
  const k = kader.value

  if (!k) return []

  const total = k.total || 1

  return k.perJenjang.map((j) => ({ ...j, label: j.jenjang === 'Belum diketahui' ? j.jenjang : formatJenjang(j.jenjang), persen: Math.round((j.jumlah / total) * 100) }))
})

const statusBars = computed(() => {
  const k = kader.value

  if (!k) return []

  const total = k.total || 1

  return [
    { label: 'Aktif', jumlah: k.aktif, cls: 'bg-[#075b34]' },
    { label: 'Kurang Aktif', jumlah: k.kurangAktif, cls: 'bg-amber-400' },
    { label: 'Tidak Aktif', jumlah: k.tidakAktif, cls: 'bg-red-500' },
    { label: 'Belum Diverifikasi', jumlah: k.belumDiverifikasi, cls: 'bg-slate-400' },
  ].map((s) => ({ ...s, persen: Math.round((s.jumlah / total) * 100) }))
})

const kategoriChips = computed(() =>
  Object.entries(KATEGORI_PERHATIAN).map(([id, v]) => ({ id, label: v.label, jumlah: ringkasan.value?.perhatian.perKategori[id] ?? 0 })),
)
</script>

<template>
  <div class="mx-auto max-w-7xl">
    <!-- HEADER -->
    <section class="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div>
        <p class="text-sm font-semibold text-[#075b34]">Kaderisasi</p>
        <h1 class="mt-1 text-2xl font-black text-gray-800">Monitoring Kaderisasi</h1>
        <p class="mt-1 max-w-2xl text-sm text-gray-500">Pantau kondisi kader, pembinaan, MK Khos, dan beban Pemandu KAMMI Semarang.</p>
      </div>

      <KomisariatScope v-model="komisariat" />
    </section>

    <div v-if="loadError" class="mt-6 rounded-2xl border border-red-100 bg-red-50 p-8 text-center">
      <p class="font-bold text-red-700">{{ loadError.message }}</p>
      <button v-if="!loadError.isForbidden" class="mt-4 rounded-xl bg-[#075b34] px-4 py-2 text-sm font-bold text-white" @click="loadRingkasan">Coba lagi</button>
    </div>

    <template v-else>
      <!-- SUMMARY -->
      <section class="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div class="card">
          <p class="card-lbl">Kader</p>
          <p class="mt-2 text-3xl font-black text-gray-800">{{ loading ? '…' : kader?.total ?? 0 }}</p>
          <p class="mt-1 text-xs text-gray-400">{{ kader?.aktif ?? 0 }} aktif · {{ kader?.persenPembinaan ?? 0 }}% ikut pembinaan</p>
        </div>

        <button type="button" class="card text-left transition hover:border-red-200" @click="(activeTab = 'perhatian'), (kategori = '')">
          <p class="card-lbl">Perlu Perhatian</p>
          <p class="mt-2 text-3xl font-black text-[#d8232a]">{{ loading ? '…' : ringkasan?.perhatian.total ?? 0 }}</p>
          <p class="mt-1 text-xs text-gray-400">Kader dengan minimal satu catatan</p>
        </button>

        <button type="button" class="card text-left transition hover:border-green-200" @click="activeTab = 'kelompok'">
          <p class="card-lbl">MK Khos Aktif</p>
          <p class="mt-2 text-3xl font-black text-[#075b34]">{{ loading ? '…' : ringkasan?.khos.kelompokAktif ?? 0 }}</p>
          <p class="mt-1 text-xs text-gray-400">
            {{ ringkasan?.khos.anggotaAktif ?? 0 }} binaan ·
            <span :class="ringkasan?.khos.kelompokTanpaPertemuan ? 'font-bold text-[#d8232a]' : ''">{{ ringkasan?.khos.kelompokTanpaPertemuan ?? 0 }} tanpa pertemuan {{ batas.hariTanpaPertemuan }} hari</span>
          </p>
        </button>

        <button type="button" class="card text-left transition hover:border-green-200" @click="activeTab = 'pemandu'">
          <p class="card-lbl">Pemandu</p>
          <p class="mt-2 text-3xl font-black text-[#075b34]">{{ loading ? '…' : kader?.pemandu ?? 0 }}</p>
          <p class="mt-1 text-xs text-gray-400">
            <span :class="ringkasan?.pemandu.bebanBerlebih ? 'font-bold text-[#d8232a]' : ''">{{ ringkasan?.pemandu.bebanBerlebih ?? 0 }} melebihi 1:{{ batas.maksMenteePemandu }}</span>
            · {{ kader?.tanpaPemandu ?? 0 }} kader tanpa Pemandu
          </p>
        </button>
      </section>

      <!-- OVERVIEW -->
      <section class="mt-6 grid gap-4 lg:grid-cols-3">
        <div class="card">
          <h2 class="font-black text-gray-800">Distribusi Jenjang</h2>
          <div class="mt-4 space-y-3">
            <div v-for="j in jenjangBars" :key="j.jenjang">
              <div class="flex justify-between text-xs font-bold text-gray-600"><span>{{ j.label }}</span><span>{{ j.jumlah }} · {{ j.persen }}%</span></div>
              <div class="mt-1 h-2 rounded-full bg-gray-100"><div class="h-2 rounded-full bg-[#075b34]" :style="{ width: `${j.persen}%` }"></div></div>
            </div>
            <p v-if="!jenjangBars.length" class="text-sm text-gray-400">Belum ada data.</p>
          </div>
        </div>

        <div class="card">
          <h2 class="font-black text-gray-800">Status Kader</h2>
          <div class="mt-4 space-y-3">
            <div v-for="s in statusBars" :key="s.label">
              <div class="flex justify-between text-xs font-bold text-gray-600"><span>{{ s.label }}</span><span>{{ s.jumlah }} · {{ s.persen }}%</span></div>
              <div class="mt-1 h-2 rounded-full bg-gray-100"><div :class="['h-2 rounded-full', s.cls]" :style="{ width: `${s.persen}%` }"></div></div>
            </div>
          </div>
        </div>

        <div class="card">
          <h2 class="font-black text-gray-800">Pengajuan MK Klasikal</h2>
          <div class="mt-4 grid grid-cols-2 gap-3 text-center">
            <RouterLink to="/pengajuan" class="rounded-xl bg-amber-50 p-3">
              <p class="text-xl font-black text-amber-700">{{ ringkasan?.pengajuanMk.menunggu ?? 0 }}</p>
              <p class="text-[10px] font-bold text-amber-700">MENUNGGU</p>
            </RouterLink>
            <RouterLink to="/pengajuan" class="rounded-xl bg-orange-50 p-3">
              <p class="text-xl font-black text-orange-700">{{ ringkasan?.pengajuanMk.perluRevisi ?? 0 }}</p>
              <p class="text-[10px] font-bold text-orange-700">PERLU REVISI</p>
            </RouterLink>
            <RouterLink to="/mk-klasikal" class="rounded-xl bg-green-50 p-3">
              <p class="text-xl font-black text-green-700">{{ ringkasan?.pengajuanMk.disetujui ?? 0 }}</p>
              <p class="text-[10px] font-bold text-green-700">TERJADWAL</p>
            </RouterLink>
            <RouterLink to="/mk-klasikal" class="rounded-xl bg-gray-50 p-3">
              <p class="text-xl font-black text-gray-700">{{ ringkasan?.pengajuanMk.selesai ?? 0 }}</p>
              <p class="text-[10px] font-bold text-gray-500">SELESAI</p>
            </RouterLink>
          </div>
        </div>
      </section>

      <!-- DETAIL -->
      <section class="mt-6 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
        <div class="flex overflow-x-auto border-b border-gray-100 px-5">
          <button
            v-for="t in tabs"
            :key="t.id"
            :class="['whitespace-nowrap border-b-2 px-4 py-4 text-sm font-bold transition', activeTab === t.id ? 'border-[#075b34] text-[#075b34]' : 'border-transparent text-gray-400 hover:text-gray-700']"
            @click="activeTab = t.id"
          >
            {{ t.label }}
          </button>
        </div>

        <div class="p-6">
          <!-- filter kategori perhatian -->
          <div v-if="activeTab === 'perhatian'" class="mb-5 flex flex-wrap gap-2">
            <button :class="['chip', !kategori ? 'chip-on' : '']" @click="kategori = ''">Semua · {{ ringkasan?.perhatian.total ?? 0 }}</button>
            <button v-for="c in kategoriChips" :key="c.id" :class="['chip', kategori === c.id ? 'chip-on' : '']" @click="kategori = c.id">
              {{ c.label }} · {{ c.jumlah }}
            </button>
          </div>

          <p v-if="tab.loading" class="py-10 text-center text-sm text-gray-400">Memuat…</p>
          <p v-else-if="tab.error" class="py-10 text-center text-sm font-semibold text-red-600">{{ tab.error.message }}</p>

          <!-- KADER PERHATIAN -->
          <template v-else-if="activeTab === 'perhatian'">
            <div class="divide-y divide-gray-100">
              <div v-for="k in tab.data" :key="k.id" class="flex cursor-pointer flex-col gap-2 py-3 hover:bg-gray-50 sm:flex-row sm:items-center" @click="router.push(`/kader/${k.id}`)">
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm font-bold text-gray-800">{{ k.nama }}</p>
                  <p class="text-xs text-gray-400">{{ formatJenjang(k.jenjang) }} · {{ k.komisariat || '-' }} · Pemandu: {{ k.pemandu?.nama || '-' }}</p>
                </div>
                <div class="flex flex-wrap gap-1.5">
                  <span v-for="a in k.alasan" :key="a" :class="['rounded-lg px-2 py-0.5 text-[11px] font-bold', KATEGORI_PERHATIAN[a]?.cls]">{{ KATEGORI_PERHATIAN[a]?.label || a }}</span>
                </div>
              </div>
            </div>

            <p v-if="!tab.data?.length" class="py-10 text-center text-sm text-gray-400">Tidak ada kader dalam kategori ini. 👍</p>

            <div v-if="pagination.totalPages > 1" class="mt-4 flex items-center justify-between text-xs text-gray-500">
              <span>Halaman {{ page }} dari {{ pagination.totalPages }} · {{ pagination.total }} kader</span>
              <div class="flex gap-2">
                <button class="chip" :disabled="page <= 1" @click="page--">← Sebelumnya</button>
                <button class="chip" :disabled="page >= pagination.totalPages" @click="page++">Berikutnya →</button>
              </div>
            </div>
          </template>

          <!-- KELOMPOK -->
          <template v-else-if="activeTab === 'kelompok'">
            <p class="mb-4 text-xs text-gray-400">Kelompok aktif yang perlu tindak lanjut.</p>
            <div class="grid gap-3 md:grid-cols-2">
              <article v-for="g in tab.data" :key="g.id" class="cursor-pointer rounded-xl border border-gray-100 p-4 hover:border-green-200" @click="router.push(`/mk-khos/${g.id}`)">
                <div class="flex items-start justify-between gap-3">
                  <div>
                    <p class="font-bold text-gray-800">{{ g.nama }}</p>
                    <p class="text-xs text-gray-400">{{ g.komisariat }} · Pemandu: {{ g.pemandu.nama || '-' }}</p>
                  </div>
                  <p class="text-right text-xs text-gray-500">{{ g.jumlahAnggota }} anggota<br />{{ g.pertemuanTerakhir ? `terakhir ${formatTanggal(g.pertemuanTerakhir, 'short')}` : 'belum ada pertemuan' }}</p>
                </div>
                <div class="mt-3 flex flex-wrap gap-1.5">
                  <span v-for="a in g.alasan" :key="a" class="rounded-lg bg-red-50 px-2 py-0.5 text-[11px] font-bold text-[#d8232a]">{{ labelAlasanKelompok(a, batas) }}</span>
                </div>
              </article>
            </div>
            <p v-if="!tab.data?.length" class="py-10 text-center text-sm text-gray-400">Semua kelompok aktif berjalan baik. 👍</p>
          </template>

          <!-- PEMANDU -->
          <template v-else-if="activeTab === 'pemandu'">
            <p class="mb-4 text-xs text-gray-400">
              {{ tab.extra?.jumlahPemandu ?? 0 }} Pemandu · {{ tab.extra?.totalMentee ?? 0 }} mentee · {{ tab.extra?.tanpaMentee ?? 0 }} belum punya mentee · target rasio 1:{{ batas.maksMenteePemandu }}
            </p>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-sm">
                <thead class="text-[11px] uppercase text-gray-400">
                  <tr><th class="py-2">Pemandu</th><th>Komisariat</th><th>Jenjang</th><th class="text-right">Mentee</th><th class="text-right">Kelompok aktif</th></tr>
                </thead>
                <tbody class="divide-y divide-gray-100">
                  <tr v-for="p in tab.data" :key="p.id" class="cursor-pointer hover:bg-gray-50" @click="router.push(`/pemandu/${p.id}`)">
                    <td class="py-2.5 font-bold text-gray-800">{{ p.nama }} <span v-if="p.instruktur" class="text-[10px] font-bold text-[#075b34]">INSTRUKTUR</span></td>
                    <td class="text-gray-500">{{ p.komisariat || '-' }}</td>
                    <td class="text-gray-500">{{ formatJenjang(p.jenjang) }}</td>
                    <td :class="['text-right font-black', p.bebanBerlebih ? 'text-[#d8232a]' : 'text-gray-700']">{{ p.jumlahMentee }}<span v-if="p.bebanBerlebih"> ⚠</span></td>
                    <td class="text-right text-gray-700">{{ p.jumlahKelompokAktif }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p v-if="!tab.data?.length" class="py-10 text-center text-sm text-gray-400">Belum ada Pemandu.</p>
          </template>

          <!-- KANDIDAT LEVEL -->
          <template v-else>
            <p class="mb-1 text-xs text-gray-500">{{ tab.extra?.catatan }}</p>
            <p class="mb-4 text-xs text-gray-400">
              Syarat: <span v-for="(s, i) in tab.extra?.syarat || []" :key="s.level">{{ i ? ' · ' : '' }}{{ s.level }} = MK Khos ≥ {{ s.minKhos }} & MK Klasikal ≥ {{ s.minKlasikal }} hadir</span>
            </p>
            <div class="divide-y divide-gray-100">
              <div v-for="k in tab.data" :key="k.id" class="flex cursor-pointer flex-col gap-2 py-3 hover:bg-gray-50 sm:flex-row sm:items-center" @click="router.push(`/kader/${k.id}`)">
                <div class="min-w-0 flex-1">
                  <p class="text-sm font-bold text-gray-800">{{ k.nama }}</p>
                  <p class="text-xs text-gray-400">{{ k.komisariat || '-' }} · level saat ini: {{ k.levelSaatIni || '-' }}</p>
                </div>
                <div class="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                  <span class="rounded-lg bg-green-50 px-2 py-0.5 text-[#075b34]">→ {{ k.kandidatLevel }}</span>
                  <span class="rounded-lg bg-gray-50 px-2 py-0.5 text-gray-600">Khos {{ k.syarat.mkKhos.hadir }}</span>
                  <span class="rounded-lg bg-gray-50 px-2 py-0.5 text-gray-600">Klasikal {{ k.syarat.mkKlasikal.hadir }}</span>
                  <span v-if="!k.syarat.statusAktif" class="rounded-lg bg-amber-50 px-2 py-0.5 text-amber-700">Status belum Aktif</span>
                  <span v-if="k.syarat.ikutPembinaan === false" class="rounded-lg bg-amber-50 px-2 py-0.5 text-amber-700">Belum ikut pembinaan</span>
                </div>
              </div>
            </div>
            <p v-if="!tab.data?.length" class="py-10 text-center text-sm text-gray-400">Belum ada kandidat kenaikan level.</p>
          </template>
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

.chip {
  @apply rounded-full border border-gray-200 px-3 py-1.5 text-xs font-bold text-gray-500 hover:bg-gray-50 disabled:opacity-40;
}

.chip-on {
  @apply border-[#075b34] bg-[#075b34] text-white hover:bg-[#075b34];
}
</style>
