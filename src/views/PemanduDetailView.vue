<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { fetchAll, getPemandu } from '@/api/pemandu'
import PemanduProfilModal from '@/components/pemandu/PemanduProfilModal.vue'
import { useToast } from '@/composables/useToast'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToast()

const activeTab = ref('kelompok')

const pemandu = ref(null)
const kelompok = ref([])
const mentee = ref([])
const loading = ref(true)
const loadError = ref(null)

const showProfil = ref(false)

const tabs = [
  { id: 'kelompok', label: 'Kelompok Binaan' },
  { id: 'mentee', label: 'Mentee' },
  { id: 'materi', label: 'Materi Dikuasai' },
  { id: 'profil', label: 'Profil' },
]

async function load() {
  loading.value = true

  loadError.value = null

  try {
    const id = route.params.id

    const [detail, daftarKelompok, daftarMentee] = await Promise.all([
      getPemandu(id),
      fetchAll('/api/khos', { pemanduId: id }),
      fetchAll(`/api/pemandu/${encodeURIComponent(id)}/mentee`),
    ])

    pemandu.value = detail.data

    kelompok.value = daftarKelompok

    mentee.value = daftarMentee
  } catch (error) {
    pemandu.value = null

    loadError.value = error
  } finally {
    loading.value = false
  }
}

watch(() => route.params.id, load, { immediate: true })

const kelompokAktif = computed(() => kelompok.value.filter((k) => k.status === 'Aktif'))

const totalPertemuan = computed(() => kelompokAktif.value.reduce((sum, k) => sum + k.jumlahPertemuan, 0))

const menteeDiKelompok = computed(() => kelompokAktif.value.reduce((sum, k) => sum + k.jumlahAnggota, 0))

const inisial = computed(() =>
  (pemandu.value?.nama || '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n.charAt(0))
    .join('')
    .toUpperCase(),
)

const formatJenjang = (jenjang) => (jenjang ? jenjang.replace('AB', 'AB ') : '-')

function formatTanggal(value) {
  if (!value) return '-'

  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
}

function onProfilSaved(profil) {
  showProfil.value = false

  pemandu.value = { ...pemandu.value, profil, profilTersedia: true }

  toast.success('Profil Pemandu tersimpan.')
}

async function onReload() {
  showProfil.value = false

  await load()

  toast.info('Data terbaru dimuat. Silakan ulangi perubahan Anda.')
}

function kembali() {
  router.push('/pemandu')
}
</script>

<template>
  <div class="mx-auto max-w-7xl">
    <section v-if="loading && !pemandu" class="rounded-3xl border border-gray-100 bg-white p-10 text-center shadow-sm">
      <div class="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-green-100 border-t-[#075b34]"></div>
      <p class="mt-3 text-sm text-gray-400">Memuat data Pemandu…</p>
    </section>

    <section v-else-if="!pemandu" class="rounded-3xl border border-gray-100 bg-white p-10 text-center shadow-sm">
      <div class="text-4xl">🔎</div>

      <h1 class="mt-4 text-xl font-black text-gray-800">
        {{ loadError?.status === 404 ? 'Pemandu tidak ditemukan' : 'Gagal memuat data Pemandu' }}
      </h1>

      <p class="mt-2 text-sm text-gray-400">
        {{ loadError?.status === 404 ? 'Kader ini bukan (lagi) Pemandu operasional, atau sudah Mutasi.' : loadError?.message }}
      </p>

      <button class="mt-6 rounded-xl bg-[#075b34] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#064b2c]" @click="kembali">
        Kembali ke Database Pemandu
      </button>
    </section>

    <template v-else>
      <button class="mb-5 flex items-center gap-2 text-sm font-bold text-gray-400 transition hover:text-[#075b34]" @click="kembali">
        ← Kembali ke Database Pemandu
      </button>

      <!-- HERO -->
      <section class="overflow-hidden rounded-3xl bg-[#075b34] shadow-sm">
        <div class="relative p-6 sm:p-8 lg:p-10">
          <div class="absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/5"></div>
          <div class="absolute -bottom-24 right-32 h-48 w-48 rounded-full bg-[#d8232a]/20"></div>

          <div class="relative flex flex-col gap-6 lg:flex-row lg:items-center">
            <div class="flex h-24 w-24 shrink-0 items-center justify-center rounded-3xl border border-white/20 bg-white/10 text-3xl font-black text-white">
              {{ inisial }}
            </div>

            <div class="flex-1">
              <div class="flex flex-wrap gap-2">
                <span class="rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-white">Pemandu</span>
                <span v-if="pemandu.peran.instruktur" class="rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-white">Instruktur</span>
                <span class="rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-white">{{ formatJenjang(pemandu.jenjang) }}</span>
                <span class="rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-white">● {{ pemandu.statusKader }}</span>
              </div>

              <h1 class="mt-4 text-2xl font-black text-white sm:text-3xl">{{ pemandu.nama }}</h1>

              <p class="mt-2 text-sm text-green-100">{{ pemandu.komisariat || '-' }} • {{ pemandu.kampus || '-' }}</p>
            </div>

            <div class="flex flex-wrap gap-2">
              <RouterLink :to="`/kader/${pemandu.id}`" class="rounded-xl border border-white/40 px-5 py-3 text-sm font-bold text-white transition hover:bg-white/10">
                Data Kader
              </RouterLink>

              <button
                v-if="auth.can('canEdit')"
                class="rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#075b34] transition hover:bg-green-50"
                @click="showProfil = true"
              >
                {{ pemandu.profilTersedia ? 'Edit Profil Pemandu' : 'Lengkapi Profil Pemandu' }}
              </button>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-2 border-t border-white/10 sm:grid-cols-4">
          <div v-for="stat in [
            ['MENTEE', pemandu.jumlahMentee],
            ['KELOMPOK AKTIF', kelompokAktif.length],
            ['PERTEMUAN (KELOMPOK AKTIF)', totalPertemuan],
            ['KESEDIAAN', pemandu.profil.kesediaan || '-'],
          ]" :key="stat[0]" class="border-white/10 p-5 text-white sm:border-r last:border-r-0">
            <p class="text-[10px] font-bold text-green-100">{{ stat[0] }}</p>
            <p class="mt-1 text-xl font-black">{{ stat[1] }}</p>
          </div>
        </div>
      </section>

      <p v-if="pemandu.jumlahMentee > 15" class="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-800">
        Beban pembinaan melebihi target rasio 1:15 ({{ pemandu.jumlahMentee }} mentee).
      </p>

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

        <!-- KELOMPOK -->
        <div v-if="activeTab === 'kelompok'" class="p-5">
          <h2 class="font-black text-gray-800">Kelompok MK Khos yang Dibina</h2>
          <p class="mt-1 text-sm text-gray-400">{{ menteeDiKelompok }} anggota di {{ kelompokAktif.length }} kelompok aktif.</p>

          <p v-if="!kelompok.length" class="mt-6 rounded-2xl border border-dashed border-gray-200 p-8 text-center text-sm text-gray-400">
            Belum membina kelompok MK Khos.
          </p>

          <div class="mt-5 grid gap-4 lg:grid-cols-2">
            <RouterLink
              v-for="k in kelompok"
              :key="k.id"
              :to="`/mk-khos/${k.id}`"
              class="block rounded-2xl border border-gray-100 p-5 transition hover:border-green-200 hover:shadow-sm"
            >
              <div class="flex items-start justify-between gap-3">
                <div>
                  <p class="text-xs font-bold text-[#075b34]">{{ k.komisariat }}</p>
                  <h3 class="mt-1 font-black text-gray-800">{{ k.nama }}</h3>
                </div>

                <span :class="['rounded-full px-3 py-1 text-xs font-bold', k.status === 'Aktif' ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500']">
                  {{ k.status }}
                </span>
              </div>

              <div class="mt-4 grid grid-cols-3 gap-3 rounded-xl bg-gray-50 p-3 text-center">
                <div><p class="text-[10px] font-bold text-gray-400">ANGGOTA</p><p class="font-black text-gray-700">{{ k.jumlahAnggota }}</p></div>
                <div><p class="text-[10px] font-bold text-gray-400">PERTEMUAN</p><p class="font-black text-gray-700">{{ k.jumlahPertemuan }}</p></div>
                <div><p class="text-[10px] font-bold text-gray-400">TERAKHIR</p><p class="text-sm font-black text-gray-700">{{ formatTanggal(k.pertemuanTerakhir) }}</p></div>
              </div>
            </RouterLink>
          </div>
        </div>

        <!-- MENTEE -->
        <div v-if="activeTab === 'mentee'" class="p-5">
          <h2 class="font-black text-gray-800">Mentee</h2>
          <p class="mt-1 text-sm text-gray-400">Kader operasional yang tercatat dibina Pemandu ini.</p>

          <p v-if="!mentee.length" class="mt-6 rounded-2xl border border-dashed border-gray-200 p-8 text-center text-sm text-gray-400">Belum ada mentee.</p>

          <div class="mt-5 divide-y divide-gray-100 rounded-2xl border border-gray-100">
            <RouterLink v-for="m in mentee" :key="m.id" :to="`/kader/${m.id}`" class="flex items-center justify-between gap-3 px-4 py-3 hover:bg-gray-50">
              <div>
                <p class="text-sm font-bold text-gray-800">{{ m.nama }}</p>
                <p class="text-xs text-gray-400">{{ m.komisariat || '-' }} • {{ formatJenjang(m.jenjang) }}{{ m.level ? ` • ${m.level}` : '' }}</p>
              </div>
              <span class="text-xs font-semibold text-gray-500">{{ m.statusKader }}</span>
            </RouterLink>
          </div>
        </div>

        <!-- MATERI -->
        <div v-if="activeTab === 'materi'" class="p-5">
          <h2 class="font-black text-gray-800">Materi yang Dikuasai</h2>

          <div v-if="pemandu.profil.materi.length" class="mt-5 flex flex-wrap gap-2">
            <span v-for="m in pemandu.profil.materi" :key="m" class="rounded-xl bg-green-50 px-4 py-2 text-sm font-bold text-green-700">{{ m }}</span>
          </div>

          <p v-else class="mt-6 rounded-2xl border border-dashed border-gray-200 p-8 text-center text-sm text-gray-400">Belum ada materi yang dicatat.</p>
        </div>

        <!-- PROFIL -->
        <div v-if="activeTab === 'profil'" class="p-5">
          <h2 class="font-black text-gray-800">Profil Pemandu</h2>

          <p v-if="!pemandu.profilTersedia" class="mt-2 text-sm text-amber-700">Profil Pemandu belum dibuat.</p>

          <div class="mt-5 grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
            <div v-for="field in [
              ['NOMOR HP', pemandu.profil.noHp],
              ['KESIBUKAN', pemandu.profil.kesibukan],
              ['BIDANG PEKERJAAN', pemandu.profil.bidangPekerjaan],
              ['TAHUN DPMK', pemandu.profil.tahunDpmk],
              ['KESEDIAAN', pemandu.profil.kesediaan],
              ['FAKULTAS / JURUSAN', [pemandu.fakultas, pemandu.jurusan].filter(Boolean).join(' / ')],
            ]" :key="field[0]">
              <p class="text-xs font-semibold text-gray-400">{{ field[0] }}</p>
              <p class="mt-1 font-bold text-gray-700">{{ field[1] || '-' }}</p>
            </div>
          </div>

          <div class="mt-6">
            <p class="text-xs font-semibold text-gray-400">CATATAN</p>
            <p class="mt-1 whitespace-pre-line text-sm text-gray-700">{{ pemandu.profil.catatan || '-' }}</p>
          </div>

          <p v-if="pemandu.profil.updatedAt" class="mt-6 text-xs text-gray-400">Profil diperbarui {{ formatTanggal(pemandu.profil.updatedAt) }}</p>
        </div>
      </section>
    </template>

    <PemanduProfilModal :open="showProfil" :pemandu="pemandu" @close="showProfil = false" @saved="onProfilSaved" @reload="onReload" />
  </div>
</template>
