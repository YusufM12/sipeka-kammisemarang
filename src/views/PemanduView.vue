<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import { fetchAll } from '@/api/pemandu'
import { useAuthStore } from '@/stores/auth'

const router = useRouter()
const auth = useAuthStore()

/*
|--------------------------------------------------------------------------
| DATA
|--------------------------------------------------------------------------
| Database Pemandu = kader operasional AB2/AB3 dengan peran
| Pemandu (view pemandu_aktif). Jumlahnya kecil, jadi seluruh
| daftar dimuat sekali dan difilter di browser.
*/

const pemandu = ref([])
const kelompokAktif = ref([])
const loading = ref(true)
const loadError = ref(null)

const search = ref('')
const komisariatFilter = ref('')
const kesibukanFilter = ref('')
const kesediaanFilter = ref('')
const materiFilter = ref('')
const instrukturFilter = ref('')

async function load() {
  loading.value = true

  loadError.value = null

  try {
    const [daftar, kelompok] = await Promise.all([fetchAll('/api/pemandu'), fetchAll('/api/khos', { status: 'Aktif' })])

    pemandu.value = daftar

    kelompokAktif.value = kelompok
  } catch (error) {
    loadError.value = error
  } finally {
    loading.value = false
  }
}

onMounted(load)

const kelompokPerPemandu = computed(() => {
  const map = new Map()

  for (const k of kelompokAktif.value) {
    map.set(k.pemandu.kaderId, (map.get(k.pemandu.kaderId) || 0) + 1)
  }

  return map
})

const unik = (values) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'))

const daftarKomisariat = computed(() => unik(pemandu.value.map((p) => p.komisariat)))
const daftarKesibukan = computed(() => unik(pemandu.value.map((p) => p.profil.kesibukan)))
const daftarKesediaan = computed(() => unik(pemandu.value.map((p) => p.profil.kesediaan)))
const semuaMateri = computed(() => unik(pemandu.value.flatMap((p) => p.profil.materi || [])))

const filteredPemandu = computed(() => {
  const keyword = search.value.toLowerCase().trim()

  return pemandu.value.filter((item) => {
    const p = item.profil

    const matchSearch =
      !keyword ||
      [item.nama, item.kampus, item.komisariat, p.bidangPekerjaan, ...(p.materi || [])].some((v) => v?.toLowerCase().includes(keyword))

    return (
      matchSearch &&
      (!komisariatFilter.value || item.komisariat === komisariatFilter.value) &&
      (!kesibukanFilter.value || p.kesibukan === kesibukanFilter.value) &&
      (!kesediaanFilter.value || (kesediaanFilter.value === '__kosong' ? !p.kesediaan : p.kesediaan === kesediaanFilter.value)) &&
      (!materiFilter.value || (p.materi || []).includes(materiFilter.value)) &&
      (!instrukturFilter.value || item.peran.instruktur === (instrukturFilter.value === 'ya'))
    )
  })
})

const stats = computed(() => ({
  total: pemandu.value.length,
  aktifMembina: pemandu.value.filter((p) => p.jumlahMentee > 0).length,
  kelompokAktif: kelompokAktif.value.length,
  siapKlasikal: pemandu.value.filter((p) => ['MK Klasikal', 'Keduanya'].includes(p.profil.kesediaan)).length,
}))

function kesediaanClass(kesediaan) {
  if (kesediaan === 'Keduanya') return 'bg-green-50 text-green-700'

  if (kesediaan === 'MK Khos') return 'bg-blue-50 text-blue-700'

  if (kesediaan === 'MK Klasikal') return 'bg-amber-50 text-amber-700'

  return 'bg-gray-100 text-gray-500'
}

const formatJenjang = (jenjang) => (jenjang ? jenjang.replace('AB', 'AB ') : '-')

function bukaDetail(id) {
  router.push(`/pemandu/${id}`)
}
</script>

<template>
  <div class="mx-auto max-w-7xl">
    <!-- HEADER -->
    <section class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p class="text-sm font-semibold text-[#075b34]">Pembinaan</p>

        <h1 class="mt-1 text-2xl font-black text-gray-800">Database Pemandu</h1>

        <p class="mt-1 text-sm text-gray-500">Data Pemandu, kompetensi materi, dan beban pembinaan KAMMI Semarang.</p>
      </div>

      <RouterLink
        v-if="auth.can('canEdit')"
        to="/kader"
        class="rounded-xl border border-[#075b34] px-5 py-3 text-center text-sm font-bold text-[#075b34] transition hover:bg-green-50"
        title="Peran Pemandu ditetapkan pada data kader (minimal AB2)"
      >
        Tetapkan Pemandu di Database Kader
      </RouterLink>
    </section>

    <!-- STAT -->
    <section class="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <div class="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <p class="text-xs font-bold uppercase tracking-wide text-gray-400">Total Pemandu</p>
        <p class="mt-2 text-3xl font-black text-gray-800">{{ loading ? '…' : stats.total }}</p>
        <p class="mt-1 text-xs text-gray-400">Pemandu operasional</p>
      </div>

      <div class="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <p class="text-xs font-bold uppercase tracking-wide text-gray-400">Aktif Membina</p>
        <p class="mt-2 text-3xl font-black text-[#075b34]">{{ loading ? '…' : stats.aktifMembina }}</p>
        <p class="mt-1 text-xs text-gray-400">Memiliki mentee</p>
      </div>

      <div class="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <p class="text-xs font-bold uppercase tracking-wide text-gray-400">Kelompok MK Khos</p>
        <p class="mt-2 text-3xl font-black text-[#075b34]">{{ loading ? '…' : stats.kelompokAktif }}</p>
        <p class="mt-1 text-xs text-gray-400">Kelompok aktif</p>
      </div>

      <div class="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <p class="text-xs font-bold uppercase tracking-wide text-gray-400">Siap MK Klasikal</p>
        <p class="mt-2 text-3xl font-black text-[#d8232a]">{{ loading ? '…' : stats.siapKlasikal }}</p>
        <p class="mt-1 text-xs text-gray-400">Bersedia menjadi pemateri</p>
      </div>
    </section>

    <!-- FILTER -->
    <section class="mt-6 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
      <div class="grid gap-3 lg:grid-cols-5">
        <label class="relative lg:col-span-2">
          <span class="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2"> 🔍 </span>
          <input
            v-model="search"
            type="text"
            placeholder="Cari nama, kampus, bidang, atau materi..."
            class="w-full rounded-xl border border-gray-200 bg-gray-50 py-3 pl-11 pr-4 text-sm text-gray-700 placeholder:text-gray-400 outline-none transition focus:border-[#075b34] focus:bg-white"
          />
        </label>

        <select v-model="komisariatFilter" class="filter-select">
          <option value="">Semua Komisariat</option>
          <option v-for="k in daftarKomisariat" :key="k" :value="k">{{ k }}</option>
        </select>

        <select v-model="kesibukanFilter" class="filter-select">
          <option value="">Semua Kesibukan</option>
          <option v-for="k in daftarKesibukan" :key="k" :value="k">{{ k }}</option>
        </select>

        <select v-model="kesediaanFilter" class="filter-select">
          <option value="">Semua Kesediaan</option>
          <option v-for="k in daftarKesediaan" :key="k" :value="k">{{ k }}</option>
          <option value="__kosong">Belum diatur</option>
        </select>
      </div>

      <div class="mt-3 flex flex-wrap gap-3">
        <select v-model="materiFilter" class="filter-select w-full sm:w-auto">
          <option value="">Semua Materi yang Dikuasai</option>
          <option v-for="m in semuaMateri" :key="m" :value="m">{{ m }}</option>
        </select>

        <select v-model="instrukturFilter" class="filter-select w-full sm:w-auto">
          <option value="">Instruktur & bukan</option>
          <option value="ya">Juga Instruktur</option>
          <option value="tidak">Bukan Instruktur</option>
        </select>
      </div>
    </section>

    <!-- RESULT -->
    <section class="mt-5 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
      <div class="mb-5">
        <h2 class="font-black text-gray-800">Data Pemandu</h2>
        <p class="mt-1 text-xs text-gray-400">
          {{ loading ? 'Memuat…' : `Menampilkan ${filteredPemandu.length} dari ${pemandu.length} Pemandu` }}
        </p>
      </div>

      <div v-if="loadError" class="py-12 text-center">
        <p class="font-bold text-red-600">Gagal memuat Database Pemandu</p>
        <p class="mt-1 text-sm text-gray-500">{{ loadError.message }}</p>
        <button class="mt-4 rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold hover:bg-gray-50" @click="load">Coba lagi</button>
      </div>

      <div v-else class="grid gap-4 lg:grid-cols-2">
        <article
          v-for="item in filteredPemandu"
          :key="item.id"
          class="cursor-pointer rounded-2xl border border-gray-100 p-5 transition hover:border-green-200 hover:shadow-sm"
          @click="bukaDetail(item.id)"
        >
          <div class="flex items-start gap-4">
            <div class="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-green-50 text-lg font-black text-[#075b34]">
              {{ item.nama?.charAt(0) }}
            </div>

            <div class="min-w-0 flex-1">
              <div class="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h3 class="font-black text-gray-800">{{ item.nama }}</h3>
                  <p class="mt-1 text-xs text-gray-400">
                    {{ item.komisariat || '-' }} • {{ item.kampus || '-' }}
                    <template v-if="item.peran.instruktur"> • <span class="font-semibold text-blue-700">Instruktur</span></template>
                  </p>
                </div>

                <span :class="['w-fit rounded-full px-3 py-1 text-xs font-bold', kesediaanClass(item.profil.kesediaan)]">
                  {{ item.profil.kesediaan || 'Kesediaan belum diatur' }}
                </span>
              </div>

              <div class="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-gray-50 p-4 sm:grid-cols-4">
                <div>
                  <p class="text-[10px] font-bold text-gray-400">JENJANG</p>
                  <p class="mt-1 text-sm font-black text-gray-700">{{ formatJenjang(item.jenjang) }}</p>
                </div>

                <div>
                  <p class="text-[10px] font-bold text-gray-400">DPMK</p>
                  <p class="mt-1 text-sm font-black text-gray-700">{{ item.profil.tahunDpmk || '-' }}</p>
                </div>

                <div>
                  <p class="text-[10px] font-bold text-gray-400">KELOMPOK</p>
                  <p class="mt-1 text-sm font-black text-[#075b34]">{{ kelompokPerPemandu.get(item.id) || 0 }}</p>
                </div>

                <div>
                  <p class="text-[10px] font-bold text-gray-400">MENTEE</p>
                  <p :class="['mt-1 text-sm font-black', item.jumlahMentee > 15 ? 'text-[#d8232a]' : 'text-[#075b34]']">
                    {{ item.jumlahMentee }}
                  </p>
                </div>
              </div>

              <div class="mt-4">
                <p class="text-[10px] font-bold text-gray-400">MATERI DIKUASAI</p>

                <div class="mt-2 flex flex-wrap gap-2">
                  <span v-for="m in (item.profil.materi || []).slice(0, 3)" :key="m" class="rounded-lg bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-700">
                    {{ m }}
                  </span>

                  <span v-if="(item.profil.materi || []).length > 3" class="rounded-lg bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-500">
                    +{{ item.profil.materi.length - 3 }}
                  </span>

                  <span v-if="!(item.profil.materi || []).length" class="text-xs text-gray-400">
                    {{ item.profilTersedia ? 'Belum diisi' : 'Profil Pemandu belum dibuat' }}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </article>

        <div v-if="!loading && filteredPemandu.length === 0" class="col-span-full rounded-2xl border border-dashed border-gray-200 p-10 text-center">
          <div class="text-3xl">🔎</div>
          <p class="mt-3 font-bold text-gray-600">Pemandu tidak ditemukan</p>
          <p class="mt-1 text-sm text-gray-400">Coba ubah pencarian atau filter.</p>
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
