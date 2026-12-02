-- ==========================================
-- SIPEKA DATABASE MIGRATION 0003
-- Tahap 2C - Integritas Arsip Mutasi
-- ==========================================
--
-- Isi:
-- 1. Guard: migrasi dibatalkan jika arsip_mutasi tidak kosong
--    atau sudah ada kader berstatus Mutasi.
-- 2. Membangun ulang arsip_mutasi (kosong) dengan:
--    - foreign key kader_id -> kader(id)
--    - foreign key diarsipkan_oleh -> users(id)
--    - operation_id unik per operasi Mutasi
--    - snapshot_json wajib JSON valid
-- 3. Trigger invariant status Mutasi <-> arsip aktif.
-- 4. Tabel assertion untuk memaksa rollback batch.
-- 5. Index pendukung.
--
-- Tidak mengubah tabel kader, profil_pemandu, users,
-- audit_log, sync_state, maupun data di dalamnya.

-- ------------------------------------------
-- 1. GUARD
-- ------------------------------------------

CREATE TABLE _migration_0003_guard (
    total_arsip INTEGER CHECK (total_arsip = 0),
    total_kader_mutasi INTEGER CHECK (total_kader_mutasi = 0)
);

INSERT INTO _migration_0003_guard (total_arsip, total_kader_mutasi)
SELECT
    (SELECT COUNT(*) FROM arsip_mutasi),
    (SELECT COUNT(*) FROM kader WHERE status_kader = 'Mutasi');

DROP TABLE _migration_0003_guard;

-- ------------------------------------------
-- 2. REBUILD arsip_mutasi
-- ------------------------------------------

DROP TABLE arsip_mutasi;

CREATE TABLE arsip_mutasi (
    kader_id TEXT PRIMARY KEY
        REFERENCES kader(id),

    operation_id TEXT NOT NULL UNIQUE,

    snapshot_json TEXT NOT NULL
        CHECK (json_valid(snapshot_json)),

    diarsipkan_pada TEXT NOT NULL
        DEFAULT CURRENT_TIMESTAMP,

    diarsipkan_oleh TEXT
        REFERENCES users(id)
);

-- ------------------------------------------
-- 3. INVARIANT TRIGGERS
-- ------------------------------------------

-- Status hanya boleh menjadi Mutasi jika arsip aktif tersedia.
CREATE TRIGGER trg_kader_mutasi_requires_arsip
BEFORE UPDATE OF status_kader ON kader
FOR EACH ROW
WHEN NEW.status_kader = 'Mutasi'
 AND OLD.status_kader <> 'Mutasi'
 AND NOT EXISTS (
     SELECT 1 FROM arsip_mutasi WHERE kader_id = NEW.id
 )
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Mutasi membutuhkan arsip aktif.');
END;

-- Keluar dari Mutasi hanya selama arsip aktif masih ada.
CREATE TRIGGER trg_kader_restore_requires_arsip
BEFORE UPDATE OF status_kader ON kader
FOR EACH ROW
WHEN OLD.status_kader = 'Mutasi'
 AND NEW.status_kader <> 'Mutasi'
 AND NOT EXISTS (
     SELECT 1 FROM arsip_mutasi WHERE kader_id = NEW.id
 )
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Pemulihan membutuhkan arsip aktif.');
END;

-- Arsip aktif tidak boleh dihapus selama kader masih Mutasi.
CREATE TRIGGER trg_arsip_delete_requires_restored
BEFORE DELETE ON arsip_mutasi
FOR EACH ROW
WHEN (SELECT status_kader FROM kader WHERE id = OLD.kader_id) = 'Mutasi'
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Arsip aktif masih dibutuhkan.');
END;

-- Arsip hanya boleh dibuat untuk kader yang belum Mutasi.
CREATE TRIGGER trg_arsip_insert_requires_operational
BEFORE INSERT ON arsip_mutasi
FOR EACH ROW
WHEN (SELECT status_kader FROM kader WHERE id = NEW.kader_id) = 'Mutasi'
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Kader sudah Mutasi.');
END;

-- ------------------------------------------
-- 4. ASSERTION TABLE
-- ------------------------------------------
-- INSERT bernilai selain 1 melempar error CHECK,
-- sehingga seluruh batch D1 di-rollback.
-- Tabel selalu dikosongkan kembali di akhir batch.

CREATE TABLE _sipeka_assert (
    ok INTEGER NOT NULL CHECK (ok = 1)
);

-- ------------------------------------------
-- 5. INDEXES
-- ------------------------------------------

CREATE INDEX IF NOT EXISTS idx_audit_entity
ON audit_log(entity_type, entity_id);

CREATE INDEX IF NOT EXISTS idx_kader_pemandu_id
ON kader(pemandu_id);
