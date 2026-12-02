# SIPEKA — Changelog

## Kelompok MK Khos lintas komisariat & input data yang sudah berjalan (2026-11-28)

Keputusan Product Owner: (1) kelompok MK Khos gabungan beberapa komisariat → komisariat dapat dipilih **lebih dari satu**; (2) data MK Khos yang sudah berjalan harus bisa diinput (pertemuan di tanggal lampau). Kelompok dirapikan pemilik lewat aplikasi (bukan alat SQL).

**Migration 0008 (non-destruktif, belum diterapkan di remote)**: tabel `khos_kelompok_komisariat` (kelompok, komisariat, urutan) diisi dari kolom lama; kolom `khos_kelompok.komisariat` tetap = komisariat pertama (kompatibel). Trigger: terkunci saat kelompok Selesai; UPDATE baris langsung ditolak.

| File | Perubahan |
|---|---|
| `src/routes/khos.js` | `komisariat` menerima string atau array (1–20, duplikat diabaikan); respons `komisariat` (teks dipisah koma) + `komisariatList`; filter daftar lewat komisariat mana pun. Kelola anggota menerima `tanggalMasuk` (≥ tanggal mulai, ≤ hari ini; default hari ini). **Absensi pertemuan hanya untuk anggota yang sudah masuk pada tanggal pertemuan** (validasi & SQL). Tanggal mulai tidak boleh diubah ke sesudah pertemuan/tanggal masuk pertama |
| `src/routes/monitoring.js`, `src/routes/referensi.js` | Kelompok terhitung di setiap komisariatnya |
| `tools/khos-awal/buat-sql.mjs` | Mengisi tabel komisariat kelompok |
| `src/components/khos/KomisariatMultiSelect.vue` | Baru: pilih >1 komisariat (chip + daftar centang) |
| `KhosFormModal.vue` | Multi komisariat; petunjuk tanggal mulai untuk kelompok yang sudah berjalan |
| `AnggotaModal.vue` | Input tanggal masuk anggota baru |
| `PertemuanModal.vue` | Daftar absen mengikuti tanggal pertemuan (hanya anggota yang sudah masuk) |
| `KhosView.vue`, `KhosDetailView.vue` | Filter & tampilan multi komisariat |
| Test | 2F +20 (113), 5 +5 (35) |

## Tahap 4 langkah 2 — Kelompok MK Khos awal dari kolom Pemandu (2026-11-28)

Produksi berjalan di Worker `sipeka` (alamat `*.workers.dev`), `DB` = database produksi.
Status: suite `8-khos-awal` 20/20 dengan data tiruan. Belum dijalankan ke produksi (menunggu verifikasi Pemandu).

| File | Isi |
|---|---|
| `tools/khos-awal/cocok.mjs` | Normalisasi nama (sapaan Akh/Ukh/Mas/Mba/Kak/Ust… dibuang), skor kemiripan (persis / nama tidak lengkap / ejaan mirip / kata pertama), usulan per nama sumber. Isi otomatis HANYA bila cocok persis dengan tepat satu Pemandu aktif |
| `tools/khos-awal/buat-sql.mjs` | SQL atomik mengikuti `POST /api/khos`: kelompok (Pemandu harus operasional), anggota (bukan Mutasi / Pemandu sendiri / sudah berkelompok), `pemandu_id`, audit CREATE, pengaman per kelompok. Ejaan berbeda untuk Pemandu yang sama digabung satu kelompok; satu kader tidak bisa di dua usulan |
| `tools/khos-awal/khos-awal.mjs` | `npm run khos:usulan` / `khos:sql`. Membaca produksi hanya dengan SELECT; terminal hanya angka & nomor usulan; usulan (Petunjuk/Usulan/Anggota) & SQL di folder privat |
| `tests/local/suite-8-khos-awal.mjs` | 21 test rantai penuh dengan data tiruan |
| Perbaikan (temuan run pertama di produksi: banyak nama tidak ditemukan) | Kandidat kini juga kader berjenjang **kosong** (baris Pemandu/Instruktur diimpor tanpa jenjang), ditandai "jenjang BELUM diisi"; AB1 tetap dikecualikan |

Default usulan (dapat diubah pemilik di file): nama "MK Khos <Pemandu>", komisariat pengelola = komisariat Pemandu, tanggal mulai = hari ini, satu kelompok per Pemandu (> 12 anggota tetap dibuat, ditandai Monitoring).

## Tahap 4 — Impor data asli selesai & peralihan ke produksi (2026-11-28)

Impor ke `sipeka-prod` berhasil (dijalankan pemilik). Verifikasi hanya-baca: jumlah kader = jumlah baris sumber = jumlah audit `IMPORT_EXCEL`; jumlah Mutasi = jumlah arsip; semua komisariat baku; peran aktif belum diisi (menunggu verifikasi manual).

| File | Perubahan |
|---|---|
| `sipeka-backend/wrangler.jsonc` | `DB` = sipeka-prod (produksi); sipeka-db menjadi `DB_UJI` (rollback = tukar nama binding). Berlaku saat deploy |
| `sipeka-backend/tests/local/run-all.mjs` | Menyiapkan DB lokal lewat binding `DB` (bukan nama database) |
| `sipeka-backend/tests/*-remote-tests.js`, `tests/local/browser-shim.mjs` | Pengaman: skrip uji browser menolak berjalan kecuali dari runner lokal (`SIPEKA_UJI_LOKAL`), agar data uji permanen tidak masuk produksi |
| `sipeka-backend/produksi/README.md` | Bagian C diperbarui |
| `sipeka-backend/wrangler.jsonc` (alamat) | **Keputusan Product Owner:** tetap gratis di `workers.dev` (tanpa domain sendiri). Nama Worker `sipeka-api` → `sipeka`; subdomain akun diganti pemilik di dashboard. Worker lama `sipeka-api` dihapus setelah alamat baru terverifikasi. Konsekuensi: Rate Limiting login (butuh domain/zone) belum tersedia |

## Tahap 4 langkah 1 — Alat impor Excel "Dataset Kader" (2026-11-28)

Status: suite `7-impor` 38/38 dengan **Excel tiruan** (nama palsu). Belum ada impor ke remote. `sipeka-prod` sudah disiapkan pemilik (migrations 0001–0007, Super Admin dengan password).

| File | Isi |
|---|---|
| `tools/impor-kader/normalisasi.mjs` | Aturan pemetaan (fungsi murni): AB 1→AB1; Pemandu/Instruktur di Jenjang → jenjang kosong + `peranSumber`; status kosong/tak dikenal → Belum Diverifikasi; gender L/P/Ikhwan/Akhwat; B/C utama, K/L cadangan, berbeda → diperiksa; KAMMI.id V/v/TRUE → true, kosong → null; Tahun & Bulan-Tahun DM 1, Kadep, nama Pemandu sumber → `data_tambahan_json`; deteksi duplikat (identik = pemblokir) |
| `tools/impor-kader/buat-sql.mjs` | SQL atomik: pengaman awal (kader kosong + Super Admin ada), INSERT + audit `IMPORT_EXCEL` per kader, Mutasi lewat urutan yang sama dengan aplikasi (snapshot `SNAPSHOT_SQL` milik `mutasi.js`) sehingga dapat dipulihkan, pengaman akhir (jumlah) |
| `tools/impor-kader/gladi.mjs` | Gladi pada DB lokal sementara berskema produksi; termasuk uji impor ganda ditolak; DB dihapus setelahnya |
| `tools/impor-kader/impor-kader.mjs` | `npm run impor:periksa` / `impor:sql`. Terminal hanya rekap angka; laporan & peta ID (berisi nama) ke folder privat (`<folder-privat>\impor\`). Berhenti bila susunan header berbeda |
| `src/routes/mutasi.js` | `SNAPSHOT_SQL` & `SNAPSHOT_SCHEMA_VERSION` diekspor (tanpa perubahan perilaku) |
| `wrangler.jsonc` | Binding `DB_PROD` (sipeka-prod) tanpa `"remote": true`; aplikasi tetap `DB` = sipeka-db |
| `tests/local/suite-7-impor-excel.mjs` | 38 test: normalisasi, privasi terminal, pemblokir, header bergeser, gladi, hasil terbaca API, Mutasi dapat dipulihkan |
| `.gitignore` | + `*.xlsx`, konfigurasi sementara gladi |
| `tools/impor-kader/komisariat.mjs` | **Keputusan Product Owner:** nama baku komisariat "nama biasa + kampus kapital" (Soshum UNNES, Fatahillah UNNES, Tjokroaminoto UNDIP, Ar-Ruhul Jadid UNDIP, Kombes UNDIP, Mikonegoro UNDIP, Rosyiq UNDIP, FIB UNDIP, UIN Walisongo, POLINES, Kudus, UPI) dan UNISULLA/UNISULA → **UNISSULA**. Varian disatukan; ejaan asli disimpan (`komisariatSumber`); nama di luar daftar ditandai `KOMISARIAT_TIDAK_BAKU` |
| Perbaikan | Judul kolom berupa tautan (mis. "Input KAMMI.id") kini terbaca; format sel tak dikenal menjadi pemblokir `SEL_TIDAK_TERBACA` (tidak pernah tersimpan sebagai "[object Object]"). Suite 7: 44/44 |

## Tahap 4 persiapan — Database produksi baru (2026-11-28)

Keputusan Product Owner: data asli masuk ke D1 **baru** (`sipeka-prod`); `sipeka-db` (data uji) tetap untuk uji coba; akun pengguna dibuat ulang manual. Belum ada perubahan remote.

| File | Isi |
|---|---|
| `sipeka-backend/produksi/0000-skema-dasar.sql` | Skema sesudah 0001–0002 + penanda `d1_migrations`, tanpa data. Gagal bila tabel `kader` sudah ada |
| `sipeka-backend/tools/buat-super-admin.mjs` (`npm run produksi:super-admin`) | Pemilik mengetik nama akun/email/password (password tersembunyi); dua file SQL di folder privat di luar proyek (akun sebelum migrations, hash password sesudah migrations — urutan wajib karena 0004 mensyaratkan Super Admin) |
| `sipeka-backend/produksi/README.md` | Prosedur remote langkah demi langkah, peralihan & rollback |
| `sipeka-backend/tests/local/uji-setup-produksi.mjs` (`npm run test:produksi`) | Gladi bersih lokal: 18/18 |

## Revisi akses — Member lintas komisariat & kelompok MK Khos gabungan (2026-11-28)

Status: test diperbarui & lulus (2E 86, 2F 93, 2G 47, 5 30, 6 21); lint & build bersih. **Tanpa migration.** Perubahan aturan bisnis atas keputusan Product Owner (menggantikan sebagian keputusan 2F/2G).

### Keputusan Product Owner

1. **Admin & Super Admin = pengurus daerah.** Akun komisariat (mis. "Kaderisasi Fatahillah") dan akun **Pemandu** ber-role Member.
2. **Kelompok MK Khos boleh lintas komisariat** (keterbatasan Pemandu). `komisariat` kelompok kini berarti **komisariat pengelola**.
3. Admin/SA: membuat kelompok, mengubah anggota & Pemandu, menyelesaikan. **Member: mencatat pertemuan, absensi & catatan perkembangan untuk SEMUA kelompok.**
4. **Member melihat seluruh komisariat**: riwayat MK & catatan perkembangan kader, Monitoring & Dashboard (filter komisariat; pilihan awal = komisariat akun), daftar & detail pengajuan MK Klasikal.
5. Pengajuan MK Klasikal: Member tetap hanya **mengajukan, mengedit, membatalkan & mengabsen** pengajuan komisariatnya. Jumlah/arsip Mutasi tetap hanya Admin.

| File | Perubahan |
|---|---|
| `sipeka-backend/src/routes/khos.js` | `canRecord` = semua role terautentikasi; perkembangan selalu terlihat; riwayat MK tanpa batas komisariat. Pengelolaan kelompok tetap `requireAdmin` |
| `sipeka-backend/src/routes/monitoring.js` | `resolveKomisariat` tanpa pembatasan role (null = semua) |
| `sipeka-backend/src/routes/pengajuan.js` | Daftar & detail tanpa batas komisariat; `requireKelola` (403) pada edit, batal, selesai/absen untuk Member komisariat lain; kondisi SQL tulis tetap membatasi (lapisan kedua) |
| `src/views/KhosDetailView.vue`, `src/components/khos/KhosFormModal.vue` | Semua akun mencatat; label "Komisariat pengelola", info jumlah komisariat anggota |
| `src/views/KaderDetailView.vue` | Riwayat pembinaan terlihat untuk semua akun |
| `src/components/monitoring/KomisariatScope.vue`, `src/views/MonitoringView.vue`, `src/views/DashboardView.vue` | Member dapat memilih komisariat; pilihan awal komisariat akun |
| `src/views/PengajuanView.vue` | Filter komisariat untuk semua; tombol kelola hanya untuk pengajuan komisariat sendiri (Admin: semua) |
| `tests/local/suite-2e/2f/2g/5/6` | Ekspektasi disesuaikan; uji tambahan: Member lain tetap **403** untuk edit/batal/absen pengajuan, kelola anggota & edit kelompok; data tidak berubah saat ditolak |

## Tahap 3 bagian 4 — Dashboard & Monitoring ke API, pembersihan data dummy (2026-11-28)

Status: lint & build bersih; suite baru `6-dashboard-ui` 20/20. Hanya frontend + test — **tanpa migration, tanpa perubahan backend**. Dengan ini **seluruh halaman memakai API**; tidak ada lagi data dummy di `src/`.

| File | Perubahan |
|---|---|
| `src/api/monitoring.js` | Baru. Wrapper `/api/monitoring/*`, label kategori perhatian, label alasan kelompok (ambang dari `batas` API) |
| `src/components/monitoring/KomisariatScope.vue` | Baru. Admin memilih komisariat (atau semua); Member terkunci ke komisariat akun |
| `src/views/MonitoringView.vue` | Dari API. Kartu ringkasan, distribusi jenjang & status kader, pengajuan MK; tab Kader Perlu Perhatian (filter 7 kategori + jumlah, paginasi), Kelompok MK Khos (tindak lanjut), Beban Pemandu (rasio 1:15), Kandidat Level AB 1. Respons usang (ganti tab/filter cepat) diabaikan |
| `src/views/DashboardView.vue` | Dari API. Sapaan nama akun + tanggal (pilihan "periode" dummy dihapus), kartu kader/Pemandu/MK Khos/MK Klasikal, distribusi jenjang, persentase pembinaan, **Jadwal MK Klasikal Terdekat** (menggantikan "Aktivitas Terkini" dummy — tidak ada API aktivitas), daftar **Perlu Tindak Lanjut** (hanya yang > 0, bertaut ke halaman terkait). Admin melihat KAMMI Semarang; Member komisariatnya |
| `_prototipe-lama/` | Baru (di luar `src`, tidak ikut build, di-`.gitignore`). Berisi `KlasikalView`, rancangan UI Sertifikasi (`Sertifikasi*View`, `components/sertifikasi/`) dan semua store dummy (`kader`, `khos`, `klasikal`, `pemandu`, `sertifikasi`, `counter`) |
| `src/router/index.js` | Import `SertifikasiView` yang tidak terpakai dihapus (rute tetap halaman pemeliharaan) |
| `.gitignore` | + `_prototipe-lama/`, + `backup-sipeka-*.sql` (backup database tidak boleh masuk Git) |
| `sipeka-backend/tests/local/suite-6-dashboard-ui.mjs` | Baru, 20 test (field ringkasan, cakupan Admin/Member, jadwal terdekat, tab monitoring) |

## Tahap 3 bagian 3 — MK Khos frontend ke API (2026-11-28)

Status: lint & build bersih; suite baru `5-khos-ui` 30/30 (payload persis dari UI lewat Worker utuh + login sesi). Hanya frontend + test — **tanpa migration, tanpa perubahan backend**. Aturan bisnis mengikuti keputusan 2F.

| File | Perubahan |
|---|---|
| `src/api/khos.js` | Baru. Wrapper `/api/khos*`, konstanta absensi/metode, `alasanTindakLanjut()` (kriteria sama dengan Monitoring 2G: tanpa pertemuan > 30 hari, anggota > 12, tanpa anggota, Pemandu tidak operasional) |
| `src/views/KhosView.vue` | Dari API. Statistik (total, aktif, binaan, perlu tindak lanjut), filter komisariat/jenjang/status, penanda tindak lanjut per kartu. "+ Buat Kelompok" hanya Admin |
| `src/views/KhosDetailView.vue` | Dari API. Tab Anggota (kehadiran per anggota, riwayat keluar), Pertemuan (rekap + rincian absensi, ubah), Perkembangan (hanya bila API mengizinkan). Admin: Edit, Kelola Anggota, Selesaikan. Admin/Member komisariat kelompok: catat pertemuan & perkembangan. Kelompok Selesai = hanya baca |
| `src/components/khos/KhosFormModal.vue` | Baru. Buat/edit kelompok; Pemandu dari daftar Pemandu operasional (+ jumlah mentee); peringatan anggota ikut pindah saat Pemandu diganti |
| `src/components/khos/KaderMultiPicker.vue` | Baru. Pencarian kader di server (filter komisariat/jenjang), penanda "sudah ber-Pemandu" |
| `src/components/khos/AnggotaModal.vue` | Baru. Tambah & keluarkan anggota sekaligus (alasan wajib bila keluar) |
| `src/components/khos/PertemuanModal.vue` | Baru. Catat/ubah pertemuan; materi dari daftar + Lainnya; metode Offline/Online (opsi "Hybrid" dummy dihapus, tidak didukung API); absensi wajib lengkap, tombol "Tandai semua Hadir" |
| `sipeka-backend/tests/local/suite-5-khos-ui.mjs` | Baru, 30 test kontrak UI ↔ API |
| `src/api/client.js` | Komentar diperbarui (cookie sesi SIPEKA) |

## Koreksi Product Owner — Login SIPEKA, Akun, Absen & Pemateri MK Klasikal (2026-11-28)

Status: uji lokal lulus (`npm test` 537/537, uji asap end-to-end `wrangler dev`). Menunggu migration 0007, deploy, dan langkah transisi.

### Keputusan Product Owner

1. **Login SIPEKA sendiri (email + password)**, tanpa Gmail/akun Cloudflare. Cloudflare Access dilepas setelah Super Admin menyetel password.
2. **Akun**: nama akun bebas (contoh "Kaderisasi Fatahillah"). Komisariat tetap ada untuk Member (Member hanya mengelola komisariatnya), tetapi dipilih dari **dropdown**.
3. **Absen MK Klasikal**: setelah pengajuan disetujui → **Tinjau** → daftar **seluruh kader AB 1** + pencarian → klik Hadir → **Validasi** → yang tidak diklik tercatat **Tidak Hadir**. Hasil masuk riwayat MK Klasikal di profil kader. Kolom peserta di form pengajuan dihapus.
4. **Pemateri wajib** ditentukan saat mengajukan: Pemandu yang **menguasai materi** yang dipilih (dari profil Pemandu), atau usulan pembicara. Opsi "belum ditentukan" dihapus.

### Backend

| File | Perubahan |
|---|---|
| `migrations/0007_login_password.sql` | `users`: `password_hash`, `password_updated_at`, `must_change_password`, `failed_login_count`, `locked_until`. Tabel `sessions` (id = SHA-256 token) |
| `src/auth.js` | Baru. PBKDF2-SHA256 (salt 16 byte, iterasi via `PASSWORD_ITERATIONS`, default 15.000 karena paket Free 10 ms CPU; diukur ~0,47 ms/1.000 iterasi; rehash otomatis saat login bila iterasi dinaikkan), kebijakan password (≥10 karakter, huruf + angka), sesi cookie `HttpOnly; Secure; SameSite=Strict` (idle 12 jam, maks 7 hari) |
| `src/routes/auth.js` | Baru. `POST /api/auth/login`, `/logout`, `/password`. Pesan gagal seragam; kunci 15 menit setelah 5 kali gagal; ganti password menghentikan sesi lain |
| `src/index.js` | Autentikasi: sesi SIPEKA, lalu (masa transisi) JWT Cloudflare Access bila dikonfigurasi. **Semua request tulis `/api/*` wajib `Origin` = origin SIPEKA** (CSRF). Password sementara wajib diganti sebelum memakai fitur lain. `/api/me` + `authMethod`, `mustChangePassword`, `hasPassword`. Konfigurasi Access tidak lagi wajib |
| `src/routes/users.js` | Nama akun bebas (unik tanpa membedakan huruf besar/kecil); password awal saat membuat akun (bersifat sementara); `POST /api/users/:id/password` reset oleh Super Admin (menghentikan sesi, membuka kunci); response + `hasPassword`, `mustChangePassword`, `lockedUntil`. Audit tanpa isi password |
| `src/routes/pengajuan.js` | Pemateri wajib (create & update). Selesai: seluruh kader AB 1 operasional masuk daftar absen; hadir = diklik, sisanya tidak hadir |
| `tests/local/suite-4-auth.mjs` | Baru, 43 test (memanggil Worker utuh) |

### Frontend

| File | Perubahan |
|---|---|
| `src/views/LoginView.vue`, `src/views/GantiPasswordView.vue` | Baru. Halaman login SIPEKA; ganti password (wajib untuk password sementara) |
| `src/stores/auth.js`, `src/router/index.js`, `src/App.vue`, `src/api/client.js` | Login/logout; guard: belum login → `/login`, password sementara → `/ganti-password`; 401 di tengah pemakaian → kembali ke login |
| `src/components/layout/AppNavbar.vue` | Menu akun: Ganti Password, Keluar |
| `src/components/users/UserFormModal.vue`, `src/views/PenggunaView.vue` | Nama akun bebas, komisariat dropdown (hanya Member), password awal, Reset Password, penanda Terkunci / Belum ada password / Password sementara |
| `src/components/pengajuan/PengajuanFormModal.vue` | Materi dari daftar (+ Lainnya); pemateri wajib, Pemandu difilter sesuai materi yang dikuasai; peserta dihapus |
| `src/components/pengajuan/AbsenModal.vue` | Baru. Absen seluruh kader AB 1 (cari, filter komisariat, Hadir, Validasi dengan konfirmasi jumlah) |
| `src/components/pengajuan/PengajuanDetailModal.vue`, `src/views/PengajuanView.vue` | Tombol "Tinjau & Absen"; hasil absen ditampilkan setelah Selesai; Member tidak lagi mengedit pengajuan yang sudah disetujui |
| `src/components/pengajuan/KaderPicker.vue` | Dihapus |

### Catatan keamanan

- Setelah Access dilepas, halaman login dapat diakses publik. Perlindungan: password ter-hash, penguncian akun, sesi aman, CSRF, semua data hanya lewat API yang mewajibkan sesi. Disarankan menambah aturan **Rate Limiting** Cloudflare (WAF) untuk `/api/auth/login`.
- Iterasi PBKDF2 15.000 menyesuaikan batas CPU paket Free. Bila pindah ke paket Paid, set `PASSWORD_ITERATIONS` = 100000 di `wrangler.jsonc` (`vars`). Hash diperbarui otomatis saat pengguna login.

## Tahap 3 (bagian 3) — Manajemen Pengguna + Pengajuan MK / MK Klasikal (2026-11-28)

Status: build dan lint lulus. Menunggu deploy dan uji browser. Tidak ada perubahan backend.

| File | Perubahan |
|---|---|
| `src/views/PenggunaView.vue`, `src/components/users/UserFormModal.vue` | Baru. Route `/pengguna` (hanya `canManageUsers`). Daftar akun (cari, role, aktif/nonaktif), tambah/edit akun. Nama akun permanen; komisariat wajib untuk Member; role/email/status akun sendiri terkunci di form (juga dijaga API). Pengingat: email harus diizinkan juga di kebijakan Cloudflare Access |
| `src/api/pengajuan.js` | Baru |
| `src/components/pengajuan/KaderPicker.vue` | Baru. Pemilih peserta (pencarian kader dari API) |
| `src/components/pengajuan/PengajuanFormModal.vue` | Baru. Ajukan/edit/revisi: komisariat otomatis (Member) atau dipilih (Admin); materi dengan saran dari daftar materi; pemateri Pemandu / usulan pembicara / belum ditentukan; peserta; setelah Disetujui Member hanya dapat mengubah peserta; revisi menampilkan catatan verifikator dan otomatis dikirim ulang |
| `src/components/pengajuan/PengajuanDetailModal.vue` | Baru. Detail + aksi: Proses (Setujui / Perlu Revisi / Tolak, catatan wajib untuk revisi/tolak), Edit/Revisi, Batalkan (alasan wajib), Tandai Selesai dengan checklist kehadiran (hanya pada/setelah tanggal kegiatan) |
| `src/views/PengajuanView.vue` | Ditulis ulang di atas API; dipakai untuk dua menu: **Pusat Pengajuan** (`mode: pengajuan`, semua status + jumlah per tab) dan **MK Klasikal** (`mode: klasikal`, tab Terjadwal & Selesai). Bagian Sertifikasi dihapus dari Pusat Pengajuan selama modul Sertifikasi maintenance |
| `src/router/index.js` | Route `/pengguna`; `/mk-klasikal` memakai `PengajuanView` |
| `src/components/layout/AppSidebar.vue` | Menu Manajemen Pengguna (Super Admin) |

## Tahap 3 (bagian 2) — Database Pemandu + Arsip Mutasi (2026-11-28)

Status: build dan lint lulus. Menunggu deploy dan uji browser.

Tidak ada perubahan backend. Semua memakai API 2B/2C/2F yang sudah teruji.

| File | Perubahan |
|---|---|
| `src/api/pemandu.js` | Baru. Fungsi API Pemandu, `fetchAll` untuk endpoint berpaginasi |
| `src/components/pemandu/PemanduProfilModal.vue` | Baru. Edit profil Pemandu (HP, kesibukan, bidang, DPMK, kesediaan, materi dengan saran dari daftar materi MK, catatan); version 0 untuk profil baru; penanganan konflik 409 |
| `src/views/PemanduView.vue` | Data dari API (`pemandu_aktif`). Seluruh daftar dimuat sekali (jumlah Pemandu kecil) lalu difilter di browser: komisariat, kesibukan, kesediaan, materi, Instruktur. Jumlah kelompok aktif per Pemandu dari `/api/khos`. Mentee di atas 15 ditandai merah. Tombol "Tambah Pemandu" diganti tautan ke Database Kader, karena peran Pemandu ditetapkan pada data kader |
| `src/views/PemanduDetailView.vue` | Data dari API: kelompok binaan (aktif & selesai), daftar mentee, materi, profil; peringatan rasio 1:15; edit profil (Admin) |
| `src/views/ArsipMutasiView.vue` | Data dari API: pencarian/filter/pagination; detail snapshot (status sebelum Mutasi, peran, mentee, profil Pemandu); pemulihan dengan konfirmasi status yang akan dikembalikan |
| `src/components/layout/AppSidebar.vue` | Akun yang login (bukan nama yang tertulis di kode); menu Arsip Mutasi hanya untuk Admin/Super Admin |

## Tahap 3 (bagian 1) — Fondasi Frontend + Database Kader (2026-11-28)

Status: build dan uji lokal lulus. Menunggu deploy dan uji di browser oleh Product Owner.

### Keputusan Product Owner

- Frontend dan API **satu Worker, satu alamat** (Workers Static Assets). Satu login Cloudflare Access, tanpa CORS. Pengaman Origin API yang sudah ada tetap berlaku.
- Urutan pengerjaan: fondasi → Database Kader → Database Pemandu → Arsip Mutasi → Manajemen Pengguna → Pengajuan MK → MK Khos → Monitoring & Dashboard.

### Backend

| File | Perubahan |
|---|---|
| `sipeka-backend/wrangler.jsonc` | `assets`: direktori `../dist`, `not_found_handling: single-page-application`, `run_worker_first: ["/api/*"]` |
| `sipeka-backend/src/routes/referensi.js` | Baru. `GET /api/referensi` berisi pilihan komisariat, kampus, fakultas, level, status pembinaan (distinct dari data), dan enum baku |
| `sipeka-backend/src/index.js` | Registrasi `/api/referensi` |
| `sipeka-backend/package.json` | Script `build:frontend`, `deploy:check`, `deploy` (build Vue lalu deploy Worker) |
| `sipeka-backend/tests/local/suite-3-referensi.mjs` | Baru (7 test) |
| `public/_headers` | Header keamanan halaman: `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` |

### Frontend

| File | Perubahan |
|---|---|
| `src/api/client.js` | Baru. API client terpusat: `ApiError` (status, pesan dari server), deteksi sesi Access kedaluwarsa (redirect → 401), pesan default per status |
| `src/api/kader.js` | Baru. Fungsi API Database Kader |
| `src/stores/auth.js` | Baru. Sesi dari `/api/me`: `can(permission)`, `isAdmin`, label role. Satu-satunya state global |
| `src/composables/useToast.js`, `src/components/ui/ToastHost.vue` | Baru. Notifikasi |
| `src/App.vue` | Gerbang sesi: memuat, akses ditolak, atau aplikasi |
| `src/router/index.js` | Guard: sesi dimuat sebelum navigasi; `meta.permission` (contoh: Arsip Mutasi = `canViewArchive`) |
| `src/components/layout/AppNavbar.vue` | Menampilkan akun yang login (jabatan/nama akun, role, komisariat) |
| `src/components/kader/KaderFormModal.vue` | Baru. Form tambah/edit kader: aturan Pemandu/Instruktur ≥ AB2 tanpa otomatisasi dari jenjang, pilihan Pemandu dari API, Mutasi tidak lagi lewat dropdown status, edit hanya mengirim field yang berubah + `version`, penanganan konflik 409 (muat ulang) |
| `src/views/KaderView.vue` | Data dari API: pencarian (debounce), filter, dan pagination di server; statistik asli; tombol tambah hanya untuk Admin |
| `src/views/KaderDetailView.vue` | Data dari API; nama Pemandu (ditandai bila tidak operasional); riwayat MK Khos/Klasikal & perkembangan (sesuai hak akses); edit; tombol Mutasi (Admin) |

### Catatan

- Modul lain (Dashboard, Pemandu, MK Khos, Klasikal, Pengajuan, Monitoring, Arsip Mutasi) **masih memakai data dummy lama** sampai dimigrasi pada bagian berikutnya.
- Aturan lama "AB3 otomatis Pemandu" sudah dihapus dari halaman Kader. Masih ada di `src/stores/kader.js` (store dummy) yang akan dihapus setelah semua modul dimigrasi.

## Tahap 2H — Integration Testing Backend (2026-11-28)

Status: selesai.

- Seluruh suite uji lokal (sebelumnya hanya ada di folder sementara sesi) dipindahkan ke `sipeka-backend/tests/local/`.
- `npm test` menjalankan **8 suite (485 test)** terhadap database D1 lokal baru per suite: schema baseline tanpa data → bootstrap Super Admin dummy → semua migration 0003+. Database remote tidak disentuh.
- Runner terbukti mendeteksi regresi: bug yang sengaja disuntikkan (ambang beban Pemandu) menghasilkan FAIL 42/46 dan exit code 1.
- `sipeka-backend/package.json`: `"type": "module"` (kode `src/` sudah ESM; diperlukan agar Node dapat memuat route untuk pengujian; bundle Wrangler tidak berubah), script `test`, `deploy:check`, `deploy`.
- Panduan: `sipeka-backend/tests/README.md`.

Belum dicakup (Tahap 6): uji performa, uji backup & recovery, uji JWT Cloudflare Access end-to-end (saat ini diuji manual di remote).

## Tahap 2G — API Monitoring (2026-11-28)

Status: implementasi selesai, uji lokal lulus. **Tidak ada migration**; cukup deploy.

### Keputusan Product Owner

1. **Kader perlu perhatian** (kader non-Mutasi) jika memenuhi salah satu kriteria berikut:
   - status Kurang Aktif atau Tidak Aktif;
   - belum punya Pemandu, atau Pemandunya tidak operasional;
   - kehadiran MK Khos rendah (**Alpa pada 3 pertemuan terakhir berturut-turut** di kelompok aktif);
   - data belum lengkap (Belum Diverifikasi atau jenjang kosong).
2. **Kelompok perlu tindak lanjut** jika:
   - tidak ada pertemuan selama **30 hari** (acuannya pertemuan terakhir, atau tanggal mulai kalau belum pernah ada pertemuan);
   - anggota aktif **lebih dari 12**;
   - Pemandu tidak operasional;
   - tanpa anggota.
3. **Beban Pemandu**: target rasio **1:15**. Mentee aktif lebih dari 15 ditandai. Satu Pemandu boleh memegang lebih dari satu kelompok. Batas di atas hanya **ditandai**, tidak diblokir.
4. **Kandidat level AB1** (Muda → Madya → Utama) hanya ditampilkan:
   - Madya: hadir MK Khos ≥ 3 dan hadir Klasikal (pengajuan Selesai) ≥ 2;
   - Utama: hadir MK Khos ≥ 6 dan hadir Klasikal ≥ 6;
   - syarat kualitatif (status Aktif, ikut pembinaan) ditampilkan sebagai keterangan. Level tidak diubah otomatis.
5. **Akses**: Admin dan Super Admin melihat semua (boleh filter `komisariat`); Member otomatis dibatasi ke komisariat akunnya (403 jika meminta komisariat lain).
6. **Halaman Informasi tetap statis di frontend**, tanpa API.

Semua ambang batas ada di `MONITORING_CONFIG` (`src/routes/monitoring.js`) dan ikut dikirim di response `ringkasan.batas`.

### Endpoint (GET, hanya-baca; parameter `?komisariat=`)

| Path | Isi |
|---|---|
| `/api/monitoring/ringkasan` | Statistik kader (status, jenjang, komisariat, Pemandu/Instruktur, % pembinaan), jumlah perhatian per kategori, MK Khos (kelompok aktif, anggota, pertemuan 30 hari, kelompok mandek), Pengajuan MK per status, Pemandu beban berlebih, jumlah arsip Mutasi (Admin saja) |
| `/api/monitoring/perhatian` (`kategori`, `page`, `limit`) | Daftar kader beserta `alasan[]` |
| `/api/monitoring/kelompok` (`semua=true` untuk semua kelompok aktif) | Kelompok beserta `alasan[]` dan `hariSejakPertemuan` |
| `/api/monitoring/pemandu` | Pemandu operasional: jumlah mentee, kelompok aktif, kesediaan, `bebanBerlebih` |
| `/api/monitoring/kandidat-level` | Kandidat Madya/Utama beserta rincian syarat |

### File

| File | Perubahan |
|---|---|
| `sipeka-backend/src/routes/monitoring.js` | Baru |
| `sipeka-backend/src/index.js` | Registrasi `handleMonitoringRoutes` |

## Tahap 2F — API MK Khos (2026-11-28)

Status: implementasi selesai, uji lokal lulus. Menunggu migration 0006 di remote dan deploy. Uji remote 2D/2E dilewati atas keputusan Product Owner (waktu).

### Keputusan Product Owner

1. **Kelompok MK Khos = mentee Pemandu.** Anggota aktif kelompok otomatis memiliki `kader.pemandu_id` = Pemandu kelompok. Satu sumber kebenaran, dijaga trigger.
2. **Satu kader hanya di satu kelompok aktif** (unique partial index).
3. **Admin** membuat kelompok, mengatur anggota, mengganti Pemandu, dan menyelesaikan kelompok. **Member** mencatat pertemuan, absensi, dan perkembangan untuk kelompok **komisariatnya**.
4. MK Klasikal cukup dari Tahap 2E.
5. Perubahan Pemandu kader yang masih anggota kelompok aktif **wajib lewat menu MK Khos**. PATCH lewat Database Kader ditolak dengan 409.
6. Status kelompok **Aktif → Selesai** (alasan wajib). Saat Selesai, keanggotaan berakhir dan anggota dilepas dari Pemandu. Kelompok Selesai menjadi riwayat yang terkunci.
7. Materi diambil dari **daftar baku** (dikelola Admin; 6 materi awal di-seed) **atau teks "Lainnya"**.
8. Evaluasi berupa **catatan perkembangan per anggota**.
9. **Member boleh membaca semua kelompok.** Mencatat tetap hanya untuk komisariatnya.
10. **Riwayat MK per kader**: Admin melihat semua; Member hanya kader dengan komisariat yang sama dengan akunnya.

### Keputusan turunan (ditetapkan Claude, dapat diubah)

- Catatan perkembangan di detail kelompok hanya terlihat oleh Admin dan Member komisariat kelompok (`perkembangan: null` untuk Member lain), agar konsisten dengan keputusan no. 10.
- Kader Mutasi yang masih anggota kelompok: tidak wajib diabsen. Saat Pemandu kelompok diganti, `pemandu_id`-nya ikut dipindahkan (menjaga invariant). Saat kelompok Selesai atau kader dikeluarkan, relasi historisnya **dipertahankan** (mengikuti prinsip 2C).
- Pemandu kelompok yang di-Mutasi: kelompok tetap Aktif dan ditandai `pemandu.operasional = false`. Admin mengganti Pemandu lewat PATCH kelompok, dan seluruh anggota ikut pindah.
- Tanggal pertemuan: tidak boleh di masa depan (WIB) dan tidak boleh sebelum tanggal mulai kelompok. Absensi wajib mencakup tepat semua anggota aktif non-Mutasi.
- Kelompok, anggota, pertemuan, absensi, dan perkembangan tidak dapat dihapus. Koreksi dilakukan lewat edit selama kelompok Aktif.
- `jenjang` kelompok hanya label sasaran dan tidak membatasi anggota.

### File

| File | Perubahan |
|---|---|
| `sipeka-backend/migrations/0006_mk_khos.sql` | Baru. `materi_mk` (+ seed), `khos_kelompok`, `khos_anggota`, `khos_pertemuan`, `khos_absensi`, `khos_perkembangan`, index, 16 trigger (termasuk `trg_kader_pemandu_khos` pada tabel `kader`) |
| `sipeka-backend/src/routes/khos.js` | Baru |
| `sipeka-backend/src/index.js` | Registrasi `handleKhosRoutes` |

### Endpoint

| Method | Path | Akses |
|---|---|---|
| GET | `/api/materi-mk` (`aktif=true\|false`) | Semua |
| POST / PATCH | `/api/materi-mk`, `/api/materi-mk/:id` | Admin |
| GET | `/api/khos` (`search`, `status`, `komisariat`, `pemanduId`, `page`, `limit`) | Semua |
| GET | `/api/khos/:id` (anggota + riwayat, pertemuan + absensi + rekap, perkembangan*) | Semua |
| POST | `/api/khos`: `{ nama, komisariat, jenjang?, pemanduId, tanggalMulai, catatan?, anggotaIds? }` | Admin |
| PATCH | `/api/khos/:id`: `{ version, nama?, komisariat?, jenjang?, pemanduId?, tanggalMulai?, catatan? }` | Admin |
| POST | `/api/khos/:id/anggota`: `{ version, tambah?, keluar?, alasanKeluar? }` | Admin |
| POST | `/api/khos/:id/selesai`: `{ version, alasan, tanggalSelesai? }` | Admin |
| POST | `/api/khos/:id/pertemuan`: `{ tanggal, materiId \| materiLainnya, metode, catatan?, absensi: {kaderId: status} }` | Admin / Member komisariat |
| PATCH | `/api/khos-pertemuan/:id`: `{ version, ...field, absensi? }` | Admin / Member komisariat |
| POST | `/api/khos/:id/perkembangan`: `{ kaderId, tanggal, catatan }` | Admin / Member komisariat |
| PATCH | `/api/khos-perkembangan/:id`: `{ version, tanggal?, catatan? }` | Admin / Member komisariat |
| GET | `/api/kader/:id/riwayat-mk` | Admin; Member komisariat kader |

### Dampak ke modul lain

- `PATCH /api/kader/:id` mengembalikan 409 kalau mengubah Pemandu kader yang masih anggota kelompok aktif (via trigger; `kader.js` sudah memetakannya sejak 2D).
- Operasi kelompok menaikkan `version` kader yang `pemandu_id`-nya berubah, sehingga editor kader yang sedang terbuka mendapat 409 dan harus memuat ulang.

## Tahap 2E — API Pengajuan MK Klasikal (2026-11-28)

Status: implementasi selesai, uji lokal lulus. Menunggu migration 0004 + 0005 di remote, deploy, dan uji remote.

### Keputusan Product Owner

1. Pengajuan hanya untuk **MK Klasikal**. Kelompok MK Khos dikelola langsung di Tahap 2F.
2. **Komisariat melekat pada akun Member** (kolom `users.komisariat`, wajib untuk role Member). Pengajuan Member otomatis memakai komisariat akun. Member hanya melihat dan mengelola pengajuan komisariatnya sendiri. Admin dan Super Admin melihat semua (dan wajib mengisi komisariat saat membuat pengajuan).
3. **Pemateri**: kader yang berstatus Pemandu operasional (`pemandu_aktif`), **atau** usulan pembicara bebas (teks) yang dinilai Admin saat memproses. Maksimal salah satu.
4. Alur status:
   - `Diajukan` → `Disetujui` / `Perlu Revisi` / `Ditolak` (Admin; catatan wajib untuk Perlu Revisi dan Ditolak).
   - `Perlu Revisi` → diedit pengaju → otomatis kembali `Diajukan`.
   - `Disetujui` → `Selesai`, dengan pencatatan kehadiran peserta (pengaju atau Admin; hanya pada/setelah tanggal kegiatan, WIB).
   - `Diajukan` / `Perlu Revisi` / `Disetujui` → `Dibatalkan` (pengaju atau Admin; alasan wajib).
   - `Ditolak`, `Dibatalkan`, `Selesai` adalah status akhir.

### Aturan teknis tambahan

| Aturan | Penerapan |
|---|---|
| Persetujuan mensyaratkan pemateri; pemateri Pemandu harus masih operasional saat disetujui | API + CHECK + kondisi SQL |
| Setelah Disetujui, Member hanya dapat mengubah peserta. Perubahan lain lewat Admin atau batal | API (409) |
| Peserta: kader non-Mutasi, maksimal 300, boleh lintas komisariat | API + kondisi SQL |
| Pemandu pemateri yang kemudian Mutasi: relasi dipertahankan, ditandai `pemateri.operasional = false` | Response |
| Transisi status sah, status akhir terkunci, peserta/kehadiran terkunci setelah status akhir, pengajuan tidak dapat dihapus | Trigger 0005 |
| Atomicity peserta: terikat `op_id`, ditambah assertion `_sipeka_assert` | Pola 2C |

### File

| File | Perubahan |
|---|---|
| `sipeka-backend/migrations/0004_users_management.sql` | Tambah kolom `users.komisariat` (0004 belum diterapkan di remote, jadi disatukan) |
| `sipeka-backend/migrations/0005_pengajuan_mk.sql` | Baru. Tabel `pengajuan_mk` dan `pengajuan_mk_peserta`, index, 7 trigger |
| `sipeka-backend/src/routes/pengajuan.js` | Baru |
| `sipeka-backend/src/routes/users.js` | Field `komisariat`; Member wajib komisariat |
| `sipeka-backend/src/index.js` | `komisariat` di `authenticate()` dan `/api/me`; registrasi `/api/pengajuan-mk` |
| `sipeka-backend/tests/pengajuan-remote-tests.js` | Baru |

### Endpoint

| Method | Path | Akses |
|---|---|---|
| GET | `/api/pengajuan-mk` (`search`, `status`, `komisariat`, `dari`, `sampai`, `page`, `limit`) | Semua role (Member: komisariatnya) |
| GET | `/api/pengajuan-mk/:id` (+ daftar peserta & kehadiran) | Semua role (Member: komisariatnya) |
| POST | `/api/pengajuan-mk`: `{ namaKegiatan, materi, tanggal, waktu?, tempat?, pemateriKaderId? \| pemateriUsulan?, catatanPengaju?, pesertaIds?, komisariat (Admin) }` | Semua role |
| PATCH | `/api/pengajuan-mk/:id`: `{ version, ...field di atas }` | Pengaju / Admin |
| POST | `/api/pengajuan-mk/:id/proses`: `{ version, keputusan, catatan? }` | Admin, Super Admin |
| POST | `/api/pengajuan-mk/:id/batal`: `{ version, alasan }` | Pengaju / Admin |
| POST | `/api/pengajuan-mk/:id/selesai`: `{ version, hadirIds: [] }` | Pengaju / Admin |

### Catatan untuk Tahap 3 (frontend)

- Frontend lama memakai status `Terjadwal` dan menyimpan pengajuan di `klasikalStore`. Pada API, kegiatan yang disetujui langsung berstatus `Disetujui` (tidak ada `Terjadwal`).

## Tahap 2D — API Manajemen Pengguna (2026-11-28)

Status: implementasi selesai, uji lokal lulus. Menunggu migration 0004 di remote, deploy, dan uji remote.

### Keputusan Product Owner

- Akun SIPEKA = **email kelembagaan + role**, dengan `namaAkun` yang mudah dibaca (contoh: `ketumda`, `kaderisasi-fatahillah`). `namaAkun` tidak dapat diubah.
- Akun **tidak terhubung ke data kader**. Email ini hanya "penggerak aplikasi", tidak berganti, dan tidak di-Mutasi. `users.kader_id` tidak dipakai dan tidak diekspos API.
- Serah terima jabatan diurus Product Owner di luar aplikasi.
- Akibatnya, aturan "Member minimal AB2" dari dokumen handover tidak lagi berlaku untuk akun. Guard pemegang akun di `mutasi.js` (2C) tetap ada tetapi tidak pernah aktif, karena tidak ada akun yang memakai `kader_id`.

### Aturan

| Aturan | Penerapan |
|---|---|
| Hanya Super Admin yang mengelola akun | API (403 untuk role lain) |
| Akun tidak pernah dihapus, hanya dinonaktifkan | API 405 + trigger `trg_users_no_delete` |
| Super Admin aktif terakhir tidak boleh diturunkan atau dinonaktifkan | API + trigger `trg_users_protect_last_super_admin` |
| Tidak boleh mengubah role, menonaktifkan, atau mengganti email akun sendiri | API (403) |
| Email unik tanpa memandang huruf besar/kecil, disimpan lowercase | Unique index `lower(email)` |
| `namaAkun` unik, format `a-z0-9-`, 3–50 karakter | API + unique index |

### File

| File | Perubahan |
|---|---|
| `sipeka-backend/migrations/0004_users_management.sql` | Baru. ADD COLUMN `nama_akun`, `jabatan`, `version`, `updated_at`; bootstrap diberi `nama_akun = 'super-admin'`; 2 unique index; 2 trigger. Guard: minimal 1 Super Admin aktif dan tidak ada email ganda |
| `sipeka-backend/src/routes/users.js` | Baru (field `komisariat` ditambahkan di 2E) |
| `sipeka-backend/src/index.js` | `authenticate()` membaca `nama_akun` dan `jabatan`; `/api/me` + `namaAkun` & `jabatan` (tanpa `kaderId`); registrasi `/api/users` |
| `sipeka-backend/src/routes/kader.js` | Blok `catch`: error `SIPEKA_INVARIANT` dipetakan ke 409 (sebelumnya 500) |
| `sipeka-backend/tests/users-remote-tests.js` | Baru. Skrip uji di browser |

### Endpoint (Super Admin)

| Method | Path |
|---|---|
| GET | `/api/users` (`search`, `role`, `active=true\|false`, `page`, `limit`) |
| GET | `/api/users/:id` |
| POST | `/api/users`: `{ namaAkun, email, role, jabatan?, isActive? }` |
| PATCH | `/api/users/:id`: `{ version, jabatan?, email?, role?, isActive? }` |

### Catatan operasional

- Membuat akun di SIPEKA **tidak** otomatis mengizinkan login. Kalau kebijakan Cloudflare Access memakai daftar email, email baru juga harus ditambahkan di Zero Trust dashboard.

## Tahap 2C — API Arsip dan Pemulihan Mutasi (2026-11-28)

Status: implementasi, deployment, dan pengujian remote berhasil. Menunggu konfirmasi penutupan dari Product Owner.

### Keputusan Product Owner

1. Integritas Mutasi ditegakkan di tingkat database lewat migration `0003` (Opsi B).
2. Akun SIPEKA bersifat **kelembagaan** (contoh: `ketumda`, `kaderisasi-fatahillah`), bukan milik perorangan. Saat pemegang jabatan berganti, akun tetap sama dan aksesnya diteruskan. Selama 2C: kader yang tercatat sebagai pemegang akun aktif (`users.kader_id`, `is_active = 1`) tidak boleh di-Mutasi sampai pemegangnya dialihkan atau dilepas (HTTP 409). Model serah terima login dibahas di Tahap 2D. **Diperbarui di 2D:** akun tidak terhubung ke kader, sehingga guard ini tidak pernah aktif.
3. Snapshot menyimpan mentee hanya sebagai `id`, `statusKader`, dan `version`, tanpa nama. `noHp` tetap disimpan di snapshot.
4. Member tidak boleh membaca Arsip Mutasi (sementara).

### File

| File | Perubahan |
|---|---|
| `sipeka-backend/migrations/0003_arsip_mutasi_integrity.sql` | Baru |
| `sipeka-backend/src/routes/mutasi.js` | Baru |
| `sipeka-backend/src/index.js` | Import dan registrasi `handleMutasiRoutes` |
| `sipeka-backend/tests/mutasi-remote-tests.js` | Baru. Skrip uji di browser, diadaptasi dari draft ChatGPT, ditambah `stress()` |
| `sipeka-backend/drafts/mutasi-review-claude.md` | Code review draft ChatGPT |

### Migration 0003

- Guard: migration dibatalkan kalau `arsip_mutasi` tidak kosong atau sudah ada kader berstatus Mutasi.
- `arsip_mutasi` dibangun ulang dengan:
  - FK `kader_id → kader(id)` dan `diarsipkan_oleh → users(id)`;
  - kolom `operation_id` (UNIQUE);
  - `CHECK (json_valid(snapshot_json))`.
- Trigger:
  - `trg_kader_mutasi_requires_arsip`: status menjadi Mutasi hanya kalau arsip aktif ada.
  - `trg_kader_restore_requires_arsip`: keluar dari Mutasi hanya selama arsip aktif masih ada.
  - `trg_arsip_delete_requires_restored`: arsip tidak boleh dihapus selama kader masih Mutasi.
  - `trg_arsip_insert_requires_operational`: arsip tidak boleh dibuat untuk kader yang sudah Mutasi.
- Tabel `_sipeka_assert (ok CHECK (ok = 1))` untuk memaksa rollback batch.
- Index `idx_audit_entity (audit_log.entity_type, entity_id)` dan `idx_kader_pemandu_id`.

### Endpoint

| Method | Path | Akses |
|---|---|---|
| GET | `/api/arsip-mutasi` (`search`, `komisariat`, `jenjang`, `pemandu=true\|false`, `page`, `limit`) | super_admin, admin |
| GET | `/api/arsip-mutasi/:id` | super_admin, admin |
| POST | `/api/kader/:id/mutasi`, body `{ "version": n }` | super_admin, admin |
| POST | `/api/arsip-mutasi/:id/restore`, body `{ "version": n }` | super_admin, admin |

### Desain atomicity

- D1 `batch()` hanya di-rollback kalau ada statement yang **error**. Statement yang mengenai 0 baris tetap commit. Perilaku ini terbukti di test lokal 7.09–7.10.
- Tidak memakai `changes()`.
- Setiap operasi membuat `operationId`. Semua statement di dalam batch terikat pada baris dengan token tersebut, sehingga hasilnya selalu "semua 1 baris" atau "semua 0 baris".
- Audit ditulis sebelum update status, mengikuti pola Tahap 2A, sehingga tidak ada audit ganda.
- Statement assertion melempar error kalau terjadi kondisi sebagian, sehingga batch di-rollback. Trigger menjadi lapisan pertahanan terakhir.
- Error konflik dari D1 (`SIPEKA_INVARIANT`, UNIQUE pada arsip, assertion) dipetakan ke 409 atau 404, bukan 500.
- Pemulihan hanya mengembalikan `status_kader` dari snapshot, lalu `version + 1`. Master data lain tidak ditimpa. Snapshot lengkap tetap tersimpan di `audit_log.before_json` (`RESTORE_MUTASI`).

### Masalah yang ditemukan saat uji remote dan sudah diperbaiki

- Dua pemulihan bersamaan menghasilkan HTTP 500. Penyebabnya, `restoreKader` membaca arsip dua kali, dan di antara kedua pembacaan itu arsip sudah dihapus oleh request lain. Perbaikan: arsip dibaca satu kali. Data tidak rusak (terverifikasi lewat query integritas).

### Masalah terbuka

- Kader berstatus Mutasi yang masih punya akun aktif belum diblokir oleh `authenticate()`. Saat ini dicegah oleh guard Mutasi, tetapi harus ditangani di 2D.
- 2D: aktivasi akun atau penetapan pemegang akun harus menolak kader berstatus Mutasi.
- Frontend tidak bisa menampilkan nama Pemandu yang sudah Mutasi pada detail mentee, karena `GET /api/kader/:id` mengembalikan 404 untuk kader Mutasi. Ditangani di Tahap 3 atau 2G.
- Format waktu masih campuran: ISO di `kader` dan `arsip_mutasi`, `CURRENT_TIMESTAMP` di `audit_log`.
- Helper (`json`, `ApiError`, `readBody`) diduplikasi di tiga file route. Direfactor setelah 2D.
- Test akses Member di remote belum dijalankan karena hanya ada satu akun. Di lokal sudah lulus.
- Database hanya berisi data dummy (27 kader `TEST-…`). Perlu pembersihan terkontrol sebelum Tahap 4.
