<script setup>
import { computed, ref, watch } from 'vue'

import { createPengajuan, updatePengajuan } from '@/api/pengajuan'
import { fetchAll, listMateriMk } from '@/api/pemandu'

/**
 * Buat / edit pengajuan MK Klasikal.
 * - Member: komisariat otomatis dari akun. Admin: pilih komisariat.
 * - Pemateri wajib ditentukan:
 *   a) Pemandu yang MENGUASAI materi yang dipilih, atau
 *   b) usulan pembicara lain (dinilai Admin).
 * - Peserta tidak diisi di sini: kehadiran dicatat saat "Tinjau"
 *   setelah pengajuan disetujui (absen seluruh kader AB 1).
 */
const props = defineProps({
  open: Boolean,
  pengajuan: { type: Object, default: null },
  isAdmin: Boolean,
  userKomisariat: { type: String, default: null },
  komisariatOptions: { type: Array, default: () => [] },
})

const emit = defineEmits(['close', 'saved', 'reload'])

const LAINNYA = '__lainnya'

const form = ref({})
const pemanduList = ref([])
const materiOptions = ref([])
const saving = ref(false)
const error = ref('')
const conflict = ref(false)

const isEdit = computed(() => Boolean(props.pengajuan))

const isRevisi = computed(() => isEdit.value && !props.isAdmin && props.pengajuan.status === 'Perlu Revisi')

// Setelah disetujui, Member tidak dapat mengubah isi pengajuan.
const terkunci = computed(() => isEdit.value && !props.isAdmin && props.pengajuan.status === 'Disetujui')

const materiFinal = computed(() => (form.value.materiPilihan === LAINNYA ? form.value.materiLain : form.value.materiPilihan || '').trim())

const norm = (v) => String(v || '').trim().toLowerCase()

// Pemandu yang menguasai materi terpilih.
const pemanduSesuai = computed(() => {
  const m = norm(materiFinal.value)

  if (!m) return []

  return pemanduList.value.filter((p) => (p.profil.materi || []).some((x) => norm(x) === m))
})

watch(
  () => props.open,
  async (open) => {
    if (!open) return

    const p = props.pengajuan

    const [pemandu, materi] = await Promise.allSettled([fetchAll('/api/pemandu'), listMateriMk()])

    pemanduList.value = pemandu.status === 'fulfilled' ? pemandu.value : []

    materiOptions.value = materi.status === 'fulfilled' ? materi.value.data.map((m) => m.nama) : []

    const materiAda = p?.materi && materiOptions.value.some((m) => norm(m) === norm(p.materi))

    form.value = {
      komisariat: p?.komisariat || '',
      namaKegiatan: p?.namaKegiatan || '',
      materiPilihan: !p ? '' : materiAda ? materiOptions.value.find((m) => norm(m) === norm(p.materi)) : LAINNYA,
      materiLain: p && !materiAda ? p.materi : '',
      tanggal: p?.tanggal || '',
      waktu: p?.waktu || '',
      tempat: p?.tempat || '',
      modePemateri: p?.pemateri?.tipe === 'usulan' ? 'usulan' : 'kader',
      pemateriKaderId: p?.pemateri?.kaderId || '',
      pemateriUsulan: p?.pemateri?.usulan || '',
      catatanPengaju: p?.catatanPengaju || '',
    }

    error.value = ''

    conflict.value = false
  },
  { immediate: true },
)

// Ganti materi -> pemateri Pemandu yang tidak menguasai materi baru dikosongkan.
watch(materiFinal, () => {
  if (form.value.pemateriKaderId && !pemanduSesuai.value.some((p) => p.id === form.value.pemateriKaderId)) {
    const asal = props.pengajuan?.pemateri

    const tetap = asal?.kaderId === form.value.pemateriKaderId && norm(props.pengajuan?.materi) === norm(materiFinal.value)

    if (!tetap) form.value.pemateriKaderId = ''
  }
})

function validate() {
  const f = form.value

  if (!isEdit.value && props.isAdmin && !f.komisariat) return 'Komisariat wajib dipilih.'

  if (!f.namaKegiatan.trim()) return 'Nama kegiatan wajib diisi.'

  if (!materiFinal.value) return 'Materi wajib dipilih.'

  if (!f.tanggal) return 'Tanggal wajib diisi.'

  if (f.modePemateri === 'kader' && !f.pemateriKaderId) return 'Pilih Pemandu yang menguasai materi ini, atau gunakan usulan pemateri.'

  if (f.modePemateri === 'usulan' && !f.pemateriUsulan.trim()) return 'Tuliskan usulan pemateri.'

  return ''
}

async function submit() {
  error.value = validate()

  if (error.value) return

  saving.value = true

  conflict.value = false

  const f = form.value

  const nullable = (v) => (String(v ?? '').trim() === '' ? null : String(v).trim())

  const payload = {
    namaKegiatan: f.namaKegiatan.trim(),
    materi: materiFinal.value,
    tanggal: f.tanggal,
    waktu: nullable(f.waktu),
    tempat: nullable(f.tempat),
    pemateriKaderId: f.modePemateri === 'kader' ? f.pemateriKaderId : null,
    pemateriUsulan: f.modePemateri === 'usulan' ? f.pemateriUsulan.trim() : null,
    catatanPengaju: nullable(f.catatanPengaju),
  }

  if (!isEdit.value && props.isAdmin) payload.komisariat = f.komisariat

  try {
    const result = isEdit.value
      ? await updatePengajuan(props.pengajuan.id, { ...payload, version: props.pengajuan.version })
      : await createPengajuan(payload)

    emit('saved', result.data, result.message)
  } catch (err) {
    error.value = err.message

    conflict.value = err.status === 409 && /berubah|muat ulang/i.test(err.message)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div v-if="open" class="fixed inset-0 z-100 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6" @click.self="emit('close')">
    <div role="dialog" aria-modal="true" class="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
      <div class="flex shrink-0 items-center justify-between bg-[#075b34] px-6 py-5 text-white">
        <div>
          <p class="text-xs font-semibold uppercase tracking-widest text-emerald-100">Pengajuan MK Klasikal</p>
          <h2 class="mt-1 text-xl font-extrabold text-white">{{ !isEdit ? 'Ajukan MK Klasikal' : isRevisi ? 'Revisi Pengajuan' : 'Edit Pengajuan' }}</h2>
        </div>
        <button type="button" aria-label="Tutup" class="rounded-lg p-2 text-white hover:bg-white/15" @click="emit('close')">✕</button>
      </div>

      <form id="form-pengajuan" class="pj-form min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-6" @submit.prevent="submit">
        <p v-if="isRevisi" class="rounded-xl border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900">
          <b>Catatan verifikator:</b> {{ pengajuan.catatanVerifikator }}<br />
          Setelah disimpan, pengajuan otomatis dikirim ulang.
        </p>

        <p v-if="terkunci" class="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
          Pengajuan sudah disetujui dan tidak dapat diubah oleh Member. Hubungi Admin atau batalkan pengajuan.
        </p>

        <fieldset :disabled="terkunci" class="space-y-5 disabled:opacity-60">
          <label class="block text-sm font-semibold">
            Komisariat
            <select v-if="!isEdit && isAdmin" v-model="form.komisariat" class="field">
              <option value="">Pilih komisariat…</option>
              <option v-for="k in komisariatOptions" :key="k" :value="k">{{ k }}</option>
            </select>
            <input v-else :value="isEdit ? pengajuan.komisariat : userKomisariat" disabled class="field opacity-60" />
          </label>

          <label class="block text-sm font-semibold">
            Nama Kegiatan <span class="text-red-500">*</span>
            <input v-model="form.namaKegiatan" maxlength="200" placeholder="contoh: MK Klasikal Komisariat Desember" class="field" />
          </label>

          <div class="grid gap-4 sm:grid-cols-2">
            <label class="block text-sm font-semibold">
              Materi <span class="text-red-500">*</span>
              <select v-model="form.materiPilihan" class="field">
                <option value="">Pilih materi…</option>
                <option v-for="m in materiOptions" :key="m" :value="m">{{ m }}</option>
                <option :value="LAINNYA">Lainnya…</option>
              </select>
            </label>

            <label v-if="form.materiPilihan === LAINNYA" class="block text-sm font-semibold">
              Materi lainnya <span class="text-red-500">*</span>
              <input v-model="form.materiLain" maxlength="200" class="field" />
            </label>
          </div>

          <div class="grid gap-4 sm:grid-cols-3">
            <label class="block text-sm font-semibold">
              Tanggal <span class="text-red-500">*</span>
              <input v-model="form.tanggal" type="date" class="field" />
            </label>
            <label class="block text-sm font-semibold">
              Waktu
              <input v-model="form.waktu" type="time" class="field" />
            </label>
            <label class="block text-sm font-semibold">
              Tempat
              <input v-model="form.tempat" maxlength="255" class="field" />
            </label>
          </div>

          <!-- PEMATERI -->
          <div class="rounded-xl border border-slate-200 p-4">
            <p class="text-sm font-semibold">Pemateri <span class="text-red-500">*</span></p>

            <div class="mt-2 flex flex-wrap gap-4 text-sm">
              <label class="flex items-center gap-2"><input v-model="form.modePemateri" type="radio" value="kader" class="accent-[#075b34]" /> Pemandu</label>
              <label class="flex items-center gap-2"><input v-model="form.modePemateri" type="radio" value="usulan" class="accent-[#075b34]" /> Lainnya (usulan pembicara)</label>
            </div>

            <template v-if="form.modePemateri === 'kader'">
              <p
                v-if="form.pemateriKaderId && pengajuan?.pemateri?.kaderId === form.pemateriKaderId && !pemanduSesuai.some((p) => p.id === form.pemateriKaderId)"
                class="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600"
              >
                Pemateri saat ini: <b>{{ pengajuan.pemateri.nama }}</b> (tidak tercatat menguasai materi ini / tidak operasional). Pilih
                Pemandu lain di bawah bila perlu.
              </p>

              <p v-if="!materiFinal" class="mt-3 text-xs text-slate-500">Pilih materi terlebih dahulu untuk melihat Pemandu yang menguasainya.</p>

              <div v-else-if="!pemanduSesuai.length" class="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
                Belum ada Pemandu yang tercatat menguasai materi "{{ materiFinal }}". Gunakan usulan pemateri, atau minta Admin melengkapi
                profil Pemandu.
              </div>

              <div v-else class="mt-3 max-h-64 space-y-2 overflow-y-auto">
                <label
                  v-for="p in pemanduSesuai"
                  :key="p.id"
                  :class="[
                    'flex cursor-pointer items-start gap-3 rounded-xl border p-3',
                    form.pemateriKaderId === p.id ? 'border-[#075b34] bg-green-50' : 'border-slate-200 hover:bg-slate-50',
                  ]"
                >
                  <input v-model="form.pemateriKaderId" type="radio" :value="p.id" class="mt-1 accent-[#075b34]" />
                  <span class="text-sm">
                    <span class="block font-bold text-slate-800">{{ p.nama }}</span>
                    <span class="block text-xs font-normal text-slate-500">
                      {{ p.komisariat || '-' }} · {{ p.jenjang }}{{ p.profil.kesediaan ? ` · bersedia: ${p.profil.kesediaan}` : '' }}{{
                        p.profil.tahunDpmk ? ` · DPMK ${p.profil.tahunDpmk}` : ''
                      }}
                    </span>
                  </span>
                </label>
              </div>
            </template>

            <template v-else>
              <input v-model="form.pemateriUsulan" maxlength="500" placeholder="Nama, instansi/keahlian pembicara" class="field" />
              <span class="mt-1 block text-xs font-normal text-slate-500">Usulan pembicara akan dinilai Admin saat memproses pengajuan.</span>
            </template>
          </div>

          <label class="block text-sm font-semibold">
            Catatan untuk Admin
            <textarea v-model="form.catatanPengaju" rows="2" maxlength="2000" class="field"></textarea>
          </label>
        </fieldset>

        <p class="text-xs text-slate-500">Kehadiran peserta dicatat setelah pengajuan disetujui, melalui tombol <b>Tinjau</b>.</p>

        <div v-if="error" role="alert" class="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">
          {{ error }}
          <button v-if="conflict" type="button" class="mt-2 block underline" @click="emit('reload')">Muat ulang data terbaru</button>
        </div>
      </form>

      <div class="flex shrink-0 justify-end gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
        <button type="button" class="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-100" @click="emit('close')">Batal</button>
        <button v-if="!terkunci" type="submit" form="form-pengajuan" :disabled="saving" class="rounded-xl bg-[#075b34] px-5 py-3 text-sm font-bold text-white hover:bg-[#06472a] disabled:opacity-60">
          {{ saving ? 'Menyimpan…' : !isEdit ? 'Kirim Pengajuan' : isRevisi ? 'Kirim Revisi' : 'Simpan' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
@reference "../../assets/main.css";

.field {
  @apply mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 font-normal text-slate-900 focus:border-[#075b34] focus:outline-none focus:ring-2 focus:ring-emerald-100;
}

.pj-form input:not([type='radio']),
.pj-form select,
.pj-form textarea {
  color: #0f172a !important;
  background-color: #ffffff !important;
  -webkit-text-fill-color: #0f172a;
  color-scheme: light;
}

.pj-form label,
.pj-form p {
  color: #334155;
}
</style>
