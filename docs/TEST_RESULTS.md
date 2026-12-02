# SIPEKA — Test Results

## MK Khos lintas komisariat + data berjalan (migration 0008) (2026-11-28)

| Pemeriksaan | Hasil |
|---|---|
| `npm test` (14 suite) | **685/685 PASS** (2F 113, 5 35) |
| `npm run test:produksi` (DB kosong, termasuk 0008) | 18/18 PASS |
| `npx eslint src` / `npm run build` | bersih / berhasil |

## Tahap 4 langkah 2 + peralihan produksi (2026-11-28)

| Pemeriksaan | Hasil |
|---|---|
| `npm test` (14 suite; `DB` = sipeka-prod di konfigurasi, uji tetap lokal) | **659/659 PASS** (7-impor 45, 8-khos-awal 20) |

## Tahap 4 langkah 1 — alat impor Excel (2026-11-28)

| Pemeriksaan | Hasil |
|---|---|
| `npm test` (13 suite, termasuk `7-impor` dengan Excel tiruan 38/38) | **632/632 PASS** |
| `npm run test:produksi` | 18/18 PASS |

## Revisi akses Member + persiapan produksi (2026-11-28)

| Pemeriksaan | Hasil |
|---|---|
| `npm test` (12 suite) | **594/594 PASS** (2E 86, 2F 93, 2G 47, 6 21; lainnya tetap) |
| `npm run test:produksi` (gladi setup DB produksi kosong) | **18/18 PASS** |
| `npx eslint src` / `npm run build` | bersih / berhasil |

## Tahap 3 selesai — Dashboard & Monitoring + regresi penuh (2026-11-28)

| Suite | Hasil |
|---|---|
| 2C / 2D / 2E / 2F / 2G | 102/102, 62/62, 84/84, 90/90, 46/46 |
| 3 Referensi | 7/7 |
| Login SIPEKA | 43/43 |
| 5 Kontrak UI MK Khos | 30/30 |
| 6 Kontrak UI Dashboard & Monitoring | 20/20 (baru) |
| Skrip browser: mutasi / users / pengajuan | 60/60, 24/24, 19/19 |
| **Total** | **587/587 PASS** |
| `npx eslint src` / `npm run build` | bersih / berhasil |

## Tahap 3 bagian 3 — MK Khos frontend (2026-11-28)

| Pemeriksaan | Hasil |
|---|---|
| `npx eslint src` | bersih |
| `npm run build` | berhasil |
| Suite `5-khos-ui` (payload UI → Worker utuh, login sesi, Origin) | **30/30 PASS** |
| Backend | tidak berubah sejak 537/537 |

## Tahap 2H — `npm test` (2026-11-28)

| Suite | Hasil |
|---|---|
| 2C Arsip & Pemulihan Mutasi | 102/102 |
| 2D Manajemen Pengguna | 62/62 |
| 2E Pengajuan MK | 82/82 |
| 2F MK Khos | 90/90 |
| 2G Monitoring | 46/46 |
| Skrip browser: mutasi / users / pengajuan | 60/60, 24/24, 19/19 |
| **Total** | **485/485 PASS** (~2,5 menit) |
| Uji deteksi regresi (bug disuntikkan) | Terdeteksi: FAIL 42/46, exit 1 |

## Tahap 2G — Monitoring (2026-11-28)

### Lokal

| Pengujian | Hasil |
|---|---|
| Suite 2G: perhatian (7 kategori, filter, scope Member), kelompok (4 alasan), beban Pemandu, kandidat level, ringkasan (konsistensi dengan daftar), akses & metode | **46/46 PASS** |
| Regresi 2C / 2D / 2E / 2F | **102/102, 62/62, 82/82, 90/90 PASS** |

## Tahap 2F — MK Khos (2026-11-28)

### Lokal (schema pra-2C → bootstrap Super Admin → 0003 → 0004 → 0005 → 0006)

| Pengujian | Hasil |
|---|---|
| Suite 2F: materi, buat kelompok, Kader API vs kelompok, anggota (tambah/keluar/bergabung kembali), pertemuan & absensi, perkembangan & visibilitas, riwayat, ganti Pemandu, Pemandu Mutasi, konkurensi, selesai, trigger, integritas | **90/90 PASS** |
| Regresi 2C / 2D / 2E | **102/102, 62/62, 82/82 PASS** |
| Skrip browser via shim: mutasi / users / pengajuan | 60/60, 24/24, 19/19 |

### Remote

Uji remote 2D/2E dilewati (keputusan Product Owner). Migration 0004 dan 0005 terverifikasi sudah terpasang.

## Tahap 2E — Pengajuan MK Klasikal (2026-11-28)

### Lokal (schema pra-2C → bootstrap Super Admin → 0003 → 0004 → 0005)

| Pengujian | Hasil |
|---|---|
| Suite 2E: create/validasi, visibilitas per komisariat, update, proses, revisi, pemateri Mutasi, setelah disetujui, selesai & kehadiran, batal, ditolak, trigger, konkurensi, integritas | **82/82 PASS** |
| Regresi suite 2C | **102/102 PASS** |
| Regresi suite 2D (+ aturan Member wajib komisariat) | **62/62 PASS** |
| Skrip browser via shim: mutasi / users / pengajuan | 60/60, 24/24, 19/19 |

### Remote

Belum dijalankan.

## Tahap 2D — Manajemen Pengguna (2026-11-28)

### Lokal (D1 lokal terisolasi: schema pra-2C → bootstrap Super Admin → 0003 → 0004)

| Pengujian | Hasil |
|---|---|
| Guard 0004 (tanpa Super Admin aktif → batal, kolom tidak bertambah) | PASS |
| Suite 2D (model email-only): create/validasi, update, konkurensi, proteksi diri, Super Admin terakhir, eskalasi, kader tidak terpengaruh, list/filter, integritas | **62/62 PASS** (termasuk aturan komisariat dari 2E) |
| Regresi suite 2C dengan 0004 terpasang | **102/102 PASS** |
| Skrip browser `users-remote-tests.js` (via fetch shim) | 24/24 PASS |
| Skrip browser `mutasi-remote-tests.js` (via fetch shim, dengan 0004) | 60/60 PASS |

### Remote

Belum dijalankan.

## Tahap 2C — Arsip dan Pemulihan Mutasi (2026-11-28)

### A. Lokal (D1 lokal terisolasi via `getPlatformProxy`, schema dari backup pra-2C + migration 0003)

| Kelompok | Hasil |
|---|---|
| Guard migration 0003 (ada kader Mutasi → migration batal, tabel lama utuh) | PASS |
| Mutasi dan pemulihan kader biasa (validasi, version, Mutasi berulang) | 33/33 |
| Mutasi Pemandu, profil, mentee, pengalihan mentee | 18/18 |
| Pemegang akun aktif | 4/4 |
| Konkurensi (3x paralel, 5 putaran x 10 paralel, Mutasi vs PATCH) | 9/9 |
| Filter dan pagination | 8/8 |
| RBAC (Member 403, tanpa user 401, regresi baca Member) | 7/7 |
| Invariant database (trigger, FK, JSON, rollback assertion, bukti 0-row commit) | 10/10 |
| Regresi 2A | 4/4 |
| Query integritas a–e | 5/5 |
| **Total** | **102/102 PASS** |

Skrip: dijalankan dari scratchpad sesi Claude, tidak disimpan di repository.

### B. Remote (`sipeka-api`, D1 `sipeka-db`)

| Pengujian | Hasil |
|---|---|
| `GET /api/health`, `GET /api/me` | OK |
| `SipekaMutasiTests.run()`, sebelum perbaikan | 59/60. FAIL: concurrent restore → 500 |
| `SipekaMutasiTests.run()`, setelah perbaikan | **60/60 PASS** |
| `SipekaMutasiTests.stress()` (3 putaran x 5 Mutasi + 5 Restore paralel) | **7/7 PASS**, 0 respons 5xx |
| Query integritas a–e (Mutasi ↔ arsip, akun, saldo audit, FK) | 0 pelanggaran |
| Audit ganda per `operationId` | 0 |
| `_sipeka_assert` kosong | Ya |
| Member RBAC remote | Belum dijalankan (hanya ada 1 akun) |
| Akses tanpa autentikasi | Tidak diuji ulang di 2C (dijamin oleh `authenticate()` di `index.js`, Tahap 1) |
