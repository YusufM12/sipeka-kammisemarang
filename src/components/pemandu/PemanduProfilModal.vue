<script setup>
import { ref, watch } from 'vue'

import { listMateriMk, updateProfilPemandu } from '@/api/pemandu'

/**
 * Edit profil tambahan Pemandu (PATCH /api/pemandu/:id/profil).
 * Identitas (nama, kampus, jenjang, peran) diubah lewat Database Kader.
 * version 0 = profil belum pernah dibuat.
 */
const props = defineProps({
  open: Boolean,
  pemandu: { type: Object, default: null },
})

const emit = defineEmits(['close', 'saved', 'reload'])

const KESEDIAAN = ['MK Khos', 'MK Klasikal', 'Keduanya']

const KESIBUKAN = ['Mahasiswa', 'Bekerja', 'Mahasiswa dan Bekerja']

const form = ref({})

const materiBaru = ref('')

const saranMateri = ref([])

const saving = ref(false)

const error = ref('')

const conflict = ref(false)

watch(
  () => props.open,
  async (open) => {
    if (!open || !props.pemandu) return

    const p = props.pemandu.profil || {}

    form.value = {
      noHp: p.noHp || '',
      kesibukan: p.kesibukan || '',
      bidangPekerjaan: p.bidangPekerjaan || '',
      tahunDpmk: p.tahunDpmk ? String(p.tahunDpmk) : '',
      kesediaan: p.kesediaan || '',
      materi: [...(p.materi || [])],
      catatan: p.catatan || '',
    }

    materiBaru.value = ''

    error.value = ''

    conflict.value = false

    try {
      saranMateri.value = (await listMateriMk()).data.map((m) => m.nama)
    } catch {
      saranMateri.value = []
    }
  },
  { immediate: true },
)

function tambahMateri(nama = materiBaru.value) {
  const value = String(nama || '').trim()

  if (value && !form.value.materi.some((m) => m.toLowerCase() === value.toLowerCase())) {
    form.value.materi.push(value)
  }

  materiBaru.value = ''
}

function hapusMateri(index) {
  form.value.materi.splice(index, 1)
}

async function submit() {
  error.value = ''

  conflict.value = false

  if (form.value.tahunDpmk && !/^\d{4}$/.test(form.value.tahunDpmk)) {
    error.value = 'Tahun DPMK harus 4 digit.'

    return
  }

  saving.value = true

  const nullable = (v) => (String(v ?? '').trim() === '' ? null : String(v).trim())

  try {
    const result = await updateProfilPemandu(props.pemandu.id, {
      version: props.pemandu.profil?.version || 0,
      noHp: nullable(form.value.noHp),
      kesibukan: nullable(form.value.kesibukan),
      bidangPekerjaan: nullable(form.value.bidangPekerjaan),
      tahunDpmk: form.value.tahunDpmk ? Number(form.value.tahunDpmk) : null,
      kesediaan: nullable(form.value.kesediaan),
      materi: form.value.materi,
      catatan: nullable(form.value.catatan),
    })

    emit('saved', result.data.profil)
  } catch (err) {
    error.value = err.message

    conflict.value = err.status === 409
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
          <p class="text-xs font-semibold uppercase tracking-widest text-emerald-100">Profil Pemandu</p>

          <h2 class="mt-1 text-xl font-extrabold text-white">{{ pemandu?.nama }}</h2>
        </div>

        <button type="button" aria-label="Tutup" class="rounded-lg p-2 text-white hover:bg-white/15" @click="emit('close')">✕</button>
      </div>

      <form id="form-profil-pemandu" class="profil-form min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-6" @submit.prevent="submit">
        <p class="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
          Identitas, jenjang, dan peran Pemandu diubah melalui Database Kader. Form ini hanya untuk data tambahan Pemandu.
        </p>

        <div class="grid gap-4 sm:grid-cols-2">
          <label class="block text-sm font-semibold">
            Nomor HP
            <input v-model="form.noHp" inputmode="tel" placeholder="08xxxxxxxxxx" class="field" />
          </label>

          <label class="block text-sm font-semibold">
            Tahun DPMK
            <input v-model="form.tahunDpmk" inputmode="numeric" maxlength="4" class="field" />
          </label>
        </div>

        <div class="grid gap-4 sm:grid-cols-2">
          <label class="block text-sm font-semibold">
            Kesibukan
            <input v-model="form.kesibukan" list="opsi-kesibukan" class="field" />
            <datalist id="opsi-kesibukan"><option v-for="k in KESIBUKAN" :key="k" :value="k" /></datalist>
          </label>

          <label class="block text-sm font-semibold">
            Bidang Pekerjaan
            <input v-model="form.bidangPekerjaan" class="field" />
          </label>
        </div>

        <label class="block text-sm font-semibold">
          Kesediaan Membina
          <select v-model="form.kesediaan" class="field">
            <option value="">Belum diatur</option>
            <option v-for="k in KESEDIAAN" :key="k" :value="k">{{ k }}</option>
            <option v-if="form.kesediaan && !KESEDIAAN.includes(form.kesediaan)" :value="form.kesediaan">{{ form.kesediaan }}</option>
          </select>
        </label>

        <div>
          <p class="text-sm font-semibold">Materi yang Dikuasai</p>

          <div class="mt-2 flex flex-wrap gap-2">
            <span v-for="(m, i) in form.materi" :key="m" class="flex items-center gap-1 rounded-lg bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-700">
              {{ m }}
              <button type="button" class="text-green-900/60 hover:text-red-600" :aria-label="`Hapus ${m}`" @click="hapusMateri(i)">✕</button>
            </span>

            <span v-if="!form.materi.length" class="text-xs text-slate-400">Belum ada materi.</span>
          </div>

          <div class="mt-3 flex gap-2">
            <input v-model="materiBaru" list="opsi-materi" placeholder="Ketik atau pilih materi" class="field mt-0!" @keydown.enter.prevent="tambahMateri()" />
            <datalist id="opsi-materi"><option v-for="m in saranMateri" :key="m" :value="m" /></datalist>
            <button type="button" class="shrink-0 rounded-xl border border-slate-300 px-4 text-sm font-bold text-slate-700 hover:bg-slate-100" @click="tambahMateri()">
              Tambah
            </button>
          </div>
        </div>

        <label class="block text-sm font-semibold">
          Catatan
          <textarea v-model="form.catatan" rows="3" maxlength="3000" class="field"></textarea>
        </label>

        <div v-if="error" role="alert" class="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">
          {{ error }}
          <button v-if="conflict" type="button" class="mt-2 block underline" @click="emit('reload')">Muat ulang data terbaru</button>
        </div>
      </form>

      <div class="flex shrink-0 justify-end gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
        <button type="button" class="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-100" @click="emit('close')">
          Batal
        </button>

        <button type="submit" form="form-profil-pemandu" :disabled="saving" class="rounded-xl bg-[#075b34] px-5 py-3 text-sm font-bold text-white hover:bg-[#06472a] disabled:opacity-60">
          {{ saving ? 'Menyimpan…' : 'Simpan Profil' }}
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

.profil-form input,
.profil-form select,
.profil-form textarea {
  color: #0f172a !important;
  background-color: #ffffff !important;
  -webkit-text-fill-color: #0f172a;
  color-scheme: light;
}

.profil-form label,
.profil-form p {
  color: #334155;
}
</style>
