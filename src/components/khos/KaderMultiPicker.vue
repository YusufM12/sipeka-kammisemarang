<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'

import { getReferensi, listKader } from '@/api/kader'

/**
 * Pilih beberapa kader (operasional, bukan Mutasi) untuk anggota MK Khos.
 * Pencarian di server (maks. 50 hasil per pencarian).
 * v-model: array ID kader.
 */
const props = defineProps({
  modelValue: { type: Array, default: () => [] },
  exclude: { type: Array, default: () => [] },
  defaultKomisariat: { type: String, default: '' },
})

const emit = defineEmits(['update:modelValue'])

const cari = ref('')
const komisariat = ref(props.defaultKomisariat)
const jenjang = ref('')
const hasil = ref([])
const total = ref(0)
const loading = ref(false)
const error = ref('')
const komisariatOptions = ref([])
// id -> kader, agar chip terpilih tetap bernama walau tidak ada di hasil pencarian.
const dipilih = ref(new Map())

let timer = null

async function muat() {
  loading.value = true

  error.value = ''

  try {
    const result = await listKader({
      search: cari.value.trim() || undefined,
      komisariat: komisariat.value || undefined,
      jenjang: jenjang.value || undefined,
      limit: 50,
    })

    hasil.value = result.data

    total.value = result.pagination?.total ?? result.data.length
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

watch([cari, komisariat, jenjang], () => {
  clearTimeout(timer)

  timer = setTimeout(muat, 300)
})

watch(
  () => props.defaultKomisariat,
  (value) => {
    if (value && !props.modelValue.length) komisariat.value = value
  },
)

getReferensi()
  .then((r) => (komisariatOptions.value = r.data.komisariat))
  .catch(() => {})

muat()

onBeforeUnmount(() => clearTimeout(timer))

function toggle(k) {
  const ids = new Set(props.modelValue)

  if (ids.has(k.id)) {
    ids.delete(k.id)
  } else {
    ids.add(k.id)

    dipilih.value.set(k.id, k)
  }

  emit('update:modelValue', [...ids])
}

function namaDipilih(id) {
  return dipilih.value.get(id)?.nama || id
}
</script>

<template>
  <div class="picker rounded-xl border border-slate-200">
    <div v-if="modelValue.length" class="flex flex-wrap gap-1.5 border-b border-slate-100 p-3">
      <span v-for="id in modelValue" :key="id" class="flex items-center gap-1 rounded-lg bg-green-50 px-2 py-1 text-xs font-semibold text-green-800">
        {{ namaDipilih(id) }}
        <button type="button" class="text-green-700/60 hover:text-red-600" :aria-label="`Hapus ${namaDipilih(id)}`" @click="toggle({ id })">✕</button>
      </span>
    </div>

    <div class="grid gap-2 p-3 sm:grid-cols-4">
      <input v-model="cari" placeholder="Cari nama / kampus…" class="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2" />
      <select v-model="komisariat" class="rounded-lg border border-slate-300 px-2 py-2 text-sm">
        <option value="">Semua komisariat</option>
        <option v-for="k in komisariatOptions" :key="k" :value="k">{{ k }}</option>
      </select>
      <select v-model="jenjang" class="rounded-lg border border-slate-300 px-2 py-2 text-sm">
        <option value="">Semua jenjang</option>
        <option value="AB1">AB 1</option>
        <option value="AB2">AB 2</option>
        <option value="AB3">AB 3</option>
      </select>
    </div>

    <div class="max-h-64 overflow-y-auto border-t border-slate-100">
      <p v-if="loading" class="p-4 text-center text-xs text-slate-400">Memuat…</p>
      <p v-else-if="error" class="p-4 text-center text-xs text-red-600">{{ error }}</p>
      <p v-else-if="!hasil.length" class="p-4 text-center text-xs text-slate-400">Tidak ada kader.</p>

      <template v-else>
        <label
          v-for="k in hasil"
          :key="k.id"
          :class="['flex items-center gap-3 px-3 py-2 text-sm', exclude.includes(k.id) ? 'opacity-40' : 'cursor-pointer hover:bg-slate-50']"
        >
          <input type="checkbox" class="accent-[#075b34]" :checked="modelValue.includes(k.id)" :disabled="exclude.includes(k.id)" @change="toggle(k)" />
          <span class="min-w-0 flex-1">
            <span class="block truncate font-semibold text-slate-800">{{ k.nama }}</span>
            <span class="block truncate text-xs text-slate-500">
              {{ k.jenjang || '-' }} · {{ k.komisariat || '-' }}
              <span v-if="k.pemanduId" class="text-amber-700"> · sudah ber-Pemandu</span>
            </span>
          </span>
        </label>

        <p v-if="total > hasil.length" class="p-2 text-center text-[11px] text-slate-400">Menampilkan {{ hasil.length }} dari {{ total }}. Persempit pencarian.</p>
      </template>
    </div>
  </div>
</template>

<style scoped>
.picker input:not([type='checkbox']),
.picker select {
  color: #0f172a;
  background-color: #ffffff;
}
</style>
