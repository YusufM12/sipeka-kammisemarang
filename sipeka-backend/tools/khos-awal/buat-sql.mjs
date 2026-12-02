/**
 * SIPEKA Tahap 4 langkah 2 — SQL pembentukan kelompok MK Khos awal dari usulan
 * yang sudah dikonfirmasi pemilik.
 *
 * Mengikuti urutan & aturan POST /api/khos (routes/khos.js):
 * kelompok (Pemandu harus operasional) -> anggota (bukan Mutasi, bukan Pemandu
 * itu sendiri, belum di kelompok aktif) -> kader.pemandu_id = Pemandu kelompok
 * -> audit CREATE. Satu file atomik; pengaman akhir mencocokkan jumlah dengan
 * kondisi database saat usulan dibaca (berubah -> seluruh file dibatalkan).
 */
import { randomUUID } from 'node:crypto'

import { q } from '../impor-kader/buat-sql.mjs'

const SA = `(SELECT id FROM users WHERE role = 'super_admin' AND is_active = 1 ORDER BY created_at, id LIMIT 1)`

const ASSERT = (kondisi) => `INSERT INTO _sipeka_assert (ok) SELECT CASE WHEN ${kondisi} THEN 1 ELSE 0 END;\nDELETE FROM _sipeka_assert;`

const TGL = /^\d{4}-\d{2}-\d{2}$/

/**
 * @param {Array} usulan  baris usulan (cocok.mjs) yang sudah diisi pemilik
 * @param {Array} kader   kondisi database saat ini (id, nama, komisariat, statusKader, pemanduAktif, kelompokAktif)
 * @returns {{ sql, kelompok: Array, galat: string[] }}
 */
export function buatSqlKelompok(usulan, kader, { now = new Date().toISOString(), hariIni }) {
  const byId = new Map(kader.map((k) => [k.id, k]))

  const galat = []

  // Gabungkan per Pemandu (beberapa ejaan sumber dapat menunjuk Pemandu yang sama).
  const perPemandu = new Map()

  for (const u of usulan.filter((x) => String(x.buat || '').trim().toLowerCase() === 'ya')) {
    const label = `Usulan no. ${u.no}`
    const pid = String(u.pilihanId || '').trim()
    const p = byId.get(pid)

    if (!pid) { galat.push(`${label}: ID Pemandu belum diisi.`); continue }
    if (!p) { galat.push(`${label}: ID Pemandu tidak ditemukan di database.`); continue }
    if (!p.pemanduAktif) { galat.push(`${label}: kader terpilih belum Pemandu operasional (AB2/AB3 + peran Pemandu).`); continue }
    const nama = String(u.namaKelompok || '').trim()
    const komisariat = String(u.komisariat || '').trim()
    const tanggal = String(u.tanggalMulai || '').trim()

    if (!nama || nama.length > 150) { galat.push(`${label}: nama kelompok wajib 1-150 karakter.`); continue }
    if (!komisariat || komisariat.length > 255) { galat.push(`${label}: komisariat pengelola wajib diisi.`); continue }
    if (!TGL.test(tanggal) || Number.isNaN(Date.parse(tanggal)) || tanggal > hariIni) { galat.push(`${label}: tanggal mulai harus YYYY-MM-DD dan tidak di masa depan.`); continue }

    if (!perPemandu.has(pid)) perPemandu.set(pid, { pemanduId: pid, nama, komisariat, tanggal, sumber: [], no: [], mentee: new Set() })

    const g = perPemandu.get(pid)
    g.sumber.push(u.sumber)
    g.no.push(u.no)

    for (const m of u.mentee) {
      const k = byId.get(m.id)
      if (!k || k.statusKader === 'Mutasi' || k.kelompokAktif || m.id === pid) continue
      g.mentee.add(m.id)
    }
  }

  // Satu kader hanya boleh masuk satu kelompok baru.
  const dipakai = new Map()
  for (const g of perPemandu.values()) {
    for (const id of g.mentee) {
      if (dipakai.has(id)) galat.push(`Satu kader (ID ${id}) masuk dua usulan: no. ${dipakai.get(id)} & no. ${g.no[0]}.`)
      else dipakai.set(id, g.no[0])
    }
  }

  const kelompok = [...perPemandu.values()].map((g) => ({ ...g, id: randomUUID(), op: randomUUID(), mentee: [...g.mentee] }))

  if (galat.length || !kelompok.length) return { sql: null, kelompok, galat: kelompok.length ? galat : [...galat, 'Tidak ada usulan berstatus "Ya" yang valid.'] }

  const out = []
  out.push(`-- SIPEKA Tahap 4 langkah 2: ${kelompok.length} kelompok MK Khos awal (${now}).`)
  out.push('-- Berisi ID kader. Simpan privat. Jalankan: npx wrangler d1 execute DB --remote --file=<file ini>')
  out.push('')

  for (const g of kelompok) {
    const ids = JSON.stringify(g.mentee)
    out.push(`-- kelompok ${g.id} (${g.mentee.length} anggota)`)
    out.push(
      `INSERT INTO khos_kelompok (id, nama, komisariat, jenjang, pemandu_id, tanggal_mulai, status, catatan, dibuat_oleh, op_id, version, created_at, updated_at) SELECT ${q(g.id)}, ${q(g.nama)}, ${q(g.komisariat)}, NULL, ${q(g.pemanduId)}, ${q(g.tanggal)}, 'Aktif', ${q('Dibentuk dari kolom Pemandu Excel (impor Tahap 4).')}, ${SA}, ${q(g.op)}, 1, ${q(now)}, ${q(now)} WHERE EXISTS (SELECT 1 FROM pemandu_aktif WHERE id = ${q(g.pemanduId)});`,
    )
    // Migration 0008: daftar komisariat kelompok.
    out.push(
      `INSERT INTO khos_kelompok_komisariat (kelompok_id, komisariat, urutan) SELECT ${q(g.id)}, ${q(g.komisariat)}, 0 WHERE EXISTS (SELECT 1 FROM khos_kelompok WHERE id = ${q(g.id)} AND op_id = ${q(g.op)});`,
    )
    out.push(
      `INSERT INTO khos_anggota (kelompok_id, kader_id, tanggal_masuk) SELECT ${q(g.id)}, k.id, ${q(g.tanggal)} FROM kader k WHERE k.id IN (SELECT value FROM json_each(${q(ids)})) AND k.status_kader <> 'Mutasi' AND k.id <> ${q(g.pemanduId)} AND EXISTS (SELECT 1 FROM khos_kelompok WHERE id = ${q(g.id)} AND op_id = ${q(g.op)});`,
    )
    out.push(
      `UPDATE kader SET pemandu_id = ${q(g.pemanduId)}, version = version + 1, updated_at = ${q(now)} WHERE id IN (SELECT kader_id FROM khos_anggota WHERE kelompok_id = ${q(g.id)} AND tanggal_keluar IS NULL) AND pemandu_id IS NOT ${q(g.pemanduId)};`,
    )
    out.push(
      `INSERT INTO audit_log (actor_user_id, entity_type, entity_id, action, before_json, after_json) SELECT ${SA}, 'khos_kelompok', id, 'CREATE', NULL, ${q(JSON.stringify({ nama: g.nama, komisariat: g.komisariat, pemanduId: g.pemanduId, tanggalMulai: g.tanggal, anggotaIds: g.mentee, sumber: 'IMPOR_KHOS_AWAL', opId: g.op }))} FROM khos_kelompok WHERE id = ${q(g.id)} AND op_id = ${q(g.op)};`,
    )
    out.push(
      ASSERT(
        [
          `EXISTS (SELECT 1 FROM khos_kelompok WHERE id = ${q(g.id)})`,
          `(SELECT COUNT(*) FROM khos_anggota WHERE kelompok_id = ${q(g.id)} AND tanggal_keluar IS NULL) = ${g.mentee.length}`,
          `NOT EXISTS (SELECT 1 FROM khos_anggota a JOIN kader k ON k.id = a.kader_id WHERE a.kelompok_id = ${q(g.id)} AND a.tanggal_keluar IS NULL AND k.pemandu_id IS NOT ${q(g.pemanduId)})`,
        ].join(' AND '),
      ),
    )
    out.push('')
  }

  return { sql: out.join('\n'), kelompok, galat: [] }
}
