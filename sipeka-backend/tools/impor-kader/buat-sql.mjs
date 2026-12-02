/**
 * SIPEKA Tahap 4 — menyusun file SQL impor kader dari hasil normalisasi.
 *
 * - Satu file, dieksekusi `wrangler d1 execute --remote --file` (atomik: gagal =
 *   database kembali seperti semula).
 * - Pengaman awal: tabel kader harus kosong & ada Super Admin aktif.
 * - Kader Mutasi diproses persis seperti Mutasi di aplikasi (2C): kader
 *   operasional -> arsip snapshot (SNAPSHOT_SQL milik mutasi.js) -> status Mutasi,
 *   sehingga dapat dipulihkan lewat menu Arsip Mutasi.
 * - Pengaman akhir: jumlah kader, Mutasi, arsip & audit harus sesuai.
 * - Tidak ada nama di komentar SQL.
 */
import { randomUUID } from 'node:crypto'

import { SNAPSHOT_SCHEMA_VERSION, SNAPSHOT_SQL } from '../../src/routes/mutasi.js'

export function q(v) {
  if (v === null || v === undefined) return 'NULL'

  if (typeof v === 'boolean') return v ? '1' : '0'

  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error('Angka tidak valid untuk SQL.')

    return String(v)
  }

  return `'${String(v).replace(/'/g, "''")}'`
}

const SA = `(SELECT id FROM users WHERE role = 'super_admin' AND is_active = 1 ORDER BY created_at, id LIMIT 1)`

const ASSERT = (kondisi) => `INSERT INTO _sipeka_assert (ok) SELECT CASE WHEN ${kondisi} THEN 1 ELSE 0 END;\nDELETE FROM _sipeka_assert;`

// SNAPSHOT_SQL memakai ?1 (operationId), ?2 (archivedAt), ?3 (archivedBy).
if (!/\?1\b/.test(SNAPSHOT_SQL) || /\?[4-9]|\?\d\d/.test(SNAPSHOT_SQL)) {
  throw new Error('SNAPSHOT_SQL berubah; sesuaikan buat-sql.mjs.')
}

function snapshotSql(operationId, now) {
  return SNAPSHOT_SQL.replaceAll('?1', q(operationId)).replaceAll('?2', q(now)).replaceAll('?3', SA)
}

/**
 * @param {Array<{baris, kader, tambahan}>} hasil  baris ternormalisasi (tanpa masalah blokir)
 * @returns {{ sql: string, peta: Array, batch: string, ringkasan: object }}
 */
export function buatSql(hasil, { now = new Date().toISOString(), batch = randomUUID(), namaFile = null } = {}) {
  const out = []

  const peta = []

  let mutasi = 0

  out.push(`-- SIPEKA Tahap 4: impor kader dari Excel (batch ${batch}, ${now}).`)
  out.push(`-- ${hasil.length} kader. Berisi DATA PRIBADI: simpan privat, jangan dibagikan / masuk Git.`)
  out.push('-- Jalankan ke sipeka-prod: npx wrangler d1 execute sipeka-prod --remote --file=<file ini>')
  out.push('')
  out.push('-- Pengaman awal: database kader masih kosong & Super Admin tersedia.')
  out.push(ASSERT(`(SELECT COUNT(*) FROM kader) = 0 AND (SELECT COUNT(*) FROM arsip_mutasi) = 0 AND EXISTS ${SA.replace('SELECT id', 'SELECT 1')}`))
  out.push('')

  for (const h of hasil) {
    const id = randomUUID()

    const k = h.kader

    const isMutasi = k.statusKader === 'Mutasi'

    // Status sebelum Mutasi tidak diketahui dari sumber -> Belum Diverifikasi
    // (bila kelak dipulihkan, kader perlu diverifikasi ulang).
    const statusAwal = isMutasi ? 'Belum Diverifikasi' : k.statusKader

    const tambahan = { ...h.tambahan, impor: { batch, tanggal: now, ...(namaFile && { file: namaFile }) }, ...(isMutasi && { statusSumber: 'Mutasi' }) }

    out.push(`-- baris ${h.baris}`)

    out.push(
      `INSERT INTO kader (id, nama, jenis_kelamin, kampus, fakultas, jurusan, angkatan, komisariat, status_kader, jenjang, level, status_pembinaan, kemauan_berperan, pemandu_id, is_pemandu, is_instruktur, data_tambahan_json, version, created_at, updated_at) VALUES (${[
        id,
        k.nama,
        k.jenisKelamin,
        k.kampus,
        k.fakultas,
        k.jurusan,
        k.angkatan,
        k.komisariat,
        statusAwal,
        k.jenjang,
        k.level,
        k.statusPembinaan,
        k.kemauanBerperan,
        null,
        0,
        0,
        JSON.stringify(tambahan),
        1,
        now,
        now,
      ]
        .map(q)
        .join(', ')});`,
    )

    out.push(
      `INSERT INTO audit_log (actor_user_id, entity_type, entity_id, action, before_json, after_json) VALUES (${SA}, 'kader', ${q(id)}, 'IMPORT_EXCEL', NULL, ${q(JSON.stringify({ batch, baris: h.baris, statusKader: statusAwal }))});`,
    )

    if (isMutasi) {
      mutasi++

      const op = randomUUID()

      out.push(
        `INSERT INTO arsip_mutasi (kader_id, operation_id, snapshot_json, diarsipkan_pada, diarsipkan_oleh) SELECT k.id, ${q(op)}, ${snapshotSql(op, now).replace(/\s+/g, ' ')}, ${q(now)}, ${SA} FROM kader AS k WHERE k.id = ${q(id)} AND k.status_kader <> 'Mutasi';`,
      )

      out.push(
        `INSERT INTO audit_log (actor_user_id, entity_type, entity_id, action, before_json, after_json) SELECT ${SA}, 'kader', a.kader_id, 'MUTASI', a.snapshot_json, json_object('operationId', a.operation_id, 'statusKader', 'Mutasi', 'version', 2, 'sumber', 'IMPORT_EXCEL') FROM arsip_mutasi AS a WHERE a.operation_id = ${q(op)};`,
      )

      out.push(`UPDATE kader SET status_kader = 'Mutasi', version = version + 1, updated_at = ${q(now)} WHERE id = ${q(id)} AND EXISTS (SELECT 1 FROM arsip_mutasi WHERE kader_id = ${q(id)} AND operation_id = ${q(op)});`)
    }

    peta.push({
      baris: h.baris,
      id,
      nama: k.nama,
      komisariat: k.komisariat,
      jenjang: k.jenjang,
      statusKader: k.statusKader,
      pemanduSumber: h.tambahan.pemanduSumber,
      peranSumber: h.tambahan.peranSumber || null,
    })
  }

  const n = hasil.length

  out.push('')
  out.push('-- Pengaman akhir: seluruh data masuk lengkap, atau tidak sama sekali.')
  out.push(
    ASSERT(
      [
        `(SELECT COUNT(*) FROM kader) = ${n}`,
        `(SELECT COUNT(*) FROM kader WHERE status_kader = 'Mutasi') = ${mutasi}`,
        `(SELECT COUNT(*) FROM arsip_mutasi) = ${mutasi}`,
        `(SELECT COUNT(*) FROM audit_log WHERE action = 'IMPORT_EXCEL' AND json_extract(after_json, '$.batch') = ${q(batch)}) = ${n}`,
        `(SELECT COUNT(*) FROM arsip_mutasi WHERE json_extract(snapshot_json, '$.schemaVersion') = ${SNAPSHOT_SCHEMA_VERSION}) = ${mutasi}`,
        `(SELECT COUNT(*) FROM kader WHERE is_pemandu = 1 OR is_instruktur = 1 OR pemandu_id IS NOT NULL) = 0`,
      ].join(' AND '),
    ),
  )
  out.push('')

  return { sql: out.join('\n'), peta, batch, ringkasan: { total: n, mutasi, operasional: n - mutasi } }
}
