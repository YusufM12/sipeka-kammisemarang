<script setup>
import { RouterLink } from 'vue-router'
</script>

<template>
  <section class="mx-auto max-w-3xl py-12">
    <div class="rounded-3xl border border-amber-200 bg-white p-8 text-center shadow-sm sm:p-12">
      <div class="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-100 text-3xl">
        🛠️
      </div>
      <p class="text-sm font-bold uppercase tracking-widest text-amber-700">Under Maintenance</p>
      <h1 class="mt-3 text-3xl font-black text-gray-800">Sertifikasi Kader</h1>
      <p class="mx-auto mt-4 max-w-xl text-sm leading-7 text-gray-600">
        Fitur sertifikasi sedang dalam tahap pengembangan dan penyesuaian sistem.
        Untuk sementara, pengajuan, penilaian, dan pembaruan sertifikasi dinonaktifkan.
      </p>
      <p class="mt-3 text-sm text-gray-500">
        Data dan kode sertifikasi sebelumnya tetap disimpan untuk pengembangan berikutnya.
      </p>
      <RouterLink
        to="/"
        class="mt-8 inline-flex items-center justify-center rounded-xl bg-[#075b34] px-6 py-3 text-sm font-bold text-white hover:bg-[#06482a]"
      >
        Kembali ke Dashboard
      </RouterLink>
    </div>
  </section>
</template>
