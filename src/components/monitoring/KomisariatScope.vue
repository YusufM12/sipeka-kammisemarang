<script setup>
import { ref } from 'vue'

import { getReferensi } from '@/api/kader'
import { useAuthStore } from '@/stores/auth'

/**
 * Cakupan data monitoring. Revisi Tahap 4: semua akun boleh memilih
 * komisariat ('' = semua). Halaman memberi pilihan awal komisariat akun
 * Member agar relevan.
 * v-model: nama komisariat atau ''.
 */
defineProps({ modelValue: { type: String, default: '' } })

const emit = defineEmits(['update:modelValue'])

const auth = useAuthStore()

const options = ref([])

getReferensi()
  .then((r) => (options.value = r.data.komisariat))
  .catch(() => {})
</script>

<template>
  <div class="w-full md:w-64">
    <p class="mb-2 text-xs font-bold text-gray-400">KOMISARIAT</p>

    <select
      :value="modelValue"
      class="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-semibold text-gray-700 outline-none focus:border-[#075b34]"
      @change="emit('update:modelValue', $event.target.value)"
    >
      <option value="">Semua Komisariat</option>
      <option v-for="k in options" :key="k" :value="k">{{ k }}{{ k === auth.user?.komisariat ? ' (komisariat Anda)' : '' }}</option>
    </select>
  </div>
</template>
