# SIPEKA — Database produksi baru

Keputusan Product Owner (2026-11-28): data kader asli masuk ke database D1 **baru**
(`sipeka-prod`). Database lama (`sipeka-db`) berisi data uji dan tetap menjadi
tempat uji coba. Akun pengguna dibuat ulang manual (hanya Super Admin yang
disiapkan lewat skrip).

Prosedur ini sudah digladi pada database lokal kosong: `npm run test:produksi` (18 test).

## A. Menyiapkan database (aman, belum mengubah aplikasi yang berjalan)

Semua perintah dari folder `sipeka-backend`.

1. Buat database:
   ```
   npx wrangler d1 create sipeka-prod
   ```
   Catat `database_id` yang muncul (bukan rahasia).

2. Tambahkan entri kedua di `wrangler.jsonc` → `d1_databases` (binding `DB` tetap
   `sipeka-db`, sehingga aplikasi yang berjalan **tidak** berubah):
   ```jsonc
   { "binding": "DB_PROD", "database_name": "sipeka-prod", "database_id": "<id dari langkah 1>" }
   ```

3. Skema dasar (hanya bisa berjalan pada database kosong):
   ```
   npx wrangler d1 execute sipeka-prod --remote --file=produksi/0000-skema-dasar.sql
   ```

4. Buat file akun Super Admin (Anda mengetik nama akun, email, password; password
   tidak tampil dan hanya disimpan sebagai hash di folder privat):
   ```
   npm run produksi:super-admin
   ```
   Menghasilkan dua file di `<folder-privat>\`.

5. Langkah 1 akun → migrations → langkah 2 password (urutan wajib: migration 0004
   mensyaratkan Super Admin sudah ada, kolom password baru ada di 0007):
   ```
   npx wrangler d1 execute sipeka-prod --remote --file="<folder-privat>\super-admin-...-langkah1-akun.sql"
   npx wrangler d1 migrations apply sipeka-prod --remote
   npx wrangler d1 execute sipeka-prod --remote --file="<folder-privat>\super-admin-...-langkah2-password.sql"
   ```

6. Periksa (hanya baca):
   ```
   npx wrangler d1 execute sipeka-prod --remote --command "SELECT name FROM d1_migrations ORDER BY id"
   npx wrangler d1 execute sipeka-prod --remote --command "SELECT role, nama_akun, password_hash IS NOT NULL AS punya_password FROM users"
   ```

## B. Impor data kader (Tahap 4, langkah 1: data kader)

Simpan file Excel sumber di folder privat, mis. `<folder-privat>\`. Data tidak
dikirim ke mana pun; terminal hanya menampilkan **angka rekap**. Rincian per baris
ditulis ke `<folder-privat>\impor\`.

1. Periksa:
   ```
   npm run impor:periksa -- "<folder-privat>\<file>.xlsx"
   ```
   Buka `laporan-periksa-*.xlsx`: sheet **Pemblokir** (wajib diperbaiki di Excel),
   **Perlu Diperiksa** (boleh diimpor, diperbaiki kemudian di aplikasi), **Info**.

2. Buat SQL (otomatis digladikan pada database lokal sementara):
   ```
   npm run impor:sql -- "<folder-privat>\<file>.xlsx"
   ```
   Hanya lanjut bila tertulis **SIAP**.

3. Backup lalu impor (atomik: gagal = database kembali seperti semula; file yang
   sama tidak bisa diimpor dua kali):
   ```
   npx wrangler d1 export sipeka-prod --remote --output="<folder-backup>\backup-sipeka-prod-sebelum-impor.sql"
   npx wrangler d1 execute sipeka-prod --remote --file="<folder-privat>\impor\impor-kader-<tanggal>.sql"
   ```

4. Periksa (hanya baca):
   ```
   npx wrangler d1 execute sipeka-prod --remote --command "SELECT status_kader, COUNT(*) n FROM kader GROUP BY status_kader"
   ```

Simpan `peta-id-*.xlsx` (dipakai langkah 2: pembentukan kelompok MK Khos dari kolom
Pemandu, setelah Pemandu diverifikasi).

Aturan pemetaan: lihat `tools/impor-kader/normalisasi.mjs` (diuji dengan Excel
tiruan: `npm test -- 7`).

## B2. Kelompok MK Khos awal dari kolom Pemandu (Tahap 4, langkah 2)

Prasyarat: Pemandu sudah diverifikasi di aplikasi (jenjang AB2/AB3 + peran Pemandu
aktif). Terminal hanya menampilkan angka; nama ada di file privat.

1. Usulan (membaca database HANYA BACA):
   ```
   npm run khos:usulan -- --peta "<folder-privat>\impor\peta-id-<tanggal>.xlsx"
   ```
   Buka `usulan-kelompok-*.xlsx`, baca sheet **Petunjuk**, isi sheet **Usulan**
   (ID Pemandu, Buat? = Ya, nama kelompok, komisariat pengelola, tanggal mulai).
   Bila ada Pemandu yang perannya belum aktif: aktifkan di aplikasi, jalankan ulang usulan.

2. SQL dari usulan yang dikonfirmasi:
   ```
   npm run khos:sql -- --peta "<peta-id.xlsx>" --usulan "<usulan-kelompok.xlsx>"
   ```

3. Backup lalu jalankan (atomik; tidak bisa dijalankan dua kali):
   ```
   npx wrangler d1 export DB --remote --output="<folder-backup>\backup-sipeka-prod-sebelum-khos-awal.sql"
   npx wrangler d1 execute DB --remote --file="<folder-privat>\impor\khos-awal-<tanggal>.sql"
   ```
   Diuji dengan data tiruan: `npm test -- 8`.

## C. Peralihan aplikasi ke database produksi

Sudah disiapkan di `wrangler.jsonc`: binding `DB` = `sipeka-prod`, database uji lama
tetap terdaftar sebagai `DB_UJI` (tidak dipakai kode). Peralihan terjadi saat
`npm run deploy`. Setelah itu:

1. Login di `/login` dengan akun Super Admin baru (sesi & akun lama tidak berlaku).
2. Hapus file `super-admin-*.sql` di `<folder-privat>\`.
3. Buat ulang akun Admin/Member di Manajemen Pengguna.

Rollback: tukar nama binding `DB` <-> `DB_UJI` di `wrangler.jsonc`, lalu deploy ulang.

Skrip uji browser (`tests/*-remote-tests.js`) kini menolak berjalan di luar runner
lokal, karena membuat data uji permanen di database yang dipakai aplikasi.

## Pengaman

- `0000-skema-dasar.sql` gagal bila tabel `kader` sudah ada (tidak bisa menimpa DB lama).
- Langkah 1 tidak melakukan apa pun bila sudah ada akun; langkah 2 dibatalkan bila
  akun sudah punya password.
- File di `<folder-privat>\` berisi email & hash: hapus setelah berhasil login;
  jangan masuk Git.
