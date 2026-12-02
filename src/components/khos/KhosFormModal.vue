<script setup>
import { computed, ref, watch } from 'vue'

import { MAKS_ANGGOTA_KELOMPOK, createKhos, fetchAll, updateKhos } from '@/api/khos'
import { todayWib } from '@/api/pengajuan'
import KaderMultiPicker from '@/components/khos/KaderMultiPicker.vue'
import KomisariatMultiSelect from '@/components/khos/KomisariatMultiSelect.vue'

/**
 * Buat / edit kelompok MK Khos (Admin).
 * - Pemandu: kader berstatus Pemandu operasional.
 * - Anggota hanya dipilih saat membuat; setelah itu lewat "Kelola Anggota".
 * - Mengganti Pemandu memindahkan seluruh anggota aktif ke Pemandu baru.
 */
const props = defineProps({
  open: Boolean,
  kelompok: { type: Object, default: null },
  komisariatOptions: { type: Array, default: () => [] },
})

const emit = defineEmits(['close', 'saved'])

const form = ref({})
const anggotaIds = ref([])
const pemanduList = ref([])
const saving = ref(false)
const error = ref('')

const isEdit = computed(() => Boolean(props.kelompok))

const pemanduBerubah = computed(() => isEdit.value && form.value.pemanduId !== props.kelompok.pemandu.kaderId)

const pemanduOptions = computed(() => {
  const list = [...pemanduList.value].sort((a, b) => a.nama.localeCompare(b.nama, 'id'))

  // Pemandu lama yang tidak lagi operasional tetap tampil agar form tidak kosong.
  const lama = props.kelompok?.pemandu

  if (lama?.kaderId && !list.some((p) => p.id === lama.kaderId)) {
    list.unshift({ id: lama.kaderId, nama: `${lama.nama || lama.kaderId} (tidak operasional)`, komisariat: '', jumlahMentee: null })
  }

  return list
})

watch(
  () => props.open,
  async (open) => {
    if (!open) return

    const k = props.kelompok

    form.value = {
      nama: k?.nama || '',
      komisariat: k ? [...(k.komisariatList || [k.komisariat])] : [],
      jenjang: k?.jenjang || '',
      pemanduId: k?.pemandu?.kaderId || '',
      tanggalMulai: k?.tanggalMulai || todayWib(),
      catatan: k?.catatan || '',
    }

    anggotaIds.value = []

    error.value = ''

    try {
      pemanduList.value = await fetchAll('/api/pemandu')
    } catch (err) {
      error.value = `Daftar Pemandu gagal dimuat: ${err.message}`
    }
  },
  { immediate: true },
)

function validate() {
  const f = form.value

  if (!f.nama.trim()) return 'Nama kelompok wajib diisi.'

  if (!f.komisariat.length) return 'Pilih minimal satu komisariat.'

  if (!f.pemanduId) return 'Pemandu wajib dipilih.'

  if (!f.tanggalMulai) return 'Tanggal mulai wajib diisi.'

  return ''
}

async function submit() {
  error.value = validate()

  if (error.value) return

  const f = form.value

  const payload = {
    nama: f.nama.trim(),
    komisariat: f.komisariat,
    jenjang: f.jenjang || null,
    pemanduId: f.pemanduId,
    tanggalMulai: f.tanggalMulai,
    catatan: f.catatan.trim() || null,
  }

  saving.value = true

  try {
    const result = isEdit.value
      ? await updateKhos(props.kelompok.id, { version: props.kelompok.version, ...payload })
      : await createKhos({ ...payload, anggotaIds: anggotaIds.value })

    emit('saved', result.data, result.message)
  } catch (err) {
    error.value = err.message
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div v-if="open" class="fixed inset-0 z-90 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6" @click.self="emit('close')">
    <div role="dialog" aria-modal="true" class="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
      <div class="shrink-0 bg-[#075b34] px-6 py-5 text-white">
        <div class="flex items-start justify-between gap-3">
          <div>
            <p class="text-xs font-semibold uppercase tracking-widest text-emerald-100">MK Khos</p>
            <h2 class="mt-1 text-xl font-extrabold text-white">{{ isEdit ? 'Edit Kelompok' : 'Buat Kelompok' }}</h2>
          </div>
          <button type="button" aria-label="Tutup" class="rounded-lg p-2 text-white hover:bg-white/15" @click="emit('close')">✕</button>
        </div>
      </div>

      <div class="khos-form min-h-0 flex-1 overflow-y-auto px-6 py-6 text-sm text-slate-700">
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="sm:col-span-2">
            <span class="lbl">Nama kelompok *</span>
            <input v-model="form.nama" maxlength="150" placeholder="mis. Khos Al-Fatih 1" class="inp" />
          </label>

          <div class="sm:col-span-2">
            <span class="lbl">Komisariat * <span class="font-normal text-slate-400">(boleh lebih dari satu)</span></span>
            <KomisariatMultiSelect v-model="form.komisariat" :options="komisariatOptions" class="mt-1.5" />
          </div>

          <label>
            <span class="lbl">Jenjang binaan</span>
            <select v-model="form.jenjang" class="inp">
              <option value="">Campuran / tidak ditentukan</option>
              <option value="AB1">AB 1</option>
              <option value="AB2">AB 2</option>
              <option value="AB3">AB 3</option>
            </select>
          </label>

          <label class="sm:col-span-2">
            <span class="lbl">Pemandu *</span>
            <select v-model="form.pemanduId" class="inp">
              <option value="" disabled>Pilih Pemandu</option>
              <option v-for="p in pemanduOptions" :key="p.id" :value="p.id">
                {{ p.nama }}{{ p.komisariat ? ` · ${p.komisariat}` : '' }}{{ p.jumlahMentee !== null && p.jumlahMentee !== undefined ? ` · ${p.jumlahMentee} mentee` : '' }}
              </option>
            </select>
            <span v-if="pemanduBerubah" class="mt-1 block text-xs font-semibold text-amber-700">
              Seluruh anggota aktif kelompok ini akan ikut dipindahkan ke Pemandu baru.
            </span>
          </label>

          <label>
            <span class="lbl">Tanggal mulai *</span>
            <input v-model="form.tanggalMulai" type="date" :max="todayWib()" class="inp" />
            <span class="mt-1 block text-xs text-slate-500">Kelompok yang sudah berjalan: isi tanggal mulai yang sebenarnya agar pertemuan lampau dapat dicatat.</span>
          </label>

          <label class="sm:col-span-2">
            <span class="lbl">Catatan</span>
            <textarea v-model="form.catatan" rows="2" maxlength="2000" class="inp"></textarea>
          </label>
        </div>

        <div v-if="!isEdit" class="mt-6 border-t border-slate-100 pt-5">
          <p class="font-bold text-slate-800">Anggota awal <span class="font-normal text-slate-400">(opsional, bisa ditambah nanti)</span></p>
          <p class="mt-1 text-xs text-slate-500">
            Anggota boleh dari komisariat mana pun dan otomatis tercatat ber-Pemandu kelompok ini. Satu kader hanya boleh di satu kelompok aktif. Batas ideal
            {{ MAKS_ANGGOTA_KELOMPOK }} orang per kelompok.
          </p>

          <KaderMultiPicker v-model="anggotaIds" class="mt-3" :exclude="form.pemanduId ? [form.pemanduId] : []" :default-komisariat="form.komisariat[0] || ''" />
        </div>

        <p v-if="error" role="alert" class="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 font-semibold text-red-700">{{ error }}</p>
      </div>

      <div class="flex shrink-0 justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4">
        <button class="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700" :disabled="saving" @click="emit('close')">Batal</button>
        <button class="rounded-xl bg-[#075b34] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60" :disabled="saving" @click="submit">
          {{ saving ? 'Menyimpan…' : isEdit ? 'Simpan Perubahan' : 'Buat Kelompok' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
@reference "../../assets/main.css";

.lbl {
  @apply text-xs font-bold text-slate-500;
}

.inp {
  @apply mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 focus:border-[#075b34] focus:outline-none;
}
</style>
