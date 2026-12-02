<script setup>
import { ref } from 'vue'
import { RouterView } from 'vue-router'

import AppSidebar from '@/components/layout/AppSidebar.vue'
import AppNavbar from '@/components/layout/AppNavbar.vue'

const sidebarOpen = ref(false)
</script>

<template>
  <div class="min-h-screen bg-[#f6f8f6]">
    <AppSidebar
      :open="sidebarOpen"
      @close="sidebarOpen = false"
    />

    <div class="lg:pl-72">
      <AppNavbar @toggle-sidebar="sidebarOpen = !sidebarOpen" />

      <main class="px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <RouterView />
      </main>
    </div>
  </div>
</template>
