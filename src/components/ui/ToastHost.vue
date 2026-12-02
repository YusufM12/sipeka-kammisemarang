<script setup>
import { useToast } from '@/composables/useToast'

const toast = useToast()

const styles = {
  success: 'border-green-200 bg-green-50 text-green-800',
  error: 'border-red-200 bg-red-50 text-red-800',
  info: 'border-slate-200 bg-white text-slate-700',
}

const icons = { success: '✓', error: '!', info: 'i' }
</script>

<template>
  <div class="pointer-events-none fixed bottom-4 right-4 z-200 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0">
    <div
      v-for="item in toast.items"
      :key="item.id"
      role="status"
      :class="['pointer-events-auto flex items-start gap-3 rounded-xl border p-4 text-sm font-semibold shadow-lg', styles[item.type]]"
    >
      <span class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/70 text-xs font-black">
        {{ icons[item.type] }}
      </span>

      <p class="flex-1 leading-5">{{ item.text }}</p>

      <button type="button" class="text-xs opacity-60 hover:opacity-100" aria-label="Tutup" @click="toast.dismiss(item.id)">
        ✕
      </button>
    </div>
  </div>
</template>
