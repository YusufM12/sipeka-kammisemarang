-- ==========================================
-- SIPEKA — SKEMA DASAR DATABASE PRODUKSI BARU
-- ==========================================
-- Dipakai SEKALI pada database D1 yang masih KOSONG (mis. sipeka-prod),
-- sebelum `wrangler d1 migrations apply`.
--
-- Isi: skema sesudah migration 0001-0002 (identik dengan
-- tests/local/schema-baseline.sql), lalu menandai 0001 & 0002 sebagai
-- sudah diterapkan agar wrangler hanya menjalankan 0003 dan seterusnya.
--
-- Tidak berisi data apa pun. Tidak menghapus apa pun.
-- Akan GAGAL (aman) bila dijalankan pada database yang sudah berisi
-- tabel kader, sehingga tidak dapat menimpa database lama.

CREATE TABLE kader (   id TEXT PRIMARY KEY,   nama TEXT NOT NULL,   jenis_kelamin TEXT,   kampus TEXT,   fakultas TEXT,   jurusan TEXT,   angkatan INTEGER,   komisariat TEXT,   status_kader TEXT NOT NULL DEFAULT 'Belum Diverifikasi'     CHECK (status_kader IN (       'Aktif', 'Kurang Aktif', 'Tidak Aktif',       'Belum Diverifikasi', 'Mutasi'     )),   jenjang TEXT CHECK (jenjang IN ('AB1', 'AB2', 'AB3')),   level TEXT,   status_pembinaan TEXT,   kemauan_berperan TEXT,   pemandu_id TEXT REFERENCES kader(id),   is_pemandu INTEGER NOT NULL DEFAULT 0     CHECK (is_pemandu IN (0, 1)),   is_instruktur INTEGER NOT NULL DEFAULT 0     CHECK (is_instruktur IN (0, 1)),   data_tambahan_json TEXT,   version INTEGER NOT NULL DEFAULT 1,   created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,   updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP );
CREATE TABLE profil_pemandu (   kader_id TEXT PRIMARY KEY     REFERENCES kader(id) ON DELETE CASCADE,   no_hp TEXT,   kesibukan TEXT,   bidang_pekerjaan TEXT,   tahun_dpmk INTEGER,   kesediaan TEXT,   materi_json TEXT NOT NULL DEFAULT '[]',   catatan TEXT,   updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP , version INTEGER NOT NULL DEFAULT 1
CHECK (version >= 1));
CREATE TABLE arsip_mutasi (   kader_id TEXT PRIMARY KEY,   snapshot_json TEXT NOT NULL,   diarsipkan_pada TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,   diarsipkan_oleh TEXT );
CREATE TABLE audit_log (   id INTEGER PRIMARY KEY AUTOINCREMENT,   actor_user_id TEXT REFERENCES users(id),   entity_type TEXT NOT NULL,   entity_id TEXT NOT NULL,   action TEXT NOT NULL,   before_json TEXT,   after_json TEXT,   created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP );
CREATE TABLE sync_state (   entity_type TEXT NOT NULL,   entity_id TEXT NOT NULL,   sheet_row_id TEXT,   last_synced_version INTEGER,   last_synced_at TEXT,   sync_status TEXT NOT NULL DEFAULT 'pending',   PRIMARY KEY (entity_type, entity_id) );
CREATE TABLE IF NOT EXISTS "users" (
    id TEXT PRIMARY KEY,

    kader_id TEXT UNIQUE
        REFERENCES kader(id),

    email TEXT NOT NULL UNIQUE,

    role TEXT NOT NULL DEFAULT 'member'
        CHECK (
            role IN (
                'super_admin',
                'admin',
                'member'
            )
        ),

    is_active INTEGER NOT NULL DEFAULT 1
        CHECK (is_active IN (0, 1)),

    created_at TEXT NOT NULL
        DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_kader_status   ON kader(status_kader);
CREATE INDEX idx_kader_jenjang   ON kader(jenjang);
CREATE INDEX idx_kader_komisariat   ON kader(komisariat);
CREATE TRIGGER trg_kader_peran_insert BEFORE INSERT ON kader FOR EACH ROW WHEN   (NEW.is_pemandu = 1 OR NEW.is_instruktur = 1)   AND (     NEW.jenjang IS NULL     OR NEW.jenjang NOT IN ('AB2', 'AB3')   ) BEGIN   SELECT RAISE(     ABORT,     'Pemandu dan Instruktur minimal harus AB2.'   ); END;
CREATE TRIGGER trg_kader_peran_update BEFORE UPDATE ON kader FOR EACH ROW WHEN   (NEW.is_pemandu = 1 OR NEW.is_instruktur = 1)   AND (     NEW.jenjang IS NULL     OR NEW.jenjang NOT IN ('AB2', 'AB3')   ) BEGIN   SELECT RAISE(     ABORT,     'Pemandu dan Instruktur minimal harus AB2.'   ); END;
CREATE VIEW pemandu_aktif AS SELECT * FROM kader WHERE status_kader <> 'Mutasi'   AND jenjang IN ('AB2', 'AB3')   AND is_pemandu = 1;

CREATE TABLE IF NOT EXISTS d1_migrations (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT UNIQUE,
  applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
);

INSERT INTO d1_migrations (name) VALUES ('0001_role_member.sql'), ('0002_profil_pemandu_version.sql');
