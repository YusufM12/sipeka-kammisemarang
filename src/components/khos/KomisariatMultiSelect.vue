<script setup>
import { computed } from 'vue'

/**
 * Pilih satu atau lebih komisariat (kelompok MK Khos lintas komisariat).
 * v-model: array nama komisariat; urutan = urutan dipilih.
 */
const props = defineProps({
  modelValue: { type: Array, default: () => [] },
  options: { type: Array, default: () => [] },
})

const emit = defineEmits(['update:modelValue'])

// Nilai lama yang tidak ada di daftar referensi tetap ditampilkan.
const semua = computed(() => [...new Set([...props.options, ...props.modelValue])].sort((a, b) => a.localeCompare(b, 'id')))

function toggle(k) {
  emit('update:modelValue', props.modelValue.includes(k) ? props.modelValue.filter((x) => x !== k) : [...props.modelValue, k])
}
</script>

<template>
  <div class="rounded-xl border border-slate-300 bg-white">
    <div class="flex min-h-11 flex-wrap gap-1.5 border-b border-slate-100 p-2">
      <span v-if="!modelValue.length" class="px-2 py-1 text-sm text-slate-400">Belum ada komisariat dipilih</span>
      <span v-for="k in modelValue" :key="k" class="flex items-center gap-1 rounded-lg bg-green-50 px-2 py-1 text-xs font-semibold text-green-800">
        {{ k }}
        <button type="button" class="text-green-700/60 hover:text-red-600" :aria-label="`Hapus ${k}`" @click="toggle(k)">✕</button>
      </span>
    </div>

    <div class="grid max-h-44 gap-x-3 overflow-y-auto p-2 sm:grid-cols-2">
      <label v-for="k in semua" :key="k" class="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
        <input type="checkbox" class="accent-[#075b34]" :checked="modelValue.includes(k)" @change="toggle(k)" />
        {{ k }}
      </label>
    </div>
  </div>
</template>
