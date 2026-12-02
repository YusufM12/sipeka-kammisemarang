
-- ==========================================
-- SIPEKA DATABASE MIGRATION
-- Viewer menjadi Member
-- ==========================================

-- 1. Pastikan audit log kosong sebelum migrasi.
-- Migrasi dibatalkan jika kondisi tidak terpenuhi.

CREATE TABLE _migration_role_guard (
    total_audit INTEGER CHECK (total_audit = 0)
);

INSERT INTO _migration_role_guard (total_audit)
SELECT COUNT(*) FROM audit_log;

DROP TABLE _migration_role_guard;

-- 2. Buat tabel pengguna dengan aturan role baru.

CREATE TABLE users_new (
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

-- 3. Salin seluruh data pengguna lama.
-- Viewer dikonversi menjadi Member.

INSERT INTO users_new (
    id,
    kader_id,
    email,
    role,
    is_active,
    created_at
)
SELECT
    id,
    kader_id,
    email,
    CASE
        WHEN role = 'viewer' THEN 'member'
        ELSE role
    END,
    is_active,
    created_at
FROM users;

-- 4. Pastikan jumlah akun tetap sama
-- dan minimal satu Super Admin aktif tersedia.

CREATE TABLE _migration_users_guard (
    old_count INTEGER,
    new_count INTEGER,
    active_super_admin INTEGER,
    CHECK (old_count = new_count),
    CHECK (active_super_admin >= 1)
);

INSERT INTO _migration_users_guard
SELECT
    (SELECT COUNT(*) FROM users),
    (SELECT COUNT(*) FROM users_new),
    (
        SELECT COUNT(*)
        FROM users_new
        WHERE role = 'super_admin'
          AND is_active = 1
    );

DROP TABLE _migration_users_guard;

-- 5. Ganti tabel lama dengan tabel baru.

DROP TABLE users;

ALTER TABLE users_new
RENAME TO users;
