ALTER TABLE profil_pemandu
ADD COLUMN version INTEGER NOT NULL DEFAULT 1
CHECK (version >= 1);