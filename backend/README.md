# SIPEKA — Tahap 1D (fondasi)

Folder ini hanya menyiapkan skema D1. **Belum ada API, autentikasi, atau sinkronisasi Google Sheets aktif.** Jangan publikasikan data kader sebelum kontrol akses backend selesai.

## Menyiapkan D1 (setelah login Cloudflare)
1. Dari folder project utama, jalankan `npx wrangler login`.
2. Buat database: `npx wrangler d1 create sipeka-db` dan simpan database_id yang dihasilkan.
3. Untuk uji lokal, jalankan `npx wrangler d1 execute sipeka-db --local --file=backend/schema.sql`.
4. Untuk database remote yang sudah disiapkan: `npx wrangler d1 execute sipeka-db --remote --file=backend/schema.sql`.
5. Worker nantinya membutuhkan binding D1 bernama `DB` dan autentikasi server-side. Jangan masukkan kredensial ke Vue/Vite.

## Aturan migrasi
- Spreadsheet Kader 2026 menjadi sumber utama; spreadsheet Pemandu 2024 tidak diimpor.
- Pemandu = jenjang AB3 atau flag Pemandu/Instruktur; Instruktur selalu Pemandu.
- Keaktifan kosong = Belum Diverifikasi, bukan Aktif.
- Mutasi dipisah ke arsip snapshot; tujuan mutasi tidak disimpan.
- Data asli harus diverifikasi sebelum impor, terutama duplikat dan jenjang Pemandu/Instruktur yang tercampur.
- ID kader harus permanen. `data_tambahan_json` bersifat sementara untuk kolom sumber yang belum dipetakan.
- `users.role` bukan `kader.jenjang`. Hanya Super Admin yang boleh mengatur role.
- Endpoint baca maupun tulis harus diautentikasi dan dibatasi server-side; audit log dan optimistic locking `version` untuk mencegah konflik update.

## Status
- UI dan Pinia masih dummy; perubahan belum persisten setelah refresh.
- Skema SQL siap diuji lokal, **belum diuji terhadap Cloudflare D1 remote**.
- Tahap berikutnya: audit kolom Excel, impor tervalidasi, Worker + login, lalu sinkronisasi Sheets.
