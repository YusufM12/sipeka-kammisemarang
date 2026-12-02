-- ==========================================
-- SIPEKA DATABASE MIGRATION 0004
-- Tahap 2D - Manajemen Pengguna (akun kelembagaan)
-- ==========================================
--
-- Model akun (keputusan Product Owner):
-- Akun SIPEKA = email kelembagaan + role, dengan nama
-- akun yang mudah dibaca (mis. ketumda). Akun TIDAK
-- terhubung ke data kader (users.kader_id tidak dipakai).
-- Serah terima jabatan diurus Product Owner di luar
-- aplikasi; akun dan email tidak berubah.
--
-- Non-destruktif: hanya ADD COLUMN, index, trigger.
-- Tidak ada tabel yang di-drop.

-- ------------------------------------------
-- 1. GUARD
-- ------------------------------------------
-- Minimal satu Super Admin aktif, dan email yang ada
-- tidak bentrok secara case-insensitive.

CREATE TABLE _migration_0004_guard (
    active_super_admin INTEGER CHECK (active_super_admin >= 1),
    email_case_duplicates INTEGER CHECK (email_case_duplicates = 0)
);

INSERT INTO _migration_0004_guard
SELECT
    (SELECT COUNT(*) FROM users WHERE role = 'super_admin' AND is_active = 1),
    (SELECT COUNT(*) FROM (
        SELECT lower(email) FROM users GROUP BY lower(email) HAVING COUNT(*) > 1
    ));

DROP TABLE _migration_0004_guard;

-- ------------------------------------------
-- 2. KOLOM BARU
-- ------------------------------------------

ALTER TABLE users ADD COLUMN nama_akun TEXT;

ALTER TABLE users ADD COLUMN jabatan TEXT;

-- Komisariat yang diwakili akun Member (Tahap 2E:
-- pengajuan MK otomatis memakai komisariat ini).
ALTER TABLE users ADD COLUMN komisariat TEXT;

ALTER TABLE users ADD COLUMN version INTEGER NOT NULL DEFAULT 1;

ALTER TABLE users ADD COLUMN updated_at TEXT;

-- Akun bootstrap diberi nama akun tetap.
UPDATE users
SET
    nama_akun = 'super-admin',
    jabatan = 'Super Admin (akun awal)'
WHERE id = 'sipeka-superadmin-001'
  AND nama_akun IS NULL;

-- ------------------------------------------
-- 3. INDEX
-- ------------------------------------------

CREATE UNIQUE INDEX idx_users_nama_akun
ON users(nama_akun);

-- Email unik tanpa memandang huruf besar/kecil,
-- sekaligus mempercepat autentikasi (lower(email) = ?).
CREATE UNIQUE INDEX idx_users_email_lower
ON users(lower(email));

-- ------------------------------------------
-- 4. TRIGGER: SUPER ADMIN TERAKHIR
-- ------------------------------------------

CREATE TRIGGER trg_users_protect_last_super_admin
BEFORE UPDATE OF role, is_active ON users
FOR EACH ROW
WHEN OLD.role = 'super_admin'
 AND OLD.is_active = 1
 AND (NEW.role <> 'super_admin' OR NEW.is_active = 0)
 AND NOT EXISTS (
     SELECT 1 FROM users
     WHERE role = 'super_admin'
       AND is_active = 1
       AND id <> OLD.id
 )
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Super Admin aktif terakhir tidak dapat diturunkan atau dinonaktifkan.');
END;

-- Akun tidak pernah dihapus permanen (riwayat audit).
CREATE TRIGGER trg_users_no_delete
BEFORE DELETE ON users
FOR EACH ROW
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Akun tidak dapat dihapus. Gunakan penonaktifan.');
END;
