-- ==========================================
-- SIPEKA DATABASE MIGRATION 0006
-- Tahap 2F - MK Khos
-- ==========================================
--
-- Keputusan Product Owner:
-- - Kelompok MK Khos = mentee Pemandu. Anggota aktif sebuah
--   kelompok selalu memiliki kader.pemandu_id = Pemandu
--   kelompok (dijaga trigger).
-- - Satu kader hanya di satu kelompok aktif.
-- - Perubahan Pemandu kader yang masih anggota kelompok
--   aktif wajib melalui menu MK Khos.
-- - Status kelompok: Aktif -> Selesai (alasan wajib).
--   Saat Selesai, keanggotaan berakhir dan anggota
--   dilepas dari Pemandu.
-- - Materi: daftar baku (dikelola Admin) + teks "Lainnya".
-- - Evaluasi: catatan perkembangan per anggota.
--
-- Non-destruktif: hanya tabel, index, trigger baru
-- dan seed daftar materi.

-- ------------------------------------------
-- 1. DAFTAR MATERI
-- ------------------------------------------

CREATE TABLE materi_mk (
    id TEXT PRIMARY KEY,

    nama TEXT NOT NULL COLLATE NOCASE UNIQUE,

    urutan INTEGER NOT NULL DEFAULT 0,

    is_active INTEGER NOT NULL DEFAULT 1
        CHECK (is_active IN (0, 1)),

    version INTEGER NOT NULL DEFAULT 1,

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    updated_at TEXT
);

INSERT INTO materi_mk (id, nama, urutan) VALUES
    ('materi-syahadatain', 'Syahadatain', 1),
    ('materi-problematika-umat', 'Problematika Umat', 2),
    ('materi-islam-minhajul-hayah', 'Islam sebagai Minhajul Hayah', 3),
    ('materi-marifatullah', 'Ma''rifatullah', 4),
    ('materi-marifaturrasul', 'Ma''rifaturrasul', 5),
    ('materi-marifatul-islam', 'Ma''rifatul Islam', 6);

-- ------------------------------------------
-- 2. KELOMPOK
-- ------------------------------------------

CREATE TABLE khos_kelompok (
    id TEXT PRIMARY KEY,

    nama TEXT NOT NULL,

    komisariat TEXT NOT NULL,

    -- Jenjang sasaran (label, tidak membatasi anggota).
    jenjang TEXT CHECK (jenjang IS NULL OR jenjang IN ('AB1', 'AB2', 'AB3')),

    pemandu_id TEXT NOT NULL REFERENCES kader(id),

    tanggal_mulai TEXT NOT NULL
        CHECK (tanggal_mulai GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),

    status TEXT NOT NULL DEFAULT 'Aktif'
        CHECK (status IN ('Aktif', 'Selesai')),

    tanggal_selesai TEXT,

    alasan_selesai TEXT,

    catatan TEXT,

    dibuat_oleh TEXT REFERENCES users(id),

    op_id TEXT NOT NULL,

    version INTEGER NOT NULL DEFAULT 1,

    created_at TEXT NOT NULL,

    updated_at TEXT NOT NULL,

    CHECK (
        (status = 'Selesai') = (tanggal_selesai IS NOT NULL AND alasan_selesai IS NOT NULL)
    )
);

CREATE INDEX idx_khos_kelompok_pemandu ON khos_kelompok(pemandu_id);

CREATE INDEX idx_khos_kelompok_komisariat ON khos_kelompok(komisariat);

CREATE INDEX idx_khos_kelompok_status ON khos_kelompok(status);

CREATE INDEX idx_khos_kelompok_op ON khos_kelompok(op_id);

-- ------------------------------------------
-- 3. ANGGOTA
-- ------------------------------------------
-- tanggal_keluar NULL = anggota aktif.

CREATE TABLE khos_anggota (
    kelompok_id TEXT NOT NULL REFERENCES khos_kelompok(id),

    kader_id TEXT NOT NULL REFERENCES kader(id),

    tanggal_masuk TEXT NOT NULL,

    tanggal_keluar TEXT,

    alasan_keluar TEXT,

    PRIMARY KEY (kelompok_id, kader_id)
);

-- Satu kader hanya di satu kelompok aktif.
CREATE UNIQUE INDEX idx_khos_anggota_satu_aktif
ON khos_anggota(kader_id)
WHERE tanggal_keluar IS NULL;

-- ------------------------------------------
-- 4. PERTEMUAN & ABSENSI
-- ------------------------------------------

CREATE TABLE khos_pertemuan (
    id TEXT PRIMARY KEY,

    kelompok_id TEXT NOT NULL REFERENCES khos_kelompok(id),

    tanggal TEXT NOT NULL
        CHECK (tanggal GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),

    materi_id TEXT REFERENCES materi_mk(id),

    materi_lainnya TEXT,

    metode TEXT NOT NULL CHECK (metode IN ('Offline', 'Online')),

    catatan TEXT,

    dicatat_oleh TEXT REFERENCES users(id),

    op_id TEXT NOT NULL,

    version INTEGER NOT NULL DEFAULT 1,

    created_at TEXT NOT NULL,

    updated_at TEXT NOT NULL,

    CHECK ((materi_id IS NULL) <> (materi_lainnya IS NULL))
);

CREATE INDEX idx_khos_pertemuan_kelompok ON khos_pertemuan(kelompok_id, tanggal);

CREATE TABLE khos_absensi (
    pertemuan_id TEXT NOT NULL REFERENCES khos_pertemuan(id),

    kader_id TEXT NOT NULL REFERENCES kader(id),

    status TEXT NOT NULL CHECK (status IN ('Hadir', 'Izin', 'Sakit', 'Alpa')),

    PRIMARY KEY (pertemuan_id, kader_id)
);

CREATE INDEX idx_khos_absensi_kader ON khos_absensi(kader_id);

-- ------------------------------------------
-- 5. CATATAN PERKEMBANGAN ANGGOTA
-- ------------------------------------------

CREATE TABLE khos_perkembangan (
    id TEXT PRIMARY KEY,

    kelompok_id TEXT NOT NULL REFERENCES khos_kelompok(id),

    kader_id TEXT NOT NULL REFERENCES kader(id),

    tanggal TEXT NOT NULL
        CHECK (tanggal GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),

    catatan TEXT NOT NULL,

    dicatat_oleh TEXT REFERENCES users(id),

    version INTEGER NOT NULL DEFAULT 1,

    created_at TEXT NOT NULL,

    updated_at TEXT NOT NULL
);

CREATE INDEX idx_khos_perkembangan_kader ON khos_perkembangan(kader_id, tanggal);

CREATE INDEX idx_khos_perkembangan_kelompok ON khos_perkembangan(kelompok_id);

-- ------------------------------------------
-- 6. TRIGGER
-- ------------------------------------------

-- Anggota aktif kelompok wajib ber-Pemandu = Pemandu kelompok.
-- Perubahan Pemandu kader harus melalui menu MK Khos.
CREATE TRIGGER trg_kader_pemandu_khos
BEFORE UPDATE OF pemandu_id ON kader
FOR EACH ROW
WHEN EXISTS (
    SELECT 1
    FROM khos_anggota AS a
    JOIN khos_kelompok AS g ON g.id = a.kelompok_id
    WHERE a.kader_id = NEW.id
      AND a.tanggal_keluar IS NULL
      AND (NEW.pemandu_id IS NULL OR NEW.pemandu_id <> g.pemandu_id)
)
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Kader masih anggota kelompok MK Khos aktif. Ubah Pemandu melalui menu MK Khos.');
END;

-- Kelompok Selesai bersifat final.
CREATE TRIGGER trg_khos_kelompok_final
BEFORE UPDATE ON khos_kelompok
FOR EACH ROW
WHEN OLD.status = 'Selesai'
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Kelompok sudah Selesai dan tidak dapat diubah.');
END;

CREATE TRIGGER trg_khos_kelompok_no_delete
BEFORE DELETE ON khos_kelompok
FOR EACH ROW
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Kelompok tidak dapat dihapus. Gunakan status Selesai.');
END;

-- Data kelompok Selesai terkunci.
CREATE TRIGGER trg_khos_anggota_locked_insert
BEFORE INSERT ON khos_anggota
FOR EACH ROW
WHEN (SELECT status FROM khos_kelompok WHERE id = NEW.kelompok_id) = 'Selesai'
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Kelompok sudah Selesai dan tidak dapat diubah.');
END;

CREATE TRIGGER trg_khos_anggota_locked_update
BEFORE UPDATE ON khos_anggota
FOR EACH ROW
WHEN (SELECT status FROM khos_kelompok WHERE id = OLD.kelompok_id) = 'Selesai'
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Kelompok sudah Selesai dan tidak dapat diubah.');
END;

CREATE TRIGGER trg_khos_anggota_no_delete
BEFORE DELETE ON khos_anggota
FOR EACH ROW
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Riwayat keanggotaan tidak dapat dihapus.');
END;

CREATE TRIGGER trg_khos_pertemuan_locked_insert
BEFORE INSERT ON khos_pertemuan
FOR EACH ROW
WHEN (SELECT status FROM khos_kelompok WHERE id = NEW.kelompok_id) = 'Selesai'
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Kelompok sudah Selesai dan tidak dapat diubah.');
END;

CREATE TRIGGER trg_khos_pertemuan_locked_update
BEFORE UPDATE ON khos_pertemuan
FOR EACH ROW
WHEN (SELECT status FROM khos_kelompok WHERE id = OLD.kelompok_id) = 'Selesai'
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Kelompok sudah Selesai dan tidak dapat diubah.');
END;

CREATE TRIGGER trg_khos_pertemuan_no_delete
BEFORE DELETE ON khos_pertemuan
FOR EACH ROW
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Pertemuan tidak dapat dihapus. Perbaiki datanya melalui edit.');
END;

CREATE TRIGGER trg_khos_absensi_locked_insert
BEFORE INSERT ON khos_absensi
FOR EACH ROW
WHEN (
    SELECT g.status FROM khos_pertemuan p JOIN khos_kelompok g ON g.id = p.kelompok_id
    WHERE p.id = NEW.pertemuan_id
) = 'Selesai'
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Kelompok sudah Selesai dan tidak dapat diubah.');
END;

CREATE TRIGGER trg_khos_absensi_locked_update
BEFORE UPDATE ON khos_absensi
FOR EACH ROW
WHEN (
    SELECT g.status FROM khos_pertemuan p JOIN khos_kelompok g ON g.id = p.kelompok_id
    WHERE p.id = OLD.pertemuan_id
) = 'Selesai'
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Kelompok sudah Selesai dan tidak dapat diubah.');
END;

CREATE TRIGGER trg_khos_absensi_no_delete
BEFORE DELETE ON khos_absensi
FOR EACH ROW
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Absensi tidak dapat dihapus.');
END;

CREATE TRIGGER trg_khos_perkembangan_locked_insert
BEFORE INSERT ON khos_perkembangan
FOR EACH ROW
WHEN (SELECT status FROM khos_kelompok WHERE id = NEW.kelompok_id) = 'Selesai'
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Kelompok sudah Selesai dan tidak dapat diubah.');
END;

CREATE TRIGGER trg_khos_perkembangan_locked_update
BEFORE UPDATE ON khos_perkembangan
FOR EACH ROW
WHEN (SELECT status FROM khos_kelompok WHERE id = OLD.kelompok_id) = 'Selesai'
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Kelompok sudah Selesai dan tidak dapat diubah.');
END;

CREATE TRIGGER trg_khos_perkembangan_no_delete
BEFORE DELETE ON khos_perkembangan
FOR EACH ROW
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Catatan perkembangan tidak dapat dihapus.');
END;
