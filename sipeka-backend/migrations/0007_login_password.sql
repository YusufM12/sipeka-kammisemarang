-- ==========================================
-- SIPEKA DATABASE MIGRATION 0007
-- Login SIPEKA sendiri (email + password)
-- ==========================================
--
-- Keputusan Product Owner: pengguna login di halaman
-- SIPEKA dengan email & password yang didaftarkan Super
-- Admin (tanpa Gmail / akun Cloudflare). Cloudflare Access
-- dilepas setelah Super Admin menyetel password-nya.
--
-- Non-destruktif: ADD COLUMN + tabel sesi baru.
-- Password tidak pernah disimpan apa adanya (PBKDF2-SHA256
-- dengan salt per pengguna). Token sesi disimpan sebagai
-- hash SHA-256; cookie hanya membawa token acak.

ALTER TABLE users ADD COLUMN password_hash TEXT;

ALTER TABLE users ADD COLUMN password_updated_at TEXT;

ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0
    CHECK (must_change_password IN (0, 1));

ALTER TABLE users ADD COLUMN failed_login_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE users ADD COLUMN locked_until TEXT;

CREATE TABLE sessions (
    -- SHA-256 (hex) dari token sesi; token asli hanya ada di cookie.
    id TEXT PRIMARY KEY,

    user_id TEXT NOT NULL REFERENCES users(id),

    created_at TEXT NOT NULL,

    expires_at TEXT NOT NULL,

    last_seen_at TEXT NOT NULL,

    user_agent TEXT
);

CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE INDEX idx_sessions_expires ON sessions(expires_at);
