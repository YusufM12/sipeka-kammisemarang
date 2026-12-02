-- ==========================================
-- SIPEKA DATABASE MIGRATION 0008
-- Kelompok MK Khos lintas komisariat (lebih dari satu komisariat)
-- ==========================================
--
-- Keputusan Product Owner (2026-11-28): kelompok MK Khos merupakan gabungan
-- beberapa komisariat, sehingga satu kelompok dapat memiliki >1 komisariat.
--
-- Non-destruktif:
-- - Tabel baru khos_kelompok_komisariat (daftar komisariat per kelompok).
-- - Diisi dari kolom khos_kelompok.komisariat yang sudah ada.
-- - Kolom khos_kelompok.komisariat TETAP ada dan berisi komisariat pertama
--   (kompatibel dengan kode lama). Tidak ada DROP / DELETE data.

CREATE TABLE khos_kelompok_komisariat (
    kelompok_id TEXT NOT NULL REFERENCES khos_kelompok(id),

    komisariat TEXT NOT NULL CHECK (length(trim(komisariat)) > 0),

    urutan INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (kelompok_id, komisariat)
);

CREATE INDEX idx_khos_kelompok_komisariat_kom ON khos_kelompok_komisariat(komisariat);

INSERT INTO khos_kelompok_komisariat (kelompok_id, komisariat, urutan)
SELECT id, komisariat, 0 FROM khos_kelompok;

-- Kelompok Selesai bersifat final: daftar komisariatnya ikut terkunci.
CREATE TRIGGER trg_khos_kelompok_komisariat_locked_insert
BEFORE INSERT ON khos_kelompok_komisariat
FOR EACH ROW
WHEN (SELECT status FROM khos_kelompok WHERE id = NEW.kelompok_id) = 'Selesai'
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Kelompok sudah Selesai dan tidak dapat diubah.');
END;

CREATE TRIGGER trg_khos_kelompok_komisariat_locked_delete
BEFORE DELETE ON khos_kelompok_komisariat
FOR EACH ROW
WHEN (SELECT status FROM khos_kelompok WHERE id = OLD.kelompok_id) = 'Selesai'
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Kelompok sudah Selesai dan tidak dapat diubah.');
END;

CREATE TRIGGER trg_khos_kelompok_komisariat_no_update
BEFORE UPDATE ON khos_kelompok_komisariat
FOR EACH ROW
BEGIN
    SELECT RAISE(ABORT, 'SIPEKA_INVARIANT: Ubah daftar komisariat lewat menu Edit Kelompok.');
END;
