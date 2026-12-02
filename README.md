# SIPEKA — Sistem Informasi Pemandu dan Kader

Aplikasi web untuk mengelola kaderisasi KAMMI Daerah Semarang: data kader dan
Pemandu, pembinaan MK Khos dan MK Klasikal, serta monitoring dan evaluasi.

> **Repositori ini hanya berisi kode.** Tidak ada data kader, akun, backup
> database, maupun file Excel. Semua test memakai data tiruan
> (nama "Fulan", email `@test.invalid`).

## Fitur

| Fitur | Fungsi |
|---|---|
| Database Kader | Data kader per komisariat: jenjang (AB1/AB2/AB3), level, status, peran, riwayat pembinaan |
| MK Khos | Kelompok pembinaan (boleh lintas komisariat), pertemuan, absensi, catatan perkembangan |
| MK Klasikal | Pengajuan kegiatan oleh komisariat → verifikasi Admin → kehadiran peserta |
| Monitoring & Evaluasi | Kader perlu perhatian, kelompok perlu tindak lanjut, beban Pemandu, kandidat level |
| Dashboard | Ringkasan kaderisasi, jadwal terdekat, hal yang perlu ditindaklanjuti |
| Database Pemandu | Data Pemandu, kompetensi materi, jumlah binaan |
| Arsip Mutasi | Kader mutasi diarsipkan dan dapat dipulihkan |
| Manajemen Pengguna | Akun dengan peran Super Admin / Admin / Member; tidak dihapus, hanya dinonaktifkan |

Peran: **Admin** (pengurus daerah) mengelola data dan memverifikasi;
**Member** (akun komisariat & Pemandu) mencatat pembinaan dan mengajukan kegiatan.

## Teknologi

- Frontend: Vue 3, Vue Router, Pinia, Tailwind CSS, Vite
- Backend: Cloudflare Workers + D1 (SQLite), login sendiri (PBKDF2 + sesi cookie)
- Frontend hasil build disajikan oleh Worker yang sama (satu alamat, tanpa CORS)

## Struktur

```
src/                  Frontend Vue (views, components, api)
sipeka-backend/
  src/                Worker: routes API, auth
  migrations/         Migration D1 (0001–0008)
  produksi/           Skema dasar + prosedur menyiapkan database baru
  tests/local/        Test otomatis pada D1 lokal (data tiruan)
  tools/              Alat impor Excel & pembuatan Super Admin
docs/                 Catatan perubahan & hasil test
```

## Menjalankan di komputer sendiri

Kebutuhan: Node.js 22.18+ atau 24.12+.

```bash
npm install
cd sipeka-backend && npm install

# Test (membuat database D1 lokal sementara, tidak menyentuh server)
npm test
```

## Memasang ke Cloudflare milik sendiri

1. Buat database: `npx wrangler d1 create <nama-database>`.
2. Di `sipeka-backend/wrangler.jsonc`, ganti `database_name` dan `database_id`
   pada binding `DB` dengan milik Anda (binding `DB_UJI` boleh dihapus).
3. Siapkan skema dan akun Super Admin pertama mengikuti
   [`sipeka-backend/produksi/README.md`](sipeka-backend/produksi/README.md) bagian A.
4. Deploy: `cd sipeka-backend && npm run deploy`.

Jangan pernah menyimpan backup database, file Excel data kader, atau file akun
hasil `produksi:super-admin` di dalam folder proyek ini.
