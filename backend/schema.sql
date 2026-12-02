-- SIPEKA D1: struktur awal, tanpa data pribadi.
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS kader (
 id TEXT PRIMARY KEY,
 nama TEXT NOT NULL,
 jenis_kelamin TEXT,
 kampus TEXT,
 fakultas TEXT,
 jurusan TEXT,
 angkatan INTEGER,
 komisariat TEXT,
 status_kader TEXT CHECK(status_kader IN ('Aktif','Kurang Aktif','Tidak Aktif','Belum Diverifikasi','Mutasi')) DEFAULT 'Belum Diverifikasi',
 jenjang TEXT CHECK(jenjang IN ('AB1','AB2','AB3')),
 level TEXT,
 status_pembinaan TEXT,
 kemauan_berperan TEXT,
 pemandu_id TEXT REFERENCES kader(id),
 is_pemandu INTEGER NOT NULL DEFAULT 0 CHECK(is_pemandu IN (0,1)),
 is_instruktur INTEGER NOT NULL DEFAULT 0 CHECK(is_instruktur IN (0,1)),
 data_tambahan_json TEXT,
 version INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_kader_status ON kader(status_kader);
CREATE INDEX IF NOT EXISTS idx_kader_jenjang ON kader(jenjang);
CREATE INDEX IF NOT EXISTS idx_kader_komisariat ON kader(komisariat);
CREATE VIEW IF NOT EXISTS pemandu_aktif AS
 SELECT * FROM kader WHERE status_kader <> 'Mutasi' AND (jenjang='AB3' OR is_pemandu=1 OR is_instruktur=1);
CREATE TABLE IF NOT EXISTS profil_pemandu (
 kader_id TEXT PRIMARY KEY REFERENCES kader(id) ON DELETE CASCADE,
 no_hp TEXT,
 kesibukan TEXT,
 bidang_pekerjaan TEXT,
 tahun_dpmk INTEGER,
 kesediaan TEXT,
 materi_json TEXT NOT NULL DEFAULT '[]',
 catatan TEXT,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS arsip_mutasi (
 kader_id TEXT PRIMARY KEY,
 snapshot_json TEXT NOT NULL,
 diarsipkan_pada TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 diarsipkan_oleh TEXT
);
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY,
 kader_id TEXT UNIQUE REFERENCES kader(id),
 email TEXT NOT NULL UNIQUE,
 role TEXT NOT NULL CHECK(role IN ('super_admin','admin','viewer')) DEFAULT 'viewer',
 is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS audit_log (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 actor_user_id TEXT REFERENCES users(id),
 entity_type TEXT NOT NULL,
 entity_id TEXT NOT NULL,
 action TEXT NOT NULL,
 before_json TEXT,
 after_json TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sync_state (
 entity_type TEXT NOT NULL,
 entity_id TEXT NOT NULL,
 sheet_row_id TEXT,
 last_synced_version INTEGER,
 last_synced_at TEXT,
 sync_status TEXT NOT NULL DEFAULT 'pending',
 PRIMARY KEY(entity_type,entity_id)
);
