<script setup>
import { ref } from 'vue'

const activeSection = ref('alur')

const sections = [
  {
    id: 'alur',
    label: 'Alur Kaderisasi',
    icon: '↗',
  },
  {
    id: 'level',
    label: 'Level Kader',
    icon: '◈',
  },
  {
    id: 'peran',
    label: 'Peran Kaderisasi',
    icon: '♟',
  },
  {
    id: 'pembinaan',
    label: 'Pembinaan',
    icon: '◎',
  },
  {
    id: 'sertifikasi',
    label: 'Sertifikasi',
    icon: '✓',
  },
]

const levelAB1 = [
  {
    nama: 'Muda',
    deskripsi:
      'Tahap awal perkembangan kader setelah mengikuti Daurah Marhalah 1.',
    syarat: [
      'Sudah mengikuti Daurah Marhalah 1',
    ],
  },
  {
    nama: 'Madya',
    deskripsi:
      'Kader AB 1 yang mulai aktif dalam pembinaan dan aktivitas kaderisasi.',
    syarat: [
      'Sudah mengikuti Daurah Marhalah 1',
      'Aktif di komisariat',
      'Mengikuti MK Khos minimal 3 kali',
      'Mengikuti MK Klasikal minimal 2 kali',
      'Mengikuti Mentoring/Liqo/LDK',
    ],
  },
  {
    nama: 'Utama',
    deskripsi:
      'Tahap perkembangan tertinggi pada jenjang AB 1.',
    syarat: [
      'Sudah mengikuti Daurah Marhalah 1',
      'Aktif di komisariat',
      'Mengikuti MK Khos minimal 6 kali',
      'Mengikuti MK Klasikal minimal 6 kali',
      'Mengikuti Mentoring/Liqo/LDK',
    ],
  },
]

const levelAB2 = [
  {
    nama: 'The Next Level',
    deskripsi:
      'Tahap perkembangan awal pada jenjang AB 2.',
    syarat: [
      'Sudah mengikuti Daurah Marhalah 2',
      'Aktif di komisariat atau PD',
      'Masuk struktur pengurus komisariat atau PD',
      'Mengikuti Mentoring/Liqo/LDK',
    ],
  },
  {
    nama: 'The Guide Maker',
    deskripsi:
      'Tahap lanjutan AB 2 dengan keterlibatan aktif dalam proses kaderisasi.',
    syarat: [
      'Sudah mengikuti Daurah Marhalah 2',
      'Sudah mengikuti DPMK atau TFI',
      'Aktif di komisariat atau PD',
      'Masuk struktur pengurus komisariat atau PD',
      'Mengikuti Mentoring/Liqo/LDK',
      'Aktif menjalankan peran Pemandu atau Instruktur',
    ],
  },
]
</script>

<template>
  <div class="mx-auto max-w-7xl">

    <!-- ========================= -->
    <!-- HEADER -->
    <!-- ========================= -->
    <section>
      <p class="text-sm font-semibold text-[#075b34]">
        Pusat Informasi
      </p>

      <h1 class="mt-1 text-2xl font-black text-gray-800">
        Informasi Kaderisasi
      </h1>

      <p class="mt-1 max-w-3xl text-sm leading-6 text-gray-500">
        Panduan singkat mengenai alur kaderisasi, level kader,
        peran kaderisasi, pembinaan, dan sertifikasi di SIPEKA.
      </p>
    </section>


    <!-- ========================= -->
    <!-- INFO BANNER -->
    <!-- ========================= -->
    <section
      class="mt-6 flex flex-col gap-4
             rounded-2xl border border-green-100
             bg-green-50 p-5
             sm:flex-row sm:items-center"
    >
      <div
        class="flex h-11 w-11 shrink-0
               items-center justify-center
               rounded-xl bg-white
               font-black text-[#075b34]"
      >
        i
      </div>

      <div>
        <p class="font-black text-gray-800">
          Informasi dalam pengembangan
        </p>

        <p class="mt-1 text-sm leading-6 text-gray-500">
          Beberapa ketentuan level dan sertifikasi masih akan
          disesuaikan dengan ketentuan kaderisasi final.
        </p>
      </div>
    </section>


    <!-- ========================= -->
    <!-- NAVIGATION -->
    <!-- ========================= -->
    <section
      class="mt-6 grid gap-3
             sm:grid-cols-2 lg:grid-cols-5"
    >
      <button
        v-for="item in sections"
        :key="item.id"
        :class="[
          'flex items-center gap-3 rounded-2xl border p-4 text-left transition',
          activeSection === item.id
            ? 'border-[#075b34] bg-[#075b34] text-white shadow-sm'
            : 'border-gray-100 bg-white text-gray-600 hover:border-green-200',
        ]"
        @click="activeSection = item.id"
      >
        <div
          :class="[
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-black',
            activeSection === item.id
              ? 'bg-white/15 text-white'
              : 'bg-green-50 text-[#075b34]',
          ]"
        >
          {{ item.icon }}
        </div>

        <p class="text-sm font-black">
          {{ item.label }}
        </p>
      </button>
    </section>


    <!-- ====================================================== -->
    <!-- ALUR KADERISASI -->
    <!-- ====================================================== -->
    <section
      v-if="activeSection === 'alur'"
      class="mt-6 rounded-2xl
             border border-gray-100
             bg-white p-6 shadow-sm"
    >
      <div>
        <p class="text-xs font-bold text-[#075b34]">
          PERJALANAN KADER
        </p>

        <h2 class="mt-1 text-xl font-black text-gray-800">
          Alur Kaderisasi
        </h2>

        <p class="mt-2 max-w-3xl text-sm leading-6 text-gray-500">
          Gambaran umum perjalanan kader berdasarkan jenjang
          kaderisasi. Peran Pemandu dan Instruktur dicatat
          secara terpisah dari jenjang kader.
        </p>
      </div>


      <!-- FLOW -->
      <div class="mt-8 overflow-x-auto pb-4">
        <div class="flex min-w-275 items-center">

          <!-- DM1 -->
          <div
            class="w-36 shrink-0 rounded-2xl
                   border border-gray-200
                   bg-gray-50 p-4 text-center"
          >
            <p class="text-xs font-bold text-gray-400">
              DAURAH
            </p>

            <p class="mt-1 font-black text-gray-800">
              DM 1
            </p>
          </div>

          <div class="h-0.5 w-10 shrink-0 bg-gray-200"></div>


          <!-- AB1 -->
          <div
            class="w-44 shrink-0 rounded-2xl
                   border border-green-200
                   bg-green-50 p-4 text-center"
          >
            <p class="text-xs font-bold text-green-600">
              JENJANG
            </p>

            <p class="mt-1 text-lg font-black text-[#075b34]">
              AB 1
            </p>

            <p class="mt-1 text-[11px] text-gray-500">
              Muda • Madya • Utama
            </p>
          </div>

          <div class="h-0.5 w-10 shrink-0 bg-gray-200"></div>


          <!-- SERTIFIKASI AB1 -->
          <div
            class="w-44 shrink-0 rounded-2xl
                   border border-amber-200
                   bg-amber-50 p-4 text-center"
          >
            <p class="text-xs font-bold text-amber-600">
              SERTIFIKASI
            </p>

            <p class="mt-1 font-black text-gray-800">
              Sertifikasi AB 1
            </p>
          </div>

          <div class="h-0.5 w-10 shrink-0 bg-gray-200"></div>


          <!-- DM2 -->
          <div
            class="w-36 shrink-0 rounded-2xl
                   border border-gray-200
                   bg-gray-50 p-4 text-center"
          >
            <p class="text-xs font-bold text-gray-400">
              DAURAH
            </p>

            <p class="mt-1 font-black text-gray-800">
              DM 2
            </p>
          </div>

          <div class="h-0.5 w-10 shrink-0 bg-gray-200"></div>


          <!-- AB2 -->
          <div
            class="w-48 shrink-0 rounded-2xl
                   border border-green-200
                   bg-green-50 p-4 text-center"
          >
            <p class="text-xs font-bold text-green-600">
              JENJANG
            </p>

            <p class="mt-1 text-lg font-black text-[#075b34]">
              AB 2
            </p>

            <p class="mt-1 text-[11px] text-gray-500">
              Next Level • Guide Maker
            </p>
          </div>

          <div class="h-0.5 w-10 shrink-0 bg-gray-200"></div>


          <!-- SERTIFIKASI AB2 -->
          <div
            class="w-44 shrink-0 rounded-2xl
                   border border-amber-200
                   bg-amber-50 p-4 text-center"
          >
            <p class="text-xs font-bold text-amber-600">
              SERTIFIKASI
            </p>

            <p class="mt-1 font-black text-gray-800">
              Sertifikasi AB 2
            </p>
          </div>

          <div class="h-0.5 w-10 shrink-0 bg-gray-200"></div>


          <!-- AB3 -->
          <div
            class="w-36 shrink-0 rounded-2xl
                   bg-[#075b34] p-4 text-center"
          >
            <p class="text-xs font-bold text-green-100">
              JENJANG
            </p>

            <p class="mt-1 text-lg font-black text-white">
              AB 3
            </p>
          </div>

        </div>
      </div>


      <!-- PENJELASAN -->
      <div class="mt-4 grid gap-4 md:grid-cols-3">

        <div
          class="rounded-xl border border-gray-100
                 bg-gray-50 p-4"
        >
          <p class="text-xs font-black text-gray-400">
            JENJANG
          </p>

          <p class="mt-1 font-black text-gray-800">
            AB 1 • AB 2 • AB 3
          </p>

          <p class="mt-2 text-xs leading-5 text-gray-500">
            Menunjukkan jenjang kaderisasi yang dimiliki
            oleh seorang kader.
          </p>
        </div>


        <div
          class="rounded-xl border border-gray-100
                 bg-gray-50 p-4"
        >
          <p class="text-xs font-black text-gray-400">
            LEVEL
          </p>

          <p class="mt-1 font-black text-gray-800">
            Perkembangan dalam Jenjang
          </p>

          <p class="mt-2 text-xs leading-5 text-gray-500">
            Digunakan untuk memantau perkembangan kader
            pada jenjang AB 1 dan AB 2.
          </p>
        </div>


        <div
          class="rounded-xl border border-gray-100
                 bg-gray-50 p-4"
        >
          <p class="text-xs font-black text-gray-400">
            PERAN
          </p>

          <p class="mt-1 font-black text-gray-800">
            Pemandu • Instruktur
          </p>

          <p class="mt-2 text-xs leading-5 text-gray-500">
            Merupakan peran kaderisasi dan bukan
            merupakan jenjang kader.
          </p>
        </div>

      </div>


      <div
        class="mt-5 rounded-xl
               border border-amber-100
               bg-amber-50 p-4"
      >
        <p class="text-sm leading-6 text-gray-600">
          <strong class="text-gray-800">
            Catatan:
          </strong>
          Sertifikasi merupakan bagian dari mekanisme
          perpindahan jenjang. Ketentuan detail sertifikasi
          akan dilengkapi setelah aturan final ditetapkan.
        </p>
      </div>
    </section>


    <!-- ====================================================== -->
    <!-- LEVEL KADER -->
    <!-- ====================================================== -->
    <section
      v-if="activeSection === 'level'"
      class="mt-6 space-y-5"
    >

      <!-- AB1 -->
      <div
        class="rounded-2xl border
               border-gray-100 bg-white
               p-6 shadow-sm"
      >
        <div
          class="flex flex-col gap-3
                 sm:flex-row sm:items-center
                 sm:justify-between"
        >
          <div>
            <p class="text-xs font-bold text-[#075b34]">
              JENJANG
            </p>

            <h2 class="mt-1 text-xl font-black text-gray-800">
              Anggota Biasa 1
            </h2>

            <p class="mt-1 text-sm text-gray-500">
              Memiliki tiga level perkembangan kader.
            </p>
          </div>

          <span
            class="w-fit rounded-full
                   bg-green-50 px-4 py-2
                   text-xs font-black text-[#075b34]"
          >
            3 Level
          </span>
        </div>


        <div
          class="mt-6 grid gap-4
                 lg:grid-cols-3"
        >
          <article
            v-for="(level, index) in levelAB1"
            :key="level.nama"
            class="rounded-2xl border
                   border-gray-100 p-5"
          >
            <div
              class="flex h-10 w-10
                     items-center justify-center
                     rounded-xl bg-green-50
                     font-black text-[#075b34]"
            >
              {{ index + 1 }}
            </div>

            <h3
              class="mt-4 text-lg font-black text-gray-800"
            >
              {{ level.nama }}
            </h3>

            <p
              class="mt-2 text-sm leading-6 text-gray-500"
            >
              {{ level.deskripsi }}
            </p>


            <div
              class="mt-5 border-t
                     border-gray-100 pt-4"
            >
              <p
                class="text-[11px] font-black
                       uppercase text-gray-400"
              >
                Indikator
              </p>

              <div class="mt-3 space-y-2">
                <div
                  v-for="syarat in level.syarat"
                  :key="syarat"
                  class="flex gap-2"
                >
                  <span
                    class="mt-0.5 text-sm
                           font-black text-[#075b34]"
                  >
                    ✓
                  </span>

                  <p
                    class="text-xs leading-5 text-gray-600"
                  >
                    {{ syarat }}
                  </p>
                </div>
              </div>
            </div>
          </article>
        </div>
      </div>


      <!-- AB2 -->
      <div
        class="rounded-2xl border
               border-gray-100 bg-white
               p-6 shadow-sm"
      >
        <div
          class="flex flex-col gap-3
                 sm:flex-row sm:items-center
                 sm:justify-between"
        >
          <div>
            <p class="text-xs font-bold text-[#075b34]">
              JENJANG
            </p>

            <h2 class="mt-1 text-xl font-black text-gray-800">
              Anggota Biasa 2
            </h2>

            <p class="mt-1 text-sm text-gray-500">
              Memiliki dua level perkembangan kader.
            </p>
          </div>

          <span
            class="w-fit rounded-full
                   bg-green-50 px-4 py-2
                   text-xs font-black text-[#075b34]"
          >
            2 Level
          </span>
        </div>


        <div
          class="mt-6 grid gap-4
                 lg:grid-cols-2"
        >
          <article
            v-for="(level, index) in levelAB2"
            :key="level.nama"
            class="rounded-2xl border
                   border-gray-100 p-5"
          >
            <div class="flex items-center gap-3">
              <div
                class="flex h-10 w-10
                       items-center justify-center
                       rounded-xl bg-green-50
                       font-black text-[#075b34]"
              >
                {{ index + 1 }}
              </div>

              <h3
                class="text-lg font-black text-gray-800"
              >
                {{ level.nama }}
              </h3>
            </div>

            <p
              class="mt-4 text-sm leading-6 text-gray-500"
            >
              {{ level.deskripsi }}
            </p>

            <div
              class="mt-5 border-t
                     border-gray-100 pt-4"
            >
              <p
                class="text-[11px] font-black
                       uppercase text-gray-400"
              >
                Indikator
              </p>

              <div class="mt-3 space-y-2">
                <div
                  v-for="syarat in level.syarat"
                  :key="syarat"
                  class="flex gap-2"
                >
                  <span
                    class="mt-0.5 text-sm
                           font-black text-[#075b34]"
                  >
                    ✓
                  </span>

                  <p
                    class="text-xs leading-5 text-gray-600"
                  >
                    {{ syarat }}
                  </p>
                </div>
              </div>
            </div>
          </article>
        </div>


        <div
          class="mt-5 flex gap-3
                 rounded-xl border border-green-100
                 bg-green-50 p-4"
        >
          <div
            class="flex h-9 w-9 shrink-0
                   items-center justify-center
                   rounded-lg bg-white
                   font-black text-[#075b34]"
          >
            i
          </div>

          <p class="text-xs leading-5 text-gray-600">
            <strong class="text-gray-800">
              Level dan peran adalah dua hal berbeda.
            </strong>
            Seorang kader AB 2 dapat berstatus sebagai kader biasa,
            Pemandu, maupun Pemandu sekaligus Instruktur.
          </p>
        </div>
      </div>


      <!-- AB3 -->
      <div
        class="rounded-2xl bg-[#075b34]
               p-6 text-white shadow-sm"
      >
        <div
          class="flex flex-col gap-4
                 sm:flex-row sm:items-center"
        >
          <div
            class="flex h-12 w-12 shrink-0
                   items-center justify-center
                   rounded-xl bg-white/10
                   text-lg font-black"
          >
            3
          </div>

          <div>
            <p
              class="text-xs font-bold
                     uppercase text-green-100"
            >
              Anggota Biasa 3
            </p>

            <h2 class="mt-1 text-xl font-black">
              AB 3
            </h2>

            <p
              class="mt-2 max-w-2xl
                     text-sm leading-6 text-green-100"
            >
              Saat ini AB 3 belum memiliki pembagian
              level lanjutan di SIPEKA. Kader AB 3
              secara peran merupakan Pemandu, tetapi
              tidak selalu merupakan Instruktur.
            </p>
          </div>
        </div>
      </div>

    </section>


    <!-- ====================================================== -->
    <!-- PERAN KADERISASI -->
    <!-- ====================================================== -->
    <section
      v-if="activeSection === 'peran'"
      class="mt-6 space-y-5"
    >

      <!-- INTRO -->
      <div
        class="overflow-hidden rounded-2xl
               bg-[#075b34] p-6 shadow-sm"
      >
        <div
          class="flex flex-col gap-5
                 lg:flex-row lg:items-center
                 lg:justify-between"
        >
          <div>
            <p
              class="text-xs font-bold
                     uppercase text-green-100"
            >
              PERAN DALAM KADERISASI
            </p>

            <h2 class="mt-1 text-xl font-black text-white">
              Pemandu & Instruktur
            </h2>

            <p
              class="mt-2 max-w-2xl
                     text-sm leading-6 text-green-100"
            >
              Pemandu dan Instruktur bukan merupakan
              jenjang kaderisasi, melainkan peran yang
              dijalankan oleh kader dalam proses
              pembinaan dan kaderisasi.
            </p>
          </div>

          <div
            class="rounded-2xl border
                   border-white/10 bg-white/10
                   px-5 py-4"
          >
            <p
              class="text-xs font-bold text-green-100"
            >
              STRUKTUR DATA SIPEKA
            </p>

            <p
              class="mt-1 text-sm font-black text-white"
            >
              Jenjang ≠ Level ≠ Peran
            </p>
          </div>
        </div>
      </div>


      <!-- JALUR PERAN -->
      <div
        class="rounded-2xl border
               border-gray-100 bg-white
               p-6 shadow-sm"
      >
        <div>
          <p class="text-xs font-bold text-[#075b34]">
            HUBUNGAN PERAN
          </p>

          <h2
            class="mt-1 text-xl font-black text-gray-800"
          >
            Jalur Peran Kaderisasi
          </h2>

          <p
            class="mt-2 max-w-2xl
                   text-sm leading-6 text-gray-500"
          >
            DPMK dan TFI merupakan daurah yang berkaitan
            dengan pengembangan peran kader sebagai
            Pemandu dan Instruktur.
          </p>
        </div>


        <div
          class="mt-8 flex flex-col items-center"
        >

          <!-- KADER -->
          <div
            class="w-full max-w-sm rounded-2xl
                   border border-gray-200
                   bg-gray-50 p-5 text-center"
          >
            <p class="text-xs font-bold text-gray-400">
              STATUS DASAR
            </p>

            <p
              class="mt-1 text-lg font-black text-gray-800"
            >
              Kader
            </p>

            <p class="mt-1 text-xs text-gray-500">
              Memiliki jenjang kaderisasi AB 1, AB 2, atau AB 3
            </p>
          </div>


          <div class="flex h-10 items-center">
            <span class="text-xl font-black text-gray-300">
              ↓
            </span>
          </div>


          <!-- DPMK -->
          <div
            class="w-full max-w-xs rounded-2xl
                   border border-green-200
                   bg-green-50 p-5 text-center"
          >
            <p class="text-xs font-bold text-green-600">
              DAURAH
            </p>

            <p
              class="mt-1 text-lg font-black text-[#075b34]"
            >
              DPMK
            </p>

            <p class="mt-1 text-xs text-gray-500">
              Daurah untuk peran Pemandu
            </p>
          </div>


          <div class="flex h-10 items-center">
            <span class="text-xl font-black text-gray-300">
              ↓
            </span>
          </div>


          <!-- PEMANDU -->
          <div
            class="w-full max-w-sm rounded-2xl
                   bg-[#075b34] p-5 text-center"
          >
            <p class="text-xs font-bold text-green-100">
              PERAN
            </p>

            <p class="mt-1 text-xl font-black text-white">
              Pemandu
            </p>

            <p
              class="mt-2 text-xs leading-5 text-green-100"
            >
              Menjalankan peran pembinaan kader,
              termasuk pembinaan melalui MK Khos.
            </p>
          </div>


          <div class="flex h-10 items-center">
            <span class="text-xl font-black text-gray-300">
              ↓
            </span>
          </div>


          <!-- TFI -->
          <div
            class="w-full max-w-xs rounded-2xl
                   border border-red-200
                   bg-red-50 p-5 text-center"
          >
            <p class="text-xs font-bold text-red-500">
              DAURAH
            </p>

            <p
              class="mt-1 text-lg font-black text-[#d8232a]"
            >
              TFI
            </p>

            <p class="mt-1 text-xs text-gray-500">
              Daurah untuk peran Instruktur
            </p>
          </div>


          <div class="flex h-10 items-center">
            <span class="text-xl font-black text-gray-300">
              ↓
            </span>
          </div>


          <!-- INSTRUKTUR -->
          <div
            class="w-full max-w-sm rounded-2xl
                   bg-[#d8232a] p-5 text-center"
          >
            <p class="text-xs font-bold text-red-100">
              PERAN
            </p>

            <p class="mt-1 text-xl font-black text-white">
              Instruktur
            </p>

            <p
              class="mt-2 text-xs leading-5 text-red-100"
            >
              Peran kaderisasi lanjutan.
              Seorang Instruktur juga merupakan Pemandu.
            </p>
          </div>

        </div>
      </div>


      <!-- DETAIL PERAN -->
      <div class="grid gap-5 lg:grid-cols-2">

        <!-- PEMANDU -->
        <article
          class="rounded-2xl border
                 border-green-100 bg-white
                 p-6 shadow-sm"
        >
          <div class="flex items-center gap-4">
            <div
              class="flex h-12 w-12 shrink-0
                     items-center justify-center
                     rounded-xl bg-green-50
                     font-black text-[#075b34]"
            >
              P
            </div>

            <div>
              <p class="text-xs font-bold text-green-600">
                PERAN KADERISASI
              </p>

              <h3
                class="mt-1 text-lg font-black text-gray-800"
              >
                Pemandu
              </h3>
            </div>
          </div>


          <div class="mt-5 space-y-3">
            <div class="flex gap-3">
              <span class="font-black text-[#075b34]">
                ✓
              </span>

              <p class="text-sm leading-6 text-gray-600">
                Berkaitan dengan Daurah Pemandu
                Madrasah KAMMI (DPMK).
              </p>
            </div>

            <div class="flex gap-3">
              <span class="font-black text-[#075b34]">
                ✓
              </span>

              <p class="text-sm leading-6 text-gray-600">
                Dapat menjalankan pembinaan kelompok MK Khos.
              </p>
            </div>

            <div class="flex gap-3">
              <span class="font-black text-[#075b34]">
                ✓
              </span>

              <p class="text-sm leading-6 text-gray-600">
                Kader AB 3 secara peran termasuk Pemandu.
              </p>
            </div>
          </div>
        </article>


        <!-- INSTRUKTUR -->
        <article
          class="rounded-2xl border
                 border-red-100 bg-white
                 p-6 shadow-sm"
        >
          <div class="flex items-center gap-4">
            <div
              class="flex h-12 w-12 shrink-0
                     items-center justify-center
                     rounded-xl bg-red-50
                     font-black text-[#d8232a]"
            >
              I
            </div>

            <div>
              <p class="text-xs font-bold text-red-500">
                PERAN KADERISASI
              </p>

              <h3
                class="mt-1 text-lg font-black text-gray-800"
              >
                Instruktur
              </h3>
            </div>
          </div>


          <div class="mt-5 space-y-3">
            <div class="flex gap-3">
              <span class="font-black text-[#d8232a]">
                ✓
              </span>

              <p class="text-sm leading-6 text-gray-600">
                Berkaitan dengan Training for Instructor (TFI).
              </p>
            </div>

            <div class="flex gap-3">
              <span class="font-black text-[#d8232a]">
                ✓
              </span>

              <p class="text-sm leading-6 text-gray-600">
                Seorang Instruktur juga merupakan Pemandu.
              </p>
            </div>

            <div class="flex gap-3">
              <span class="font-black text-[#d8232a]">
                ✓
              </span>

              <p class="text-sm leading-6 text-gray-600">
                Seorang Instruktur belum tentu memiliki
                jenjang AB 3.
              </p>
            </div>

            <div class="flex gap-3">
              <span class="font-black text-[#d8232a]">
                ✓
              </span>

              <p class="text-sm leading-6 text-gray-600">
                Kader AB 3 juga belum tentu berperan
                sebagai Instruktur.
              </p>
            </div>
          </div>
        </article>

      </div>


      <!-- RELASI -->
      <div
        class="rounded-2xl border
               border-amber-100 bg-amber-50
               p-5"
      >
        <p
          class="text-xs font-black
                 uppercase text-amber-700"
        >
          Hubungan Peran
        </p>

        <div
          class="mt-4 grid gap-3
                 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div class="rounded-xl bg-white p-4">
            <p class="text-xs text-gray-400">
              Instruktur
            </p>

            <p
              class="mt-1 text-sm font-black text-gray-700"
            >
              Pasti Pemandu ✓
            </p>
          </div>

          <div class="rounded-xl bg-white p-4">
            <p class="text-xs text-gray-400">
              Pemandu
            </p>

            <p
              class="mt-1 text-sm font-black text-gray-700"
            >
              Belum tentu Instruktur
            </p>
          </div>

          <div class="rounded-xl bg-white p-4">
            <p class="text-xs text-gray-400">
              AB 3
            </p>

            <p
              class="mt-1 text-sm font-black text-gray-700"
            >
              Pasti Pemandu ✓
            </p>
          </div>

          <div class="rounded-xl bg-white p-4">
            <p class="text-xs text-gray-400">
              AB 3
            </p>

            <p
              class="mt-1 text-sm font-black text-gray-700"
            >
              Belum tentu Instruktur
            </p>
          </div>
        </div>
      </div>

    </section>


    <!-- ====================================================== -->
    <!-- PEMBINAAN -->
    <!-- ====================================================== -->
    <section
      v-if="activeSection === 'pembinaan'"
      class="mt-6"
    >
      <div
        class="rounded-2xl border
               border-gray-100 bg-white
               p-6 shadow-sm"
      >
        <p class="text-xs font-bold text-[#075b34]">
          PEMBINAAN KADER
        </p>

        <h2 class="mt-1 text-xl font-black text-gray-800">
          MK Khos & MK Klasikal
        </h2>

        <p
          class="mt-2 max-w-2xl
                 text-sm leading-6 text-gray-500"
        >
          SIPEKA mencatat aktivitas pembinaan sebagai
          bagian dari riwayat perkembangan masing-masing kader.
        </p>


        <div class="mt-7 grid gap-5 lg:grid-cols-2">

          <!-- MK KHOS -->
          <article
            class="rounded-2xl border
                   border-green-100 bg-green-50/50
                   p-6"
          >
            <div
              class="flex h-12 w-12
                     items-center justify-center
                     rounded-xl bg-[#075b34]
                     font-black text-white"
            >
              MK
            </div>

            <h3
              class="mt-5 text-lg font-black text-gray-800"
            >
              MK Khos
            </h3>

            <p
              class="mt-2 text-sm leading-6 text-gray-500"
            >
              Pembinaan dalam kelompok kecil bersama
              seorang Pemandu.
            </p>

            <div class="mt-5 space-y-3">
              <div class="flex gap-3">
                <span class="font-black text-[#075b34]">
                  ✓
                </span>

                <p class="text-sm leading-6 text-gray-600">
                  Kelompok terdiri dari kader binaan
                  dan seorang Pemandu.
                </p>
              </div>

              <div class="flex gap-3">
                <span class="font-black text-[#075b34]">
                  ✓
                </span>

                <p class="text-sm leading-6 text-gray-600">
                  Pertemuan dan kehadiran dicatat di SIPEKA.
                </p>
              </div>

              <div class="flex gap-3">
                <span class="font-black text-[#075b34]">
                  ✓
                </span>

                <p class="text-sm leading-6 text-gray-600">
                  Riwayat MK Khos terhubung dengan
                  profil masing-masing kader.
                </p>
              </div>
            </div>
          </article>


          <!-- MK KLASIKAL -->
          <article
            class="rounded-2xl border
                   border-red-100 bg-red-50/40
                   p-6"
          >
            <div
              class="flex h-12 w-12
                     items-center justify-center
                     rounded-xl bg-[#d8232a]
                     font-black text-white"
            >
              KL
            </div>

            <h3
              class="mt-5 text-lg font-black text-gray-800"
            >
              MK Klasikal
            </h3>

            <p
              class="mt-2 text-sm leading-6 text-gray-500"
            >
              Pembinaan dalam bentuk kelas atau forum
              dengan materi kaderisasi tertentu.
            </p>

            <div class="mt-5 space-y-3">
              <div class="flex gap-3">
                <span class="font-black text-[#d8232a]">
                  ✓
                </span>

                <p class="text-sm leading-6 text-gray-600">
                  Komisariat dapat mengajukan
                  pelaksanaan MK Klasikal.
                </p>
              </div>

              <div class="flex gap-3">
                <span class="font-black text-[#d8232a]">
                  ✓
                </span>

                <p class="text-sm leading-6 text-gray-600">
                  Pemateri dapat dicari berdasarkan
                  materi yang dikuasai Pemandu.
                </p>
              </div>

              <div class="flex gap-3">
                <span class="font-black text-[#d8232a]">
                  ✓
                </span>

                <p class="text-sm leading-6 text-gray-600">
                  Kehadiran tercatat pada riwayat
                  masing-masing kader.
                </p>
              </div>
            </div>
          </article>

        </div>


        <!-- PEMBINAAN LAIN -->
        <div
          class="mt-5 rounded-2xl
                 border border-gray-100
                 bg-gray-50 p-5"
        >
          <p
            class="text-xs font-black uppercase
                   text-gray-400"
          >
            Status Pembinaan
          </p>

          <p
            class="mt-2 text-sm leading-6 text-gray-600"
          >
            SIPEKA juga menyimpan status keterlibatan kader
            dalam pembinaan seperti
            <strong>Mentoring/Liqo</strong>,
            <strong>LDK</strong>, atau belum mengikuti keduanya.
          </p>
        </div>
      </div>
    </section>


    <!-- ====================================================== -->
    <!-- SERTIFIKASI -->
    <!-- ====================================================== -->
    <section
      v-if="activeSection === 'sertifikasi'"
      class="mt-6"
    >
      <div
        class="rounded-2xl border
               border-gray-100 bg-white
               p-6 shadow-sm"
      >
        <p class="text-xs font-bold text-[#075b34]">
          PERPINDAHAN JENJANG
        </p>

        <h2 class="mt-1 text-xl font-black text-gray-800">
          Sertifikasi Kader
        </h2>

        <p
          class="mt-2 max-w-3xl
                 text-sm leading-6 text-gray-500"
        >
          Sertifikasi merupakan mekanisme yang berkaitan
          dengan perpindahan jenjang kader.
        </p>


        <div class="mt-7 grid gap-4 lg:grid-cols-2">

          <!-- AB1 -->
          <div
            class="rounded-2xl border
                   border-gray-100 p-5"
          >
            <div
              class="flex flex-col gap-3
                     sm:flex-row sm:items-center
                     sm:justify-between"
            >
              <div>
                <p class="text-xs font-bold text-gray-400">
                  SERTIFIKASI
                </p>

                <h3
                  class="mt-1 text-lg font-black text-gray-800"
                >
                  Sertifikasi AB 1
                </h3>
              </div>

              <span
                class="w-fit rounded-full bg-green-50
                       px-3 py-1 text-xs
                       font-bold text-[#075b34]"
              >
                AB 1 → AB 2
              </span>
            </div>

            <p
              class="mt-4 text-sm leading-6 text-gray-500"
            >
              Digunakan sebagai bagian dari mekanisme
              perpindahan kader dari jenjang AB 1
              menuju AB 2.
            </p>

            <div
              class="mt-5 rounded-xl
                     bg-amber-50 p-4"
            >
              <p
                class="text-xs font-bold text-amber-700"
              >
                Ketentuan detail belum ditetapkan di SIPEKA.
              </p>
            </div>
          </div>


          <!-- AB2 -->
          <div
            class="rounded-2xl border
                   border-gray-100 p-5"
          >
            <div
              class="flex flex-col gap-3
                     sm:flex-row sm:items-center
                     sm:justify-between"
            >
              <div>
                <p class="text-xs font-bold text-gray-400">
                  SERTIFIKASI
                </p>

                <h3
                  class="mt-1 text-lg font-black text-gray-800"
                >
                  Sertifikasi AB 2
                </h3>
              </div>

              <span
                class="w-fit rounded-full bg-green-50
                       px-3 py-1 text-xs
                       font-bold text-[#075b34]"
              >
                AB 2 → AB 3
              </span>
            </div>

            <p
              class="mt-4 text-sm leading-6 text-gray-500"
            >
              Digunakan sebagai bagian dari mekanisme
              perpindahan kader dari jenjang AB 2
              menuju AB 3.
            </p>

            <div
              class="mt-5 rounded-xl
                     bg-amber-50 p-4"
            >
              <p
                class="text-xs font-bold text-amber-700"
              >
                Ketentuan detail belum ditetapkan di SIPEKA.
              </p>
            </div>
          </div>

        </div>


        <!-- WARNING -->
        <div
          class="mt-6 flex gap-4
                 rounded-2xl bg-gray-50 p-5"
        >
          <div
            class="flex h-10 w-10 shrink-0
                   items-center justify-center
                   rounded-xl bg-white
                   font-black text-gray-400"
          >
            !
          </div>

          <div>
            <p class="font-black text-gray-700">
              Menunggu ketentuan final
            </p>

            <p
              class="mt-1 text-sm leading-6 text-gray-500"
            >
              Mekanisme, persyaratan, dokumen,
              dan proses verifikasi sertifikasi
              akan ditambahkan setelah ketentuan
              kaderisasi dikonfirmasi.
            </p>
          </div>
        </div>

      </div>
    </section>

  </div>
</template>
