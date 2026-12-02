# SIPEKA Backend — Pengujian

## Uji lokal otomatis (utama)

Dari folder `sipeka-backend`:

```powershell
npm test                 # semua suite (~2-3 menit)
npm test -- 2e 2f        # hanya suite tertentu (awalan id)
npm test -- --keep       # simpan database uji untuk diperiksa
```

- Setiap suite memakai **database D1 lokal baru** di folder sementara sistem. Database remote **tidak disentuh**, dan login Cloudflare Access tidak dibutuhkan (handler dipanggil langsung dengan akun uji).
- Urutan penyiapan: `tests/local/schema-baseline.sql` (schema setelah migration 0001–0002, **tanpa data**) → akun Super Admin dummy → semua `migrations/0003+` secara berurutan. Migration baru otomatis ikut diuji.
- Semua data uji bersifat dummy (`TEST-…`, email `@test.invalid`).

| Suite | Isi |
|---|---|
| `suite-2c-mutasi.mjs` | Arsip & pemulihan Mutasi, atomicity, trigger, konkurensi |
| `suite-2d-users.mjs` | Manajemen pengguna, proteksi Super Admin, eskalasi |
| `suite-2e-pengajuan.mjs` | Pengajuan MK Klasikal, alur status, kehadiran |
| `suite-2f-khos.mjs` | MK Khos, anggota/mentee, pertemuan, perkembangan, riwayat |
| `suite-2g-monitoring.mjs` | Monitoring dan ambang batas |
| `browser-shim.mjs` | Menjalankan skrip uji browser (`tests/*-remote-tests.js`) secara lokal |

**Wajib dijalankan sebelum setiap deploy** yang mengubah `src/` atau `migrations/`.

## Uji remote (opsional, setelah deploy)

Skrip `tests/*-remote-tests.js` dapat ditempel ke DevTools Console pada origin API yang sudah login sebagai Super Admin. Skrip ini membuat data dummy di database remote.

## Menambah migration atau fitur baru

1. Tambahkan `migrations/000N_nama.sql`. Runner otomatis menerapkannya.
2. Tambahkan suite `tests/local/suite-<tahap>-<modul>.mjs` (contoh pola: `suite-2g-monitoring.mjs`), lalu daftarkan di `SUITES` dalam `run-all.mjs`.
3. Jalankan `npm test` dan pastikan semua suite lulus.
