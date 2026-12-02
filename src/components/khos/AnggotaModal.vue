<script setup>
import { computed, ref, watch } from 'vue'

import { MAKS_ANGGOTA_KELOMPOK, ubahAnggotaKhos } from '@/api/khos'
import { todayWib } from '@/api/pengajuan'
import KaderMultiPicker from '@/components/khos/KaderMultiPicker.vue'

/**
 * Kelola anggota kelompok (Admin): tambah dan/atau keluarkan sekaligus.
 * Anggota baru otomatis ber-Pemandu kelompok; anggota yang keluar
 * tetap tercatat di riwayat kelompok.
 */
const props = defineProps({
  open: Boolean,
  kelompok: { type: Object, default: null },
})

const emit = defineEmits(['close', 'saved'])

const tambah = ref([])
const keluar = ref([])
const alasan = ref('')
const tanggalMasuk = ref(todayWib())
const today = todayWib()
const saving = ref(false)
const error = ref('')

watch(
  () => props.open,
  (open) => {
    if (!open) return

    tambah.value = []

    keluar.value = []

    alasan.value = ''

    tanggalMasuk.value = today

    error.value = ''
  },
)

const aktif = computed(() => (props.kelompok?.anggota || []).filter((a) => a.aktif))

const exclude = computed(() => [props.kelompok?.pemandu?.kaderId, ...aktif.value.map((a) => a.kaderId)].filter(Boolean))

const jumlahSetelah = computed(() => aktif.value.length + tambah.value.length - keluar.value.length)

function toggleKeluar(id) {
  keluar.value = keluar.value.includes(id) ? keluar.value.filter((x) => x !== id) : [...keluar.value, id]
}

async function submit() {
  if (!tambah.value.length && !keluar.value.length) {
    error.value = 'Belum ada perubahan anggota.'

    return
  }

  if (tambah.value.length && (!tanggalMasuk.value || tanggalMasuk.value < props.kelompok.tanggalMulai || tanggalMasuk.value > today)) {
    error.value = 'Tanggal masuk harus di antara tanggal mulai kelompok dan hari ini.'

    return
  }

  if (keluar.value.length && !alasan.value.trim()) {
    error.value = 'Alasan keluar wajib diisi.'

    return
  }

  saving.value = true

  error.value = ''

  try {
    const result = await ubahAnggotaKhos(props.kelompok.id, {
      version: props.kelompok.version,
      tambah: tambah.value,
      keluar: keluar.value,
      ...(keluar.value.length && { alasanKeluar: alasan.value.trim() }),
      ...(tambah.value.length && { tanggalMasuk: tanggalMasuk.value }),
    })

    emit('saved', result.data, result.message)
  } catch (err) {
    error.value = err.message
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div v-if="open && kelompok" class="fixed inset-0 z-90 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6" @click.self="emit('close')">
    <div role="dialog" aria-modal="true" class="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
      <div class="shrink-0 bg-[#075b34] px-6 py-5 text-white">
        <div class="flex items-start justify-between gap-3">
          <div>
            <p class="text-xs font-semibold uppercase tracking-widest text-emerald-100">Kelola Anggota</p>
            <h2 class="mt-1 text-xl font-extrabold text-white">{{ kelompok.nama }}</h2>
            <p class="mt-1 text-xs text-green-100">Pemandu: {{ kelompok.pemandu.nama || '-' }}</p>
          </div>
          <button type="button" aria-label="Tutup" class="rounded-lg p-2 text-white hover:bg-white/15" @click="emit('close')">✕</button>
        </div>
      </div>

      <div class="anggota-form min-h-0 flex-1 overflow-y-auto px-6 py-6 text-sm text-slate-700">
        <p class="font-bold text-slate-800">Tambah anggota</p>
        <KaderMultiPicker v-model="tambah" class="mt-2" :exclude="exclude" :default-komisariat="kelompok.komisariatList?.[0] || ''" />

        <label v-if="tambah.length" class="mt-3 block text-xs font-bold text-slate-500">
          Tanggal masuk anggota baru
          <input v-model="tanggalMasuk" type="date" :min="kelompok.tanggalMulai" :max="today" class="ta mt-1.5" />
          <span class="mt-1 block font-normal text-slate-500">Untuk anggota yang sudah lama ikut, isi tanggal sebenarnya agar bisa diabsen pada pertemuan lampau.</span>
        </label>

        <div class="mt-6 border-t border-slate-100 pt-5">
          <p class="font-bold text-slate-800">Keluarkan anggota</p>
          <p v-if="!aktif.length" class="mt-2 text-xs text-slate-400">Belum ada anggota aktif.</p>

          <div v-else class="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
            <label v-for="a in aktif" :key="a.kaderId" class="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-slate-50">
              <input type="checkbox" class="accent-red-700" :checked="keluar.includes(a.kaderId)" @change="toggleKeluar(a.kaderId)" />
              <span class="flex-1">
                <span class="font-semibold text-slate-800">{{ a.nama }}</span>
                <span class="text-xs text-slate-500"> · {{ a.jenjang || '-' }} · {{ a.komisariat || '-' }}</span>
                <span v-if="a.statusKader === 'Mutasi'" class="text-xs font-semibold text-amber-700"> · Mutasi</span>
              </span>
            </label>
          </div>

          <textarea v-if="keluar.length" v-model="alasan" rows="2" maxlength="500" placeholder="Alasan keluar (wajib)" class="ta"></textarea>
        </div>

        <p :class="['mt-5 text-xs font-semibold', jumlahSetelah > MAKS_ANGGOTA_KELOMPOK ? 'text-amber-700' : 'text-slate-500']">
          Jumlah anggota setelah perubahan: {{ jumlahSetelah }}
          <template v-if="jumlahSetelah > MAKS_ANGGOTA_KELOMPOK"> — melebihi {{ MAKS_ANGGOTA_KELOMPOK }}, kelompok akan tercatat perlu perhatian.</template>
        </p>

        <p v-if="error" role="alert" class="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 font-semibold text-red-700">{{ error }}</p>
      </div>

      <div class="flex shrink-0 justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4">
        <button class="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700" :disabled="saving" @click="emit('close')">Batal</button>
        <button class="rounded-xl bg-[#075b34] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60" :disabled="saving" @click="submit">
          {{ saving ? 'Menyimpan…' : 'Simpan Perubahan' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
@reference "../../assets/main.css";

.ta {
  @apply mt-3 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 focus:border-[#075b34] focus:outline-none;
}
</style>
