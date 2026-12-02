-- ==========================================
-- SIPEKA DATABASE MIGRATION 0005
-- Tahap 2E - Pengajuan MK Klasikal
-- ==========================================
--
-- Keputusan Product Owner:
-- - Pengajuan hanya untuk MK Klasikal.
-- - Komisariat pengajuan melekat pada akun Member.
-- - Pemateri: kader Pemandu operasional, ATAU usulan
--   pembicara bebas (teks) yang dinilai Admin.
-- - Alur: Diajukan -> (Perlu Revisi -> Diajukan)*
--         -> Disetujui -> Selesai (dengan kehadiran)
--         Ditolak / Dibatalkan sebagai status akhir.
--
-- Non-destruktif: hanya membuat tabel, index, trigger baru.

-- ------------------------------------------
-- 1. PENGAJUAN
-- ------------------------------------------

CREATE TABLE pengajuan_mk (
    id TEXT PRIMARY KEY,

    kode TEXT NOT NULL UNIQUE,

    jenis TEXT NOT NULL DEFAULT 'MK Klasikal'
        CHECK (jenis IN ('MK Klasikal')),

    komisariat TEXT NOT NULL,

    nama_kegiatan TEXT NOT NULL,

    materi TEXT NOT NULL,

    tanggal TEXT NOT NULL
        CHECK (tanggal GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),

    waktu TEXT
        CHECK (waktu IS NULL OR waktu GLOB '[0-2][0-9]:[0-5][0-9]'),

    tempat TEXT,

    -- Pemateri: kader Pemandu ATAU usulan bebas (maks. salah satu).
    pemateri_kader_id TEXT REFERENCES kader(id),

    pemateri_usulan TEXT,

    catatan_pengaju TEXT,

    status TEXT NOT NULL DEFAULT 'Diajukan'
        CHECK (status IN (
            'Diajukan',
            'Perlu Revisi',
            'Disetujui',
            'Ditolak',
            'Dibatalkan',
            'Selesai'
        )),

    catatan_verifikator TEXT,

    alasan_batal TEXT,

    diajukan_oleh TEXT NOT NULL REFERENCES users(id),

    diproses_oleh TEXT REFERENCES users(id),

    diproses_pada TEXT,

    diselesaikan_oleh TEXT REFERENCES users(id),

    diselesaikan_pada TEXT,

    -- Token operasi terakhir (atomicity batch, lihat 2C).
    op_id TEXT NOT NULL,

    version INTEGER NOT NULL DEFAULT 1,

    created_at TEXT NOT NULL,

    updated_at TEXT NOT NULL,

    CHECK (NOT (pemateri_kader_id IS NOT NULL AND pemateri_usulan IS NOT NULL)),

    -- Pengajuan yang disetujui/selesai wajib punya pemateri.
    CHECK (
        status NOT IN ('Disetujui', 'Selesai')
        OR pemateri_kader_id IS NOT NULL
        OR pemateri_usulan IS NOT NULL
    )
);

CREATE INDEX idx_pengajuan_mk_status ON pengajuan_mk(status);

CREATE INDEX idx_pengajuan_mk_komisariat ON pengajuan_mk(komisariat);

CREATE INDEX idx_pengajuan_mk_tanggal ON pengajuan_mk(tanggal);

CREATE INDEX idx_pengajuan_mk_op ON pengajuan_mk(op_id);

-- ------------------------------------------
-- 2. PESERTA
-- ------------------------------------------
-- hadir: NULL = belum dicatat, 1 = hadir, 0 = tidak hadir.

CREATE TABLE pengajuan_mk_peserta (
    pengajuan_id TEXT NOT NULL REFERENCES pengajuan_mk(id),

    kader_id TEXT NOT NULL REFERENCES kader(id),

    hadir INTEGER CHECK (hadir IS NULL OR hadir IN (0, 1)),

    PRIMARY KEY (pengajuan_id, kader_id)
);

CREATE INDEX idx_pengajuan_mk_peserta_kader ON pengajuan_mk_peserta(kader_id);

-- ------------------------------------------
-- 3. TRIGGER
-- ------------------------------------------

-- Status akhir tidak dapat diubah lagi.
CREATE TRIGGER trg_pengajuan_mk_final_status
BEFORE UPDATE ON pengajuan_mk
FOR EACH ROW
WHEN OLD.status IN ('Ditolak', 'Dibatalkan', 'Selesai')
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Pengajuan sudah berstatus akhir dan tidak dapat diubah.');
END;

-- Transisi status yang sah.
CREATE TRIGGER trg_pengajuan_mk_transition
BEFORE UPDATE OF status ON pengajuan_mk
FOR EACH ROW
WHEN NEW.status <> OLD.status
 AND NOT (
     (OLD.status = 'Diajukan' AND NEW.status IN ('Disetujui', 'Perlu Revisi', 'Ditolak', 'Dibatalkan'))
  OR (OLD.status = 'Perlu Revisi' AND NEW.status IN ('Diajukan', 'Dibatalkan'))
  OR (OLD.status = 'Disetujui' AND NEW.status IN ('Selesai', 'Dibatalkan'))
 )
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Perubahan status pengajuan tidak sah.');
END;

-- Pengajuan tidak pernah dihapus permanen.
CREATE TRIGGER trg_pengajuan_mk_no_delete
BEFORE DELETE ON pengajuan_mk
FOR EACH ROW
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Pengajuan tidak dapat dihapus. Gunakan pembatalan.');
END;

-- Peserta pengajuan berstatus akhir tidak dapat diubah.
CREATE TRIGGER trg_pengajuan_mk_peserta_locked_insert
BEFORE INSERT ON pengajuan_mk_peserta
FOR EACH ROW
WHEN (SELECT status FROM pengajuan_mk WHERE id = NEW.pengajuan_id)
     IN ('Ditolak', 'Dibatalkan', 'Selesai')
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Peserta pengajuan berstatus akhir tidak dapat diubah.');
END;

CREATE TRIGGER trg_pengajuan_mk_peserta_locked_delete
BEFORE DELETE ON pengajuan_mk_peserta
FOR EACH ROW
WHEN (SELECT status FROM pengajuan_mk WHERE id = OLD.pengajuan_id)
     IN ('Ditolak', 'Dibatalkan', 'Selesai')
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Peserta pengajuan berstatus akhir tidak dapat diubah.');
END;

CREATE TRIGGER trg_pengajuan_mk_peserta_locked_update
BEFORE UPDATE ON pengajuan_mk_peserta
FOR EACH ROW
WHEN (SELECT status FROM pengajuan_mk WHERE id = OLD.pengajuan_id)
     IN ('Ditolak', 'Dibatalkan', 'Selesai')
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Peserta pengajuan berstatus akhir tidak dapat diubah.');
END;
