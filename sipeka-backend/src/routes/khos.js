/**
 * ==========================================
 * SIPEKA - MK KHOS API
 * Version 1.0 (Tahap 2F)
 * ==========================================
 *
 * Materi:
 *   GET   /api/materi-mk
 *   POST  /api/materi-mk                      (Admin)
 *   PATCH /api/materi-mk/:id                  (Admin)
 *
 * Kelompok:
 *   GET   /api/khos
 *   GET   /api/khos/:id
 *   POST  /api/khos                           (Admin)
 *   PATCH /api/khos/:id                       (Admin)
 *   POST  /api/khos/:id/anggota               (Admin)
 *   POST  /api/khos/:id/selesai               (Admin)
 *
 * Pertemuan & perkembangan (Admin & Member, semua kelompok):
 *   POST  /api/khos/:id/pertemuan
 *   PATCH /api/khos-pertemuan/:id
 *   POST  /api/khos/:id/perkembangan
 *   PATCH /api/khos-perkembangan/:id
 *
 * Riwayat:
 *   GET   /api/kader/:id/riwayat-mk
 *
 * Keputusan Product Owner (lihat migration 0006):
 * - Kelompok = mentee Pemandu; anggota aktif selalu
 *   ber-pemandu_id = Pemandu kelompok.
 * - Satu kader hanya di satu kelompok aktif.
 * - Admin mengelola kelompok, anggota & Pemandu.
 * - Revisi Tahap 4: kelompok boleh lintas komisariat;
 *   Admin & Member (termasuk akun Pemandu) mencatat
 *   pertemuan, absensi, perkembangan untuk SEMUA kelompok,
 *   dan melihat catatan perkembangan & riwayat MK seluruh
 *   kader. `komisariat` kelompok = komisariat pengelola.
 *
 * ATOMICITY: pola 2C/2E (op_id + _sipeka_assert).
 */

// ==========================================
// CONFIGURATION
// ==========================================

const VALID_ROLES = ['super_admin', 'admin', 'member']

const ADMIN_ROLES = ['super_admin', 'admin']

const MAX_BODY_SIZE = 32768

const MAX_ANGGOTA = 100

const STATUS_ABSENSI = ['Hadir', 'Izin', 'Sakit', 'Alpa']

const METODE = ['Offline', 'Online']

const JENJANG = ['AB1', 'AB2', 'AB3']

// ==========================================
// RESPONSE HELPER
// ==========================================

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,

    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

class ApiError extends Error {
  constructor(message, status = 400) {
    super(message)

    this.status = status
  }
}

const ERROR_NAMES = {
  400: 'Bad Request',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  409: 'Conflict',
  413: 'Payload Too Large',
  415: 'Unsupported Media Type',
  500: 'Internal Server Error',
}

// ==========================================
// REQUEST BODY
// ==========================================

async function readBody(request, allowedFields) {
  const contentType = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase()

  if (contentType !== 'application/json') {
    throw new ApiError('Content-Type harus application/json.', 415)
  }

  if (Number(request.headers.get('Content-Length') || 0) > MAX_BODY_SIZE) {
    throw new ApiError('Ukuran request terlalu besar.', 413)
  }

  if (!request.body) {
    throw new ApiError('Request body wajib diisi.')
  }

  const reader = request.body.getReader()

  const decoder = new TextDecoder()

  let raw = ''

  let size = 0

  try {
    while (true) {
      const { done, value } = await reader.read()

      if (done) break

      size += value.byteLength

      if (size > MAX_BODY_SIZE) {
        await reader.cancel()

        throw new ApiError('Ukuran request terlalu besar.', 413)
      }

      raw += decoder.decode(value, { stream: true })
    }

    raw += decoder.decode()
  } finally {
    reader.releaseLock()
  }

  let body

  try {
    body = JSON.parse(raw)
  } catch {
    throw new ApiError('Format JSON tidak valid.')
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError('Request harus berupa objek JSON.')
  }

  for (const key of Object.keys(body)) {
    if (!allowedFields.includes(key)) {
      throw new ApiError(`Field ${key} tidak dikenali.`)
    }
  }

  return body
}

function requireVersion(body) {
  if (!Number.isSafeInteger(body.version) || body.version < 1) {
    throw new ApiError('Version data wajib disertakan.')
  }

  return body.version
}

// ==========================================
// NORMALIZATION
// ==========================================

function normalizeText(value, field, maxLength = 255, required = false) {
  if (value === null || value === undefined) {
    if (required) throw new ApiError(`${field} wajib diisi.`)

    return null
  }

  if (typeof value !== 'string') {
    throw new ApiError(`${field} harus berupa teks.`)
  }

  const text = value.trim()

  if (text.length > maxLength) {
    throw new ApiError(`${field} terlalu panjang.`)
  }

  if (required && !text) {
    throw new ApiError(`${field} wajib diisi.`)
  }

  return text || null
}

function normalizeTanggal(value, field = 'Tanggal') {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ApiError(`${field} wajib dengan format YYYY-MM-DD.`)
  }

  const date = new Date(`${value}T00:00:00Z`)

  const year = Number(value.slice(0, 4))

  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value || year < 2000 || year > 2100) {
    throw new ApiError(`${field} tidak valid.`)
  }

  return value
}

function normalizeIdList(value, field, max = MAX_ANGGOTA) {
  if (value === null || value === undefined) {
    return []
  }

  if (!Array.isArray(value)) {
    throw new ApiError(`${field} harus berupa array ID kader.`)
  }

  if (value.length > max) {
    throw new ApiError(`${field} maksimal ${max} kader.`)
  }

  const ids = value.map((item) => {
    if (typeof item !== 'string' || !item.trim() || item.trim().length > 100) {
      throw new ApiError(`${field} berisi ID kader yang tidak valid.`)
    }

    return item.trim()
  })

  return [...new Set(ids)]
}

// Revisi Tahap 4 (keputusan Product Owner): kelompok boleh >1 komisariat.
// Menerima string (satu komisariat) atau array. Urutan dipertahankan.
const MAX_KOMISARIAT = 20

function normalizeKomisariatList(value) {
  const list = Array.isArray(value) ? value : [value]

  if (list.length === 0 || list.length > MAX_KOMISARIAT) {
    throw new ApiError(`Komisariat wajib dipilih (1-${MAX_KOMISARIAT}).`)
  }

  const out = []

  for (const item of list) {
    const text = normalizeText(item, 'Komisariat', 255, true)

    if (!out.some((x) => x.toLowerCase() === text.toLowerCase())) out.push(text)
  }

  return out
}

function normalizeAbsensi(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError('Absensi wajib berupa objek { kaderId: "Hadir" | "Izin" | "Sakit" | "Alpa" }.')
  }

  const entries = Object.entries(value)

  if (entries.length > MAX_ANGGOTA) {
    throw new ApiError(`Absensi maksimal ${MAX_ANGGOTA} kader.`)
  }

  for (const [kaderId, status] of entries) {
    if (!kaderId || kaderId.length > 100) {
      throw new ApiError('Absensi berisi ID kader yang tidak valid.')
    }

    if (!STATUS_ABSENSI.includes(status)) {
      throw new ApiError(`Status absensi harus salah satu dari: ${STATUS_ABSENSI.join(', ')}.`)
    }
  }

  return value
}

function todayWib() {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10)
}

// ==========================================
// ACCESS
// ==========================================

function isAdmin(user) {
  return ADMIN_ROLES.includes(user.role)
}

function requireAdmin(user, message = 'Hanya Admin yang dapat mengelola kelompok MK Khos.') {
  if (!isAdmin(user)) {
    throw new ApiError(message, 403)
  }
}

// Keputusan Product Owner (Tahap 4): kelompok MK Khos boleh lintas
// komisariat, sehingga SEMUA akun (Admin & Member, termasuk akun
// Pemandu) boleh mencatat pertemuan, absensi, dan perkembangan untuk
// kelompok mana pun. Mengelola kelompok/anggota/Pemandu tetap Admin.
function canRecord(user) {
  return VALID_ROLES.includes(user.role)
}

// Dipakai di kondisi SQL tulis (lapisan pengaman kedua).
function recordScope(user) {
  return { admin: Number(canRecord(user)), komisariat: user.komisariat || '' }
}

const RECORD_SCOPE_SQL = (adminParam, komisariatParam, alias = 'g') =>
  `(${adminParam} = 1 OR ${alias}.komisariat = ${komisariatParam})`

// ==========================================
// ERRORS
// ==========================================

function mapDatabaseError(error) {
  const message = String(error?.message || '')

  if (message.includes('UNIQUE constraint failed: khos_anggota.kader_id')) {
    return new ApiError('Kader sudah menjadi anggota kelompok MK Khos aktif lain.', 409)
  }

  if (message.includes('UNIQUE constraint failed: materi_mk.nama')) {
    return new ApiError('Nama materi sudah ada.', 409)
  }

  const invariant = message.match(/SIPEKA_INVARIANT: ([^:]+?\.)(?: ([^:]+?\.))?/)

  if (invariant) {
    return new ApiError([invariant[1], invariant[2]].filter(Boolean).join(' '), 409)
  }

  if (message.includes('CHECK constraint failed: ok = 1')) {
    return new ApiError('Data berubah selama proses. Muat ulang dan coba lagi.', 409)
  }

  if (message.includes('NOT NULL constraint failed: khos_absensi.status')) {
    return new ApiError('Absensi belum mencakup semua anggota aktif. Muat ulang dan coba lagi.', 409)
  }

  return null
}

async function runBatch(env, statements) {
  try {
    return await env.DB.batch(statements)
  } catch (error) {
    throw mapDatabaseError(error) || error
  }
}

function assertStatements(env, conditionSql, binds) {
  return [
    env.DB.prepare(`INSERT INTO _sipeka_assert (ok) SELECT CASE WHEN ${conditionSql} THEN 1 ELSE 0 END`).bind(
      ...binds,
    ),

    env.DB.prepare('DELETE FROM _sipeka_assert'),
  ]
}

function auditStatement(env, actorId, entityType, entityId, action, before, after) {
  return env.DB.prepare(
    `
    INSERT INTO audit_log (actor_user_id, entity_type, entity_id, action, before_json, after_json)
    VALUES (?, ?, ?, ?, ?, ?)
  `,
  ).bind(actorId, entityType, entityId, action, before ? JSON.stringify(before) : null, JSON.stringify(after))
}

// ==========================================
// MATERI
// ==========================================

function formatMateri(row) {
  return {
    id: row.id,
    nama: row.nama,
    urutan: Number(row.urutan),
    isActive: Number(row.is_active) === 1,
    version: Number(row.version),
  }
}

async function listMateri(url, env) {
  const aktif = url.searchParams.get('aktif')

  if (aktif && !['true', 'false'].includes(aktif)) {
    throw new ApiError('Filter aktif tidak valid.')
  }

  const result = await env.DB.prepare(
    `
    SELECT * FROM materi_mk
    WHERE (?1 IS NULL OR is_active = ?1)
    ORDER BY urutan ASC, nama COLLATE NOCASE ASC
  `,
  )
    .bind(aktif === null ? null : aktif === 'true' ? 1 : 0)
    .all()

  return json({ success: true, data: result.results.map(formatMateri) })
}

async function createMateri(request, env, user) {
  requireAdmin(user, 'Hanya Admin yang dapat mengelola daftar materi.')

  const body = await readBody(request, ['nama', 'urutan'])

  const nama = normalizeText(body.nama, 'Nama materi', 150, true)

  const urutan = body.urutan === undefined ? 0 : body.urutan

  if (!Number.isInteger(urutan) || urutan < 0 || urutan > 10000) {
    throw new ApiError('Urutan harus bilangan bulat 0-10000.')
  }

  const id = crypto.randomUUID()

  await runBatch(env, [
    env.DB.prepare('INSERT INTO materi_mk (id, nama, urutan, updated_at) VALUES (?, ?, ?, ?)').bind(
      id,
      nama,
      urutan,
      new Date().toISOString(),
    ),

    auditStatement(env, user.id, 'materi_mk', id, 'CREATE', null, { nama, urutan }),
  ])

  const row = await env.DB.prepare('SELECT * FROM materi_mk WHERE id = ?').bind(id).first()

  return json({ success: true, message: 'Materi ditambahkan.', data: formatMateri(row) }, 201)
}

async function updateMateri(request, env, user, id) {
  requireAdmin(user, 'Hanya Admin yang dapat mengelola daftar materi.')

  const body = await readBody(request, ['version', 'nama', 'urutan', 'isActive'])

  const version = requireVersion(body)

  const row = await env.DB.prepare('SELECT * FROM materi_mk WHERE id = ?').bind(id).first()

  if (!row) throw new ApiError('Materi tidak ditemukan.', 404)

  if (version !== Number(row.version)) throw new ApiError('Materi telah berubah. Muat ulang.', 409)

  const old = formatMateri(row)

  const next = {
    nama: body.nama === undefined ? old.nama : normalizeText(body.nama, 'Nama materi', 150, true),
    urutan: body.urutan === undefined ? old.urutan : body.urutan,
    isActive: body.isActive === undefined ? old.isActive : body.isActive,
  }

  if (!Number.isInteger(next.urutan) || next.urutan < 0 || next.urutan > 10000) {
    throw new ApiError('Urutan harus bilangan bulat 0-10000.')
  }

  if (typeof next.isActive !== 'boolean') {
    throw new ApiError('isActive harus bernilai true atau false.')
  }

  const results = await runBatch(env, [
    env.DB.prepare(
      `
      INSERT INTO audit_log (actor_user_id, entity_type, entity_id, action, before_json, after_json)
      SELECT ?3, 'materi_mk', id, 'UPDATE', ?4, ?5 FROM materi_mk WHERE id = ?1 AND version = ?2
    `,
    ).bind(id, version, user.id, JSON.stringify(old), JSON.stringify(next)),

    env.DB.prepare(
      `
      UPDATE materi_mk
      SET nama = ?3, urutan = ?4, is_active = ?5, version = version + 1, updated_at = ?6
      WHERE id = ?1 AND version = ?2
    `,
    ).bind(id, version, next.nama, next.urutan, Number(next.isActive), new Date().toISOString()),
  ])

  if (results[1].meta.changes !== 1) throw new ApiError('Materi telah berubah. Muat ulang.', 409)

  const updated = await env.DB.prepare('SELECT * FROM materi_mk WHERE id = ?').bind(id).first()

  return json({ success: true, message: 'Materi diperbarui.', data: formatMateri(updated) })
}

// ==========================================
// KELOMPOK - READ
// ==========================================

const KELOMPOK_SELECT = `
  SELECT
    g.*,
    pk.nama AS pemandu_nama,
    (SELECT 1 FROM pemandu_aktif pa WHERE pa.id = g.pemandu_id) AS pemandu_operasional,
    (SELECT COUNT(*) FROM khos_anggota a WHERE a.kelompok_id = g.id AND a.tanggal_keluar IS NULL) AS jumlah_anggota,
    (SELECT COUNT(*) FROM khos_pertemuan p WHERE p.kelompok_id = g.id) AS jumlah_pertemuan,
    (SELECT MAX(p.tanggal) FROM khos_pertemuan p WHERE p.kelompok_id = g.id) AS pertemuan_terakhir,
    (SELECT json_group_array(komisariat) FROM (
      SELECT komisariat FROM khos_kelompok_komisariat kk WHERE kk.kelompok_id = g.id ORDER BY kk.urutan, kk.komisariat
    )) AS komisariat_json
  FROM khos_kelompok AS g
  LEFT JOIN kader AS pk ON pk.id = g.pemandu_id
`

function daftarKomisariat(row) {
  try {
    const list = JSON.parse(row.komisariat_json || '[]')

    if (Array.isArray(list) && list.length) return list
  } catch {
    // jatuh ke kolom lama
  }

  return row.komisariat ? [row.komisariat] : []
}

function formatKelompok(row) {
  const komisariatList = daftarKomisariat(row)

  return {
    id: row.id,
    nama: row.nama,
    // Tampilan ringkas (dipisah koma) + daftar lengkap.
    komisariat: komisariatList.join(', '),
    komisariatList,
    jenjang: row.jenjang,
    pemandu: {
      kaderId: row.pemandu_id,
      nama: row.pemandu_nama ?? null,
      // false jika Pemandu Mutasi / dicabut perannya: perlu ditinjau.
      operasional: Number(row.pemandu_operasional) === 1,
    },
    tanggalMulai: row.tanggal_mulai,
    status: row.status,
    tanggalSelesai: row.tanggal_selesai,
    alasanSelesai: row.alasan_selesai,
    catatan: row.catatan,
    jumlahAnggota: Number(row.jumlah_anggota || 0),
    jumlahPertemuan: Number(row.jumlah_pertemuan || 0),
    pertemuanTerakhir: row.pertemuan_terakhir ?? null,
    version: Number(row.version),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

async function findKelompok(env, id) {
  return env.DB.prepare(`${KELOMPOK_SELECT} WHERE g.id = ? LIMIT 1`).bind(id).first()
}

async function listKelompok(url, env) {
  const page = Number(url.searchParams.get('page') || 1)

  const limit = Number(url.searchParams.get('limit') || 50)

  if (!Number.isInteger(page) || page < 1 || page > 1000000 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new ApiError('Parameter pagination tidak valid.')
  }

  const search = (url.searchParams.get('search') || '').trim()

  const status = url.searchParams.get('status')

  const komisariat = url.searchParams.get('komisariat')

  const pemanduId = url.searchParams.get('pemanduId')

  if ([search, komisariat, pemanduId].some((value) => value && value.length > 255)) {
    throw new ApiError('Parameter pencarian terlalu panjang.')
  }

  if (status && !['Aktif', 'Selesai'].includes(status)) {
    throw new ApiError('Filter status tidak valid.')
  }

  const conditions = ['1 = 1']

  const params = []

  if (search) {
    conditions.push(`(instr(lower(g.nama), lower(?)) > 0 OR instr(lower(COALESCE(pk.nama, '')), lower(?)) > 0)`)

    params.push(search, search)
  }

  if (status) {
    conditions.push('g.status = ?')
    params.push(status)
  }

  if (komisariat) {
    conditions.push('EXISTS (SELECT 1 FROM khos_kelompok_komisariat kk WHERE kk.kelompok_id = g.id AND kk.komisariat = ?)')
    params.push(komisariat)
  }

  if (pemanduId) {
    conditions.push('g.pemandu_id = ?')
    params.push(pemanduId)
  }

  const where = conditions.join(' AND ')

  const [countResult, listResult] = await env.DB.batch([
    env.DB.prepare(
      `SELECT COUNT(*) AS total FROM khos_kelompok g LEFT JOIN kader pk ON pk.id = g.pemandu_id WHERE ${where}`,
    ).bind(...params),

    env.DB.prepare(
      `${KELOMPOK_SELECT} WHERE ${where} ORDER BY g.status ASC, g.nama COLLATE NOCASE ASC, g.id ASC LIMIT ? OFFSET ?`,
    ).bind(...params, limit, (page - 1) * limit),
  ])

  const total = Number(countResult.results[0]?.total || 0)

  return json({
    success: true,
    data: listResult.results.map(formatKelompok),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  })
}

async function kelompokDetail(env, id, user, status = 200, message) {
  const row = await findKelompok(env, id)

  if (!row) throw new ApiError('Kelompok tidak ditemukan.', 404)

  const showPerkembangan = canRecord(user)

  const [anggota, pertemuan, absensi, perkembangan] = await env.DB.batch([
    env.DB.prepare(
      `
      SELECT a.*, k.nama, k.jenjang, k.komisariat, k.status_kader
      FROM khos_anggota a LEFT JOIN kader k ON k.id = a.kader_id
      WHERE a.kelompok_id = ?
      ORDER BY (a.tanggal_keluar IS NOT NULL), k.nama COLLATE NOCASE, a.kader_id
    `,
    ).bind(id),

    env.DB.prepare(
      `
      SELECT p.*, m.nama AS materi_nama, u.nama_akun AS dicatat_oleh_akun
      FROM khos_pertemuan p
      LEFT JOIN materi_mk m ON m.id = p.materi_id
      LEFT JOIN users u ON u.id = p.dicatat_oleh
      WHERE p.kelompok_id = ?
      ORDER BY p.tanggal DESC, p.created_at DESC
    `,
    ).bind(id),

    env.DB.prepare(
      `
      SELECT s.pertemuan_id, s.kader_id, s.status
      FROM khos_absensi s JOIN khos_pertemuan p ON p.id = s.pertemuan_id
      WHERE p.kelompok_id = ?
    `,
    ).bind(id),

    env.DB.prepare(
      `
      SELECT e.*, k.nama AS kader_nama, u.nama_akun AS dicatat_oleh_akun
      FROM khos_perkembangan e
      LEFT JOIN kader k ON k.id = e.kader_id
      LEFT JOIN users u ON u.id = e.dicatat_oleh
      WHERE e.kelompok_id = ? AND ? = 1
      ORDER BY e.tanggal DESC, e.created_at DESC
    `,
    ).bind(id, Number(showPerkembangan)),
  ])

  const absensiByPertemuan = new Map()

  for (const item of absensi.results) {
    if (!absensiByPertemuan.has(item.pertemuan_id)) absensiByPertemuan.set(item.pertemuan_id, {})

    absensiByPertemuan.get(item.pertemuan_id)[item.kader_id] = item.status
  }

  return json(
    {
      success: true,
      ...(message && { message }),
      data: {
        ...formatKelompok(row),

        anggota: anggota.results.map((a) => ({
          kaderId: a.kader_id,
          nama: a.nama,
          jenjang: a.jenjang,
          komisariat: a.komisariat,
          statusKader: a.status_kader,
          aktif: a.tanggal_keluar === null,
          tanggalMasuk: a.tanggal_masuk,
          tanggalKeluar: a.tanggal_keluar,
          alasanKeluar: a.alasan_keluar,
        })),

        pertemuan: pertemuan.results.map((p) => {
          const map = absensiByPertemuan.get(p.id) || {}

          const values = Object.values(map)

          return {
            id: p.id,
            tanggal: p.tanggal,
            materi: p.materi_id ? { id: p.materi_id, nama: p.materi_nama } : { id: null, nama: p.materi_lainnya, lainnya: true },
            metode: p.metode,
            catatan: p.catatan,
            dicatatOleh: p.dicatat_oleh_akun ?? null,
            absensi: map,
            rekap: Object.fromEntries(STATUS_ABSENSI.map((s) => [s.toLowerCase(), values.filter((v) => v === s).length])),
            version: Number(p.version),
          }
        }),

        // null = tidak berhak melihat (bukan Admin / bukan komisariat kelompok).
        perkembangan: showPerkembangan
          ? perkembangan.results.map((e) => ({
              id: e.id,
              kaderId: e.kader_id,
              nama: e.kader_nama,
              tanggal: e.tanggal,
              catatan: e.catatan,
              dicatatOleh: e.dicatat_oleh_akun ?? null,
              version: Number(e.version),
            }))
          : null,
      },
    },
    status,
  )
}

// ==========================================
// KELOMPOK - VALIDATION HELPERS
// ==========================================

async function validatePemanduAktif(env, pemanduId) {
  const row = await env.DB.prepare('SELECT id FROM pemandu_aktif WHERE id = ?').bind(pemanduId).first()

  if (!row) throw new ApiError('Pemandu kelompok harus kader yang berstatus Pemandu (bukan Mutasi).')
}

async function validateCalonAnggota(env, ids, pemanduId, kelompokId = null) {
  if (ids.length === 0) return

  if (ids.includes(pemanduId)) throw new ApiError('Pemandu tidak dapat menjadi anggota kelompoknya sendiri.')

  const result = await env.DB.prepare(
    `
    SELECT k.id, k.status_kader,
      (SELECT g.nama FROM khos_anggota a JOIN khos_kelompok g ON g.id = a.kelompok_id
       WHERE a.kader_id = k.id AND a.tanggal_keluar IS NULL AND a.kelompok_id IS NOT ?2) AS kelompok_lain
    FROM kader k
    WHERE k.id IN (SELECT value FROM json_each(?1))
  `,
  )
    .bind(JSON.stringify(ids), kelompokId)
    .all()

  const found = new Map(result.results.map((r) => [r.id, r]))

  for (const id of ids) {
    const row = found.get(id)

    if (!row) throw new ApiError(`Kader ${id} tidak ditemukan.`)

    if (row.status_kader === 'Mutasi') throw new ApiError(`Kader ${id} berstatus Mutasi.`)

    if (row.kelompok_lain) throw new ApiError(`Kader ${id} masih anggota kelompok aktif "${row.kelompok_lain}".`, 409)
  }
}

// ==========================================
// POST /api/khos
// ==========================================

async function createKelompok(request, env, user) {
  requireAdmin(user)

  const body = await readBody(request, ['nama', 'komisariat', 'jenjang', 'pemanduId', 'tanggalMulai', 'catatan', 'anggotaIds'])

  const data = {
    nama: normalizeText(body.nama, 'Nama kelompok', 150, true),
    komisariatList: normalizeKomisariatList(body.komisariat),
    jenjang: body.jenjang === undefined || body.jenjang === null ? null : body.jenjang,
    pemanduId: normalizeText(body.pemanduId, 'Pemandu', 100, true),
    tanggalMulai: normalizeTanggal(body.tanggalMulai, 'Tanggal mulai'),
    catatan: normalizeText(body.catatan, 'Catatan', 2000),
    anggotaIds: normalizeIdList(body.anggotaIds, 'Anggota'),
  }

  if (data.jenjang !== null && !JENJANG.includes(data.jenjang)) throw new ApiError('Jenjang tidak valid.')

  await validatePemanduAktif(env, data.pemanduId)

  await validateCalonAnggota(env, data.anggotaIds, data.pemanduId)

  const id = crypto.randomUUID()

  const op = crypto.randomUUID()

  const now = new Date().toISOString()

  const n = data.anggotaIds.length

  await runBatch(env, [
    env.DB.prepare(
      `
      INSERT INTO khos_kelompok (id, nama, komisariat, jenjang, pemandu_id, tanggal_mulai, status, catatan,
        dibuat_oleh, op_id, version, created_at, updated_at)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, 'Aktif', ?7, ?8, ?9, 1, ?10, ?10
      WHERE EXISTS (SELECT 1 FROM pemandu_aktif WHERE id = ?5)
    `,
    ).bind(id, data.nama, data.komisariatList[0], data.jenjang, data.pemanduId, data.tanggalMulai, data.catatan, user.id, op, now),

    env.DB.prepare(
      `
      INSERT INTO khos_kelompok_komisariat (kelompok_id, komisariat, urutan)
      SELECT ?1, j.value, j.key FROM json_each(?2) j
      WHERE EXISTS (SELECT 1 FROM khos_kelompok WHERE id = ?1 AND op_id = ?3)
    `,
    ).bind(id, JSON.stringify(data.komisariatList), op),

    env.DB.prepare(
      `
      INSERT INTO khos_anggota (kelompok_id, kader_id, tanggal_masuk)
      SELECT ?1, k.id, ?2 FROM kader k
      WHERE k.id IN (SELECT value FROM json_each(?3))
        AND k.status_kader <> 'Mutasi'
        AND k.id <> ?4
        AND EXISTS (SELECT 1 FROM khos_kelompok WHERE id = ?1 AND op_id = ?5)
    `,
    ).bind(id, data.tanggalMulai, JSON.stringify(data.anggotaIds), data.pemanduId, op),

    env.DB.prepare(
      `
      UPDATE kader SET pemandu_id = ?2, version = version + 1, updated_at = ?3
      WHERE id IN (SELECT kader_id FROM khos_anggota WHERE kelompok_id = ?1 AND tanggal_keluar IS NULL)
        AND pemandu_id IS NOT ?2
        AND EXISTS (SELECT 1 FROM khos_kelompok WHERE id = ?1 AND op_id = ?4)
    `,
    ).bind(id, data.pemanduId, now, op),

    env.DB.prepare(
      `
      INSERT INTO audit_log (actor_user_id, entity_type, entity_id, action, before_json, after_json)
      SELECT ?1, 'khos_kelompok', id, 'CREATE', NULL, ?2 FROM khos_kelompok WHERE id = ?3 AND op_id = ?4
    `,
    ).bind(user.id, JSON.stringify({ ...data, opId: op }), id, op),

    ...assertStatements(
      env,
      `
      NOT EXISTS (SELECT 1 FROM khos_kelompok WHERE id = ?1)
      OR (
        (SELECT COUNT(*) FROM khos_anggota WHERE kelompok_id = ?1 AND tanggal_keluar IS NULL) = ?2
        AND NOT EXISTS (
          SELECT 1 FROM khos_anggota a JOIN kader k ON k.id = a.kader_id
          WHERE a.kelompok_id = ?1 AND a.tanggal_keluar IS NULL AND k.pemandu_id IS NOT ?3
        )
        AND (SELECT COUNT(*) FROM audit_log WHERE entity_type = 'khos_kelompok' AND entity_id = ?1 AND action = 'CREATE') = 1
      )
    `,
      [id, n, data.pemanduId],
    ),
  ])

  if (!(await env.DB.prepare('SELECT 1 FROM khos_kelompok WHERE id = ?').bind(id).first())) {
    throw new ApiError('Status Pemandu berubah. Muat ulang dan coba lagi.', 409)
  }

  return kelompokDetail(env, id, user, 201, 'Kelompok MK Khos dibuat.')
}

// ==========================================
// PATCH /api/khos/:id
// ==========================================

async function updateKelompok(request, env, user, id) {
  requireAdmin(user)

  const body = await readBody(request, ['version', 'nama', 'komisariat', 'jenjang', 'pemanduId', 'tanggalMulai', 'catatan'])

  const version = requireVersion(body)

  if (Object.keys(body).length < 2) throw new ApiError('Tidak ada data yang diperbarui.')

  const row = await findKelompok(env, id)

  if (!row) throw new ApiError('Kelompok tidak ditemukan.', 404)

  if (version !== Number(row.version)) throw new ApiError('Kelompok telah berubah. Muat ulang.', 409)

  if (row.status !== 'Aktif') throw new ApiError('Kelompok sudah Selesai dan tidak dapat diubah.', 409)

  const old = {
    nama: row.nama,
    komisariatList: daftarKomisariat(row),
    jenjang: row.jenjang,
    pemanduId: row.pemandu_id,
    tanggalMulai: row.tanggal_mulai,
    catatan: row.catatan,
  }

  const next = {
    nama: body.nama === undefined ? old.nama : normalizeText(body.nama, 'Nama kelompok', 150, true),
    komisariatList: body.komisariat === undefined ? old.komisariatList : normalizeKomisariatList(body.komisariat),
    jenjang: body.jenjang === undefined ? old.jenjang : body.jenjang,
    pemanduId: body.pemanduId === undefined ? old.pemanduId : normalizeText(body.pemanduId, 'Pemandu', 100, true),
    tanggalMulai: body.tanggalMulai === undefined ? old.tanggalMulai : normalizeTanggal(body.tanggalMulai, 'Tanggal mulai'),
    catatan: body.catatan === undefined ? old.catatan : normalizeText(body.catatan, 'Catatan', 2000),
  }

  if (next.jenjang !== null && !JENJANG.includes(next.jenjang)) throw new ApiError('Jenjang tidak valid.')

  const pemanduChanged = next.pemanduId !== old.pemanduId

  const komisariatChanged = JSON.stringify(next.komisariatList) !== JSON.stringify(old.komisariatList)

  // Data yang sudah berjalan: tanggal mulai tidak boleh sesudah pertemuan /
  // tanggal masuk anggota yang sudah tercatat.
  if (next.tanggalMulai !== old.tanggalMulai) {
    const awal = await env.DB.prepare(
      `SELECT MIN(t) AS t FROM (
         SELECT MIN(tanggal) AS t FROM khos_pertemuan WHERE kelompok_id = ?1
         UNION ALL SELECT MIN(tanggal_masuk) FROM khos_anggota WHERE kelompok_id = ?1
       )`,
    )
      .bind(id)
      .first()

    if (awal?.t && next.tanggalMulai > awal.t) {
      throw new ApiError(`Tanggal mulai tidak boleh sesudah ${awal.t} (pertemuan / anggota pertama yang sudah tercatat).`)
    }
  }

  if (pemanduChanged) {
    await validatePemanduAktif(env, next.pemanduId)

    const isAnggota = await env.DB.prepare(
      'SELECT 1 FROM khos_anggota WHERE kelompok_id = ? AND kader_id = ? AND tanggal_keluar IS NULL',
    )
      .bind(id, next.pemanduId)
      .first()

    if (isAnggota) throw new ApiError('Pemandu baru masih tercatat sebagai anggota kelompok ini.')
  }

  const op = crypto.randomUUID()

  const now = new Date().toISOString()

  const condition = `
    id = ?1 AND version = ?2 AND status = 'Aktif'
    AND (?3 = 0 OR (
      EXISTS (SELECT 1 FROM pemandu_aktif WHERE id = ?4)
      AND NOT EXISTS (SELECT 1 FROM khos_anggota WHERE kelompok_id = ?1 AND kader_id = ?4 AND tanggal_keluar IS NULL)
    ))
  `

  const cv = [id, version, Number(pemanduChanged), next.pemanduId]

  const statements = [
    env.DB.prepare(
      `
      INSERT INTO audit_log (actor_user_id, entity_type, entity_id, action, before_json, after_json)
      SELECT ?5, 'khos_kelompok', id, 'UPDATE', ?6, ?7 FROM khos_kelompok WHERE ${condition}
    `,
    ).bind(...cv, user.id, JSON.stringify(old), JSON.stringify({ ...next, opId: op })),

    env.DB.prepare(
      `
      UPDATE khos_kelompok
      SET nama = ?5, komisariat = ?6, jenjang = ?7, pemandu_id = ?4, tanggal_mulai = ?8, catatan = ?9,
          op_id = ?10, version = version + 1, updated_at = ?11
      WHERE ${condition}
    `,
    ).bind(...cv, next.nama, next.komisariatList[0], next.jenjang, next.tanggalMulai, next.catatan, op, now),
  ]

  if (komisariatChanged) {
    statements.push(
      env.DB.prepare(
        'DELETE FROM khos_kelompok_komisariat WHERE kelompok_id = ?1 AND EXISTS (SELECT 1 FROM khos_kelompok WHERE id = ?1 AND op_id = ?2)',
      ).bind(id, op),

      env.DB.prepare(
        `
        INSERT INTO khos_kelompok_komisariat (kelompok_id, komisariat, urutan)
        SELECT ?1, j.value, j.key FROM json_each(?2) j
        WHERE EXISTS (SELECT 1 FROM khos_kelompok WHERE id = ?1 AND op_id = ?3)
      `,
      ).bind(id, JSON.stringify(next.komisariatList), op),
    )
  }

  if (pemanduChanged) {
    // Semua anggota aktif (termasuk yang sedang Mutasi) mengikuti
    // Pemandu baru agar invariant trigger tetap terjaga.
    statements.push(
      env.DB.prepare(
        `
        UPDATE kader SET pemandu_id = ?2, version = version + 1, updated_at = ?3
        WHERE id IN (SELECT kader_id FROM khos_anggota WHERE kelompok_id = ?1 AND tanggal_keluar IS NULL)
          AND EXISTS (SELECT 1 FROM khos_kelompok WHERE id = ?1 AND op_id = ?4)
      `,
      ).bind(id, next.pemanduId, now, op),

      ...assertStatements(
        env,
        `
        NOT EXISTS (SELECT 1 FROM khos_kelompok WHERE id = ?1 AND op_id = ?2)
        OR NOT EXISTS (
          SELECT 1 FROM khos_anggota a JOIN kader k ON k.id = a.kader_id
          WHERE a.kelompok_id = ?1 AND a.tanggal_keluar IS NULL AND k.pemandu_id IS NOT ?3
        )
      `,
        [id, op, next.pemanduId],
      ),
    )
  }

  const results = await runBatch(env, statements)

  if (results[1].meta.changes !== 1) throw new ApiError('Kelompok atau status Pemandu telah berubah. Muat ulang.', 409)

  return kelompokDetail(env, id, user, 200, pemanduChanged ? 'Pemandu kelompok diganti; anggota ikut dipindahkan.' : 'Kelompok diperbarui.')
}

// ==========================================
// POST /api/khos/:id/anggota
// ==========================================

async function ubahAnggota(request, env, user, id) {
  requireAdmin(user)

  const body = await readBody(request, ['version', 'tambah', 'keluar', 'alasanKeluar', 'tanggalMasuk'])

  const version = requireVersion(body)

  const tambah = normalizeIdList(body.tambah, 'Anggota baru')

  const keluar = normalizeIdList(body.keluar, 'Anggota keluar')

  if (tambah.length === 0 && keluar.length === 0) throw new ApiError('Tidak ada perubahan anggota.')

  if (tambah.some((kaderId) => keluar.includes(kaderId))) throw new ApiError('Kader tidak boleh ditambah dan dikeluarkan sekaligus.')

  const alasanKeluar = normalizeText(body.alasanKeluar, 'Alasan keluar', 500, keluar.length > 0)

  const row = await findKelompok(env, id)

  if (!row) throw new ApiError('Kelompok tidak ditemukan.', 404)

  if (version !== Number(row.version)) throw new ApiError('Kelompok telah berubah. Muat ulang.', 409)

  if (row.status !== 'Aktif') throw new ApiError('Kelompok sudah Selesai dan tidak dapat diubah.', 409)

  await validateCalonAnggota(env, tambah, row.pemandu_id, id)

  if (keluar.length > 0) {
    const aktif = await env.DB.prepare(
      `SELECT kader_id FROM khos_anggota WHERE kelompok_id = ? AND tanggal_keluar IS NULL AND kader_id IN (SELECT value FROM json_each(?))`,
    )
      .bind(id, JSON.stringify(keluar))
      .all()

    if (aktif.results.length !== keluar.length) throw new ApiError('Sebagian kader yang dikeluarkan bukan anggota aktif kelompok ini.')
  }

  const already = await env.DB.prepare(
    `SELECT kader_id FROM khos_anggota WHERE kelompok_id = ? AND tanggal_keluar IS NULL AND kader_id IN (SELECT value FROM json_each(?))`,
  )
    .bind(id, JSON.stringify(tambah))
    .all()

  if (already.results.length > 0) throw new ApiError('Sebagian kader sudah menjadi anggota aktif kelompok ini.')

  const op = crypto.randomUUID()

  const now = new Date().toISOString()

  const today = todayWib()

  // Data yang sudah berjalan: anggota baru boleh diberi tanggal masuk lampau
  // (>= tanggal mulai kelompok, <= hari ini). Default: hari ini.
  const tanggalMasuk =
    body.tanggalMasuk === undefined || body.tanggalMasuk === null ? today : normalizeTanggal(body.tanggalMasuk, 'Tanggal masuk')

  if (tanggalMasuk > today) throw new ApiError('Tanggal masuk tidak boleh di masa depan.')

  if (tanggalMasuk < row.tanggal_mulai) throw new ApiError('Tanggal masuk tidak boleh sebelum tanggal mulai kelompok.')

  const opExists = 'EXISTS (SELECT 1 FROM khos_kelompok WHERE id = ?1 AND op_id = ?2)'

  await runBatch(env, [
    env.DB.prepare(
      `
      INSERT INTO audit_log (actor_user_id, entity_type, entity_id, action, before_json, after_json)
      SELECT ?3, 'khos_kelompok', id, 'ANGGOTA', NULL, ?4 FROM khos_kelompok
      WHERE id = ?1 AND version = ?2 AND status = 'Aktif'
    `,
    ).bind(id, version, user.id, JSON.stringify({ tambah, keluar, alasanKeluar, opId: op })),

    env.DB.prepare(
      `UPDATE khos_kelompok SET op_id = ?3, version = version + 1, updated_at = ?4 WHERE id = ?1 AND version = ?2 AND status = 'Aktif'`,
    ).bind(id, version, op, now),

    // Keluar: akhiri keanggotaan, lalu lepas dari Pemandu (kecuali kader Mutasi: riwayat dipertahankan).
    env.DB.prepare(
      `
      UPDATE khos_anggota SET tanggal_keluar = ?3, alasan_keluar = ?4
      WHERE kelompok_id = ?1 AND tanggal_keluar IS NULL AND kader_id IN (SELECT value FROM json_each(?5)) AND ${opExists}
    `,
    ).bind(id, op, today, alasanKeluar, JSON.stringify(keluar)),

    env.DB.prepare(
      `
      UPDATE kader SET pemandu_id = NULL, version = version + 1, updated_at = ?3
      WHERE id IN (SELECT value FROM json_each(?4))
        AND status_kader <> 'Mutasi'
        AND pemandu_id = (SELECT pemandu_id FROM khos_kelompok WHERE id = ?1)
        AND ${opExists}
    `,
    ).bind(id, op, now, JSON.stringify(keluar)),

    // Tambah: anggota baru (atau bergabung kembali), lalu set Pemandu.
    env.DB.prepare(
      `
      INSERT INTO khos_anggota (kelompok_id, kader_id, tanggal_masuk)
      SELECT ?1, k.id, ?3 FROM kader k
      WHERE k.id IN (SELECT value FROM json_each(?4))
        AND k.status_kader <> 'Mutasi'
        AND k.id <> (SELECT pemandu_id FROM khos_kelompok WHERE id = ?1)
        AND ${opExists}
      ON CONFLICT (kelompok_id, kader_id) DO UPDATE
        SET tanggal_masuk = excluded.tanggal_masuk, tanggal_keluar = NULL, alasan_keluar = NULL
    `,
    ).bind(id, op, tanggalMasuk, JSON.stringify(tambah)),

    env.DB.prepare(
      `
      UPDATE kader SET pemandu_id = (SELECT pemandu_id FROM khos_kelompok WHERE id = ?1), version = version + 1, updated_at = ?3
      WHERE id IN (SELECT value FROM json_each(?4))
        AND pemandu_id IS NOT (SELECT pemandu_id FROM khos_kelompok WHERE id = ?1)
        AND ${opExists}
    `,
    ).bind(id, op, now, JSON.stringify(tambah)),

    ...assertStatements(
      env,
      `
      NOT EXISTS (SELECT 1 FROM khos_kelompok WHERE id = ?1 AND op_id = ?2)
      OR (
        (SELECT COUNT(*) FROM khos_anggota WHERE kelompok_id = ?1 AND tanggal_keluar IS NULL
           AND kader_id IN (SELECT value FROM json_each(?3))) = json_array_length(?3)
        AND NOT EXISTS (SELECT 1 FROM khos_anggota WHERE kelompok_id = ?1 AND tanggal_keluar IS NULL
           AND kader_id IN (SELECT value FROM json_each(?4)))
        AND NOT EXISTS (
          SELECT 1 FROM khos_anggota a JOIN kader k ON k.id = a.kader_id JOIN khos_kelompok g ON g.id = a.kelompok_id
          WHERE a.kelompok_id = ?1 AND a.tanggal_keluar IS NULL AND k.pemandu_id IS NOT g.pemandu_id
        )
      )
    `,
      [id, op, JSON.stringify(tambah), JSON.stringify(keluar)],
    ),
  ])

  const after = await env.DB.prepare('SELECT op_id FROM khos_kelompok WHERE id = ?').bind(id).first()

  if (after?.op_id !== op) throw new ApiError('Kelompok telah berubah. Muat ulang.', 409)

  return kelompokDetail(env, id, user, 200, 'Anggota kelompok diperbarui.')
}

// ==========================================
// POST /api/khos/:id/selesai
// ==========================================

async function selesaiKelompok(request, env, user, id) {
  requireAdmin(user)

  const body = await readBody(request, ['version', 'alasan', 'tanggalSelesai'])

  const version = requireVersion(body)

  const alasan = normalizeText(body.alasan, 'Alasan selesai', 1000, true)

  const tanggalSelesai = body.tanggalSelesai === undefined ? todayWib() : normalizeTanggal(body.tanggalSelesai, 'Tanggal selesai')

  const row = await findKelompok(env, id)

  if (!row) throw new ApiError('Kelompok tidak ditemukan.', 404)

  if (version !== Number(row.version)) throw new ApiError('Kelompok telah berubah. Muat ulang.', 409)

  if (row.status !== 'Aktif') throw new ApiError('Kelompok sudah Selesai.', 409)

  if (tanggalSelesai < row.tanggal_mulai) throw new ApiError('Tanggal selesai tidak boleh sebelum tanggal mulai.')

  const op = crypto.randomUUID()

  const now = new Date().toISOString()

  const opExists = 'EXISTS (SELECT 1 FROM khos_kelompok WHERE id = ?1 AND op_id = ?2)'

  await runBatch(env, [
    env.DB.prepare(
      `
      INSERT INTO audit_log (actor_user_id, entity_type, entity_id, action, before_json, after_json)
      SELECT ?3, 'khos_kelompok', id, 'SELESAI',
        json_object('status', status, 'version', version,
          'anggotaAktif', (SELECT json_group_array(kader_id) FROM khos_anggota WHERE kelompok_id = ?1 AND tanggal_keluar IS NULL)),
        ?4
      FROM khos_kelompok WHERE id = ?1 AND version = ?2 AND status = 'Aktif'
    `,
    ).bind(id, version, user.id, JSON.stringify({ status: 'Selesai', alasan, tanggalSelesai, opId: op })),

    env.DB.prepare(
      `UPDATE khos_kelompok SET op_id = ?3, version = version + 1, updated_at = ?4 WHERE id = ?1 AND version = ?2 AND status = 'Aktif'`,
    ).bind(id, version, op, now),

    env.DB.prepare(
      `
      UPDATE khos_anggota SET tanggal_keluar = ?3, alasan_keluar = ?4
      WHERE kelompok_id = ?1 AND tanggal_keluar IS NULL AND ${opExists}
    `,
    ).bind(id, op, tanggalSelesai, `Kelompok selesai: ${alasan}`),

    // Lepas anggota dari Pemandu (kader Mutasi: relasi historis dipertahankan).
    env.DB.prepare(
      `
      UPDATE kader SET pemandu_id = NULL, version = version + 1, updated_at = ?3
      WHERE id IN (SELECT kader_id FROM khos_anggota WHERE kelompok_id = ?1)
        AND status_kader <> 'Mutasi'
        AND pemandu_id = (SELECT pemandu_id FROM khos_kelompok WHERE id = ?1)
        AND NOT EXISTS (SELECT 1 FROM khos_anggota a2 WHERE a2.kader_id = kader.id AND a2.tanggal_keluar IS NULL)
        AND ${opExists}
    `,
    ).bind(id, op, now),

    env.DB.prepare(
      `UPDATE khos_kelompok SET status = 'Selesai', tanggal_selesai = ?3, alasan_selesai = ?4 WHERE id = ?1 AND op_id = ?2`,
    ).bind(id, op, tanggalSelesai, alasan),

    ...assertStatements(
      env,
      `
      NOT EXISTS (SELECT 1 FROM khos_kelompok WHERE id = ?1 AND op_id = ?2)
      OR (
        EXISTS (SELECT 1 FROM khos_kelompok WHERE id = ?1 AND op_id = ?2 AND status = 'Selesai')
        AND NOT EXISTS (SELECT 1 FROM khos_anggota WHERE kelompok_id = ?1 AND tanggal_keluar IS NULL)
      )
    `,
      [id, op],
    ),
  ])

  const after = await env.DB.prepare('SELECT op_id FROM khos_kelompok WHERE id = ?').bind(id).first()

  if (after?.op_id !== op) throw new ApiError('Kelompok telah berubah. Muat ulang.', 409)

  return kelompokDetail(env, id, user, 200, 'Kelompok ditandai Selesai.')
}

// ==========================================
// PERTEMUAN
// ==========================================

async function resolveMateri(env, body, current = null) {
  let materiId = current?.materiId ?? null

  let materiLainnya = current?.materiLainnya ?? null

  if (body.materiId !== undefined && body.materiLainnya !== undefined && body.materiId && body.materiLainnya) {
    throw new ApiError('Pilih salah satu: materi dari daftar atau materi lainnya.')
  }

  if (body.materiId !== undefined) {
    materiId = normalizeText(body.materiId, 'Materi', 100)

    if (materiId) materiLainnya = null
  }

  if (body.materiLainnya !== undefined) {
    materiLainnya = normalizeText(body.materiLainnya, 'Materi lainnya', 200)

    if (materiLainnya) materiId = null
  }

  if (!materiId && !materiLainnya) throw new ApiError('Materi wajib diisi (pilih dari daftar atau isi materi lainnya).')

  if (materiId && materiId !== current?.materiId) {
    const m = await env.DB.prepare('SELECT is_active FROM materi_mk WHERE id = ?').bind(materiId).first()

    if (!m) throw new ApiError('Materi tidak ditemukan.')

    if (Number(m.is_active) !== 1) throw new ApiError('Materi sudah tidak aktif.')
  }

  return { materiId, materiLainnya }
}

function validateTanggalPertemuan(tanggal, kelompok) {
  if (tanggal > todayWib()) throw new ApiError('Tanggal pertemuan tidak boleh di masa depan.')

  if (tanggal < kelompok.tanggal_mulai) throw new ApiError('Tanggal pertemuan tidak boleh sebelum tanggal mulai kelompok.')
}

// Anggota wajib absen = anggota aktif (bukan Mutasi) yang SUDAH masuk pada
// tanggal pertemuan (pertemuan lampau tidak menuntut anggota yang bergabung kemudian).
async function anggotaWajibAbsen(env, kelompokId, tanggal) {
  const result = await env.DB.prepare(
    `
    SELECT a.kader_id FROM khos_anggota a JOIN kader k ON k.id = a.kader_id
    WHERE a.kelompok_id = ? AND a.tanggal_keluar IS NULL AND k.status_kader <> 'Mutasi' AND a.tanggal_masuk <= ?
  `,
  )
    .bind(kelompokId, tanggal)
    .all()

  return result.results.map((r) => r.kader_id)
}

async function createPertemuan(request, env, user, kelompokId) {
  const body = await readBody(request, ['tanggal', 'materiId', 'materiLainnya', 'metode', 'catatan', 'absensi'])

  const row = await findKelompok(env, kelompokId)

  if (!row) throw new ApiError('Kelompok tidak ditemukan.', 404)

  if (!canRecord(user)) throw new ApiError('Akun Anda tidak dapat mencatat pertemuan.', 403)

  if (row.status !== 'Aktif') throw new ApiError('Kelompok sudah Selesai dan tidak dapat diubah.', 409)

  const tanggal = normalizeTanggal(body.tanggal, 'Tanggal pertemuan')

  validateTanggalPertemuan(tanggal, row)

  const { materiId, materiLainnya } = await resolveMateri(env, body)

  if (!METODE.includes(body.metode)) throw new ApiError('Metode harus Offline atau Online.')

  const catatan = normalizeText(body.catatan, 'Catatan', 3000)

  const absensi = normalizeAbsensi(body.absensi)

  const wajib = await anggotaWajibAbsen(env, kelompokId, tanggal)

  const keys = Object.keys(absensi)

  const missing = wajib.filter((k) => !(k in absensi))

  const extra = keys.filter((k) => !wajib.includes(k))

  if (missing.length || extra.length) {
    throw new ApiError(
      `Absensi harus mencakup tepat semua anggota yang sudah masuk pada tanggal itu (${wajib.length}). ${missing.length ? `Belum diisi: ${missing.length}. ` : ''}${extra.length ? `Bukan anggota pada tanggal itu: ${extra.length}.` : ''}`.trim(),
    )
  }

  const id = crypto.randomUUID()

  const op = crypto.randomUUID()

  const now = new Date().toISOString()

  const scope = recordScope(user)

  await runBatch(env, [
    env.DB.prepare(
      `
      INSERT INTO khos_pertemuan (id, kelompok_id, tanggal, materi_id, materi_lainnya, metode, catatan, dicatat_oleh,
        op_id, version, created_at, updated_at)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 1, ?10, ?10
      FROM khos_kelompok g
      WHERE g.id = ?2 AND g.status = 'Aktif' AND ${RECORD_SCOPE_SQL('?11', '?12')}
    `,
    ).bind(id, kelompokId, tanggal, materiId, materiLainnya, body.metode, catatan, user.id, op, now, scope.admin, scope.komisariat),

    env.DB.prepare(
      `
      INSERT INTO khos_absensi (pertemuan_id, kader_id, status)
      SELECT ?1, a.kader_id, (SELECT value FROM json_each(?3) WHERE key = a.kader_id)
      FROM khos_anggota a JOIN kader k ON k.id = a.kader_id
      WHERE a.kelompok_id = ?2 AND a.tanggal_keluar IS NULL AND k.status_kader <> 'Mutasi' AND a.tanggal_masuk <= ?5
        AND EXISTS (SELECT 1 FROM khos_pertemuan WHERE id = ?1 AND op_id = ?4)
    `,
    ).bind(id, kelompokId, JSON.stringify(absensi), op, tanggal),

    env.DB.prepare(
      `
      INSERT INTO audit_log (actor_user_id, entity_type, entity_id, action, before_json, after_json)
      SELECT ?1, 'khos_pertemuan', id, 'CREATE', NULL, ?2 FROM khos_pertemuan WHERE id = ?3 AND op_id = ?4
    `,
    ).bind(user.id, JSON.stringify({ kelompokId, tanggal, materiId, materiLainnya, metode: body.metode, catatan, absensi, opId: op }), id, op),

    ...assertStatements(
      env,
      `
      NOT EXISTS (SELECT 1 FROM khos_pertemuan WHERE id = ?1)
      OR (
        (SELECT COUNT(*) FROM khos_absensi WHERE pertemuan_id = ?1) = ?2
        AND (SELECT COUNT(*) FROM audit_log WHERE entity_type = 'khos_pertemuan' AND entity_id = ?1) = 1
      )
    `,
      [id, keys.length],
    ),
  ])

  if (!(await env.DB.prepare('SELECT 1 FROM khos_pertemuan WHERE id = ?').bind(id).first())) {
    throw new ApiError('Kelompok telah berubah. Muat ulang dan coba lagi.', 409)
  }

  return kelompokDetail(env, kelompokId, user, 201, 'Pertemuan dicatat.')
}

async function updatePertemuan(request, env, user, id) {
  const body = await readBody(request, ['version', 'tanggal', 'materiId', 'materiLainnya', 'metode', 'catatan', 'absensi'])

  const version = requireVersion(body)

  if (Object.keys(body).length < 2) throw new ApiError('Tidak ada data yang diperbarui.')

  const p = await env.DB.prepare('SELECT * FROM khos_pertemuan WHERE id = ?').bind(id).first()

  if (!p) throw new ApiError('Pertemuan tidak ditemukan.', 404)

  const row = await findKelompok(env, p.kelompok_id)

  if (!canRecord(user)) throw new ApiError('Akun Anda tidak dapat mengubah pertemuan.', 403)

  if (row.status !== 'Aktif') throw new ApiError('Kelompok sudah Selesai dan tidak dapat diubah.', 409)

  if (version !== Number(p.version)) throw new ApiError('Pertemuan telah berubah. Muat ulang.', 409)

  const tanggal = body.tanggal === undefined ? p.tanggal : normalizeTanggal(body.tanggal, 'Tanggal pertemuan')

  if (body.tanggal !== undefined) validateTanggalPertemuan(tanggal, row)

  const { materiId, materiLainnya } = await resolveMateri(env, body, { materiId: p.materi_id, materiLainnya: p.materi_lainnya })

  const metode = body.metode === undefined ? p.metode : body.metode

  if (!METODE.includes(metode)) throw new ApiError('Metode harus Offline atau Online.')

  const catatan = body.catatan === undefined ? p.catatan : normalizeText(body.catatan, 'Catatan', 3000)

  let absensi = null

  if (body.absensi !== undefined) {
    absensi = normalizeAbsensi(body.absensi)

    const existing = await env.DB.prepare('SELECT kader_id FROM khos_absensi WHERE pertemuan_id = ?').bind(id).all()

    const ids = new Set(existing.results.map((r) => r.kader_id))

    const invalid = Object.keys(absensi).filter((k) => !ids.has(k))

    if (invalid.length) throw new ApiError('Absensi hanya dapat diubah untuk kader yang tercatat pada pertemuan ini.')
  }

  const op = crypto.randomUUID()

  const now = new Date().toISOString()

  const scope = recordScope(user)

  const condition = `
    p.id = ?1 AND p.version = ?2
    AND EXISTS (SELECT 1 FROM khos_kelompok g WHERE g.id = p.kelompok_id AND g.status = 'Aktif' AND ${RECORD_SCOPE_SQL('?3', '?4')})
  `

  const cv = [id, version, scope.admin, scope.komisariat]

  const statements = [
    env.DB.prepare(
      `
      INSERT INTO audit_log (actor_user_id, entity_type, entity_id, action, before_json, after_json)
      SELECT ?5, 'khos_pertemuan', p.id, 'UPDATE',
        json_object('tanggal', p.tanggal, 'materiId', p.materi_id, 'materiLainnya', p.materi_lainnya, 'metode', p.metode,
          'catatan', p.catatan, 'absensi', (SELECT json_group_object(kader_id, status) FROM khos_absensi WHERE pertemuan_id = p.id)),
        ?6
      FROM khos_pertemuan p WHERE ${condition}
    `,
    ).bind(...cv, user.id, JSON.stringify({ tanggal, materiId, materiLainnya, metode, catatan, absensi, opId: op })),

    env.DB.prepare(
      `
      UPDATE khos_pertemuan AS p
      SET tanggal = ?5, materi_id = ?6, materi_lainnya = ?7, metode = ?8, catatan = ?9,
          op_id = ?10, version = version + 1, updated_at = ?11
      WHERE ${condition}
    `,
    ).bind(...cv, tanggal, materiId, materiLainnya, metode, catatan, op, now),
  ]

  if (absensi) {
    statements.push(
      env.DB.prepare(
        `
        UPDATE khos_absensi
        SET status = (SELECT value FROM json_each(?3) WHERE key = khos_absensi.kader_id)
        WHERE pertemuan_id = ?1
          AND kader_id IN (SELECT key FROM json_each(?3))
          AND EXISTS (SELECT 1 FROM khos_pertemuan WHERE id = ?1 AND op_id = ?2)
      `,
      ).bind(id, op, JSON.stringify(absensi)),
    )
  }

  const results = await runBatch(env, statements)

  if (results[1].meta.changes !== 1) throw new ApiError('Pertemuan telah berubah. Muat ulang.', 409)

  return kelompokDetail(env, p.kelompok_id, user, 200, 'Pertemuan diperbarui.')
}

// ==========================================
// PERKEMBANGAN
// ==========================================

async function createPerkembangan(request, env, user, kelompokId) {
  const body = await readBody(request, ['kaderId', 'tanggal', 'catatan'])

  const row = await findKelompok(env, kelompokId)

  if (!row) throw new ApiError('Kelompok tidak ditemukan.', 404)

  if (!canRecord(user)) throw new ApiError('Akun Anda tidak dapat mencatat perkembangan.', 403)

  if (row.status !== 'Aktif') throw new ApiError('Kelompok sudah Selesai dan tidak dapat diubah.', 409)

  const kaderId = normalizeText(body.kaderId, 'Kader', 100, true)

  const tanggal = normalizeTanggal(body.tanggal)

  if (tanggal > todayWib()) throw new ApiError('Tanggal tidak boleh di masa depan.')

  const catatan = normalizeText(body.catatan, 'Catatan perkembangan', 5000, true)

  const anggota = await env.DB.prepare(
    'SELECT 1 FROM khos_anggota WHERE kelompok_id = ? AND kader_id = ? AND tanggal_keluar IS NULL',
  )
    .bind(kelompokId, kaderId)
    .first()

  if (!anggota) throw new ApiError('Kader bukan anggota aktif kelompok ini.')

  const id = crypto.randomUUID()

  const now = new Date().toISOString()

  const scope = recordScope(user)

  await runBatch(env, [
    env.DB.prepare(
      `
      INSERT INTO khos_perkembangan (id, kelompok_id, kader_id, tanggal, catatan, dicatat_oleh, version, created_at, updated_at)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, 1, ?7, ?7
      FROM khos_kelompok g
      WHERE g.id = ?2 AND g.status = 'Aktif' AND ${RECORD_SCOPE_SQL('?8', '?9')}
        AND EXISTS (SELECT 1 FROM khos_anggota a WHERE a.kelompok_id = ?2 AND a.kader_id = ?3 AND a.tanggal_keluar IS NULL)
    `,
    ).bind(id, kelompokId, kaderId, tanggal, catatan, user.id, now, scope.admin, scope.komisariat),

    env.DB.prepare(
      `
      INSERT INTO audit_log (actor_user_id, entity_type, entity_id, action, before_json, after_json)
      SELECT ?1, 'khos_perkembangan', id, 'CREATE', NULL, json_object('kelompokId', kelompok_id, 'kaderId', kader_id, 'tanggal', tanggal)
      FROM khos_perkembangan WHERE id = ?2
    `,
    ).bind(user.id, id),
  ])

  if (!(await env.DB.prepare('SELECT 1 FROM khos_perkembangan WHERE id = ?').bind(id).first())) {
    throw new ApiError('Kelompok atau keanggotaan telah berubah. Muat ulang.', 409)
  }

  return kelompokDetail(env, kelompokId, user, 201, 'Catatan perkembangan disimpan.')
}

async function updatePerkembangan(request, env, user, id) {
  const body = await readBody(request, ['version', 'tanggal', 'catatan'])

  const version = requireVersion(body)

  if (Object.keys(body).length < 2) throw new ApiError('Tidak ada data yang diperbarui.')

  const e = await env.DB.prepare('SELECT * FROM khos_perkembangan WHERE id = ?').bind(id).first()

  if (!e) throw new ApiError('Catatan perkembangan tidak ditemukan.', 404)

  const row = await findKelompok(env, e.kelompok_id)

  if (!canRecord(user)) throw new ApiError('Catatan perkembangan tidak ditemukan.', 404)

  if (row.status !== 'Aktif') throw new ApiError('Kelompok sudah Selesai dan tidak dapat diubah.', 409)

  if (version !== Number(e.version)) throw new ApiError('Catatan telah berubah. Muat ulang.', 409)

  const tanggal = body.tanggal === undefined ? e.tanggal : normalizeTanggal(body.tanggal)

  if (tanggal > todayWib()) throw new ApiError('Tanggal tidak boleh di masa depan.')

  const catatan = body.catatan === undefined ? e.catatan : normalizeText(body.catatan, 'Catatan perkembangan', 5000, true)

  const scope = recordScope(user)

  const condition = `
    e.id = ?1 AND e.version = ?2
    AND EXISTS (SELECT 1 FROM khos_kelompok g WHERE g.id = e.kelompok_id AND g.status = 'Aktif' AND ${RECORD_SCOPE_SQL('?3', '?4')})
  `

  const cv = [id, version, scope.admin, scope.komisariat]

  const results = await runBatch(env, [
    env.DB.prepare(
      `
      INSERT INTO audit_log (actor_user_id, entity_type, entity_id, action, before_json, after_json)
      SELECT ?5, 'khos_perkembangan', e.id, 'UPDATE', json_object('tanggal', e.tanggal, 'version', e.version),
        json_object('tanggal', ?6, 'version', e.version + 1)
      FROM khos_perkembangan e WHERE ${condition}
    `,
    ).bind(...cv, user.id, tanggal),

    env.DB.prepare(
      `
      UPDATE khos_perkembangan AS e SET tanggal = ?5, catatan = ?6, version = version + 1, updated_at = ?7
      WHERE ${condition}
    `,
    ).bind(...cv, tanggal, catatan, new Date().toISOString()),
  ])

  if (results[1].meta.changes !== 1) throw new ApiError('Catatan telah berubah. Muat ulang.', 409)

  return kelompokDetail(env, e.kelompok_id, user, 200, 'Catatan perkembangan diperbarui.')
}

// ==========================================
// GET /api/kader/:id/riwayat-mk
// ==========================================

async function riwayatKader(env, user, kaderId) {
  const kader = await env.DB.prepare('SELECT id, nama, komisariat, jenjang, status_kader, pemandu_id FROM kader WHERE id = ?')
    .bind(kaderId)
    .first()

  if (!kader) throw new ApiError('Kader tidak ditemukan.', 404)

  const [kelompok, perkembangan, klasikal] = await env.DB.batch([
    env.DB.prepare(
      `
      SELECT a.*, g.nama AS kelompok_nama, g.komisariat AS kelompok_komisariat, g.status AS kelompok_status,
        (SELECT group_concat(komisariat, ', ') FROM (
          SELECT komisariat FROM khos_kelompok_komisariat WHERE kelompok_id = g.id ORDER BY urutan, komisariat
        )) AS kelompok_komisariat_list,
        g.pemandu_id, pk.nama AS pemandu_nama,
        (SELECT COUNT(*) FROM khos_absensi s JOIN khos_pertemuan p ON p.id = s.pertemuan_id WHERE p.kelompok_id = a.kelompok_id AND s.kader_id = a.kader_id) AS total,
        (SELECT COUNT(*) FROM khos_absensi s JOIN khos_pertemuan p ON p.id = s.pertemuan_id WHERE p.kelompok_id = a.kelompok_id AND s.kader_id = a.kader_id AND s.status = 'Hadir') AS hadir,
        (SELECT COUNT(*) FROM khos_absensi s JOIN khos_pertemuan p ON p.id = s.pertemuan_id WHERE p.kelompok_id = a.kelompok_id AND s.kader_id = a.kader_id AND s.status = 'Izin') AS izin,
        (SELECT COUNT(*) FROM khos_absensi s JOIN khos_pertemuan p ON p.id = s.pertemuan_id WHERE p.kelompok_id = a.kelompok_id AND s.kader_id = a.kader_id AND s.status = 'Sakit') AS sakit,
        (SELECT COUNT(*) FROM khos_absensi s JOIN khos_pertemuan p ON p.id = s.pertemuan_id WHERE p.kelompok_id = a.kelompok_id AND s.kader_id = a.kader_id AND s.status = 'Alpa') AS alpa
      FROM khos_anggota a
      JOIN khos_kelompok g ON g.id = a.kelompok_id
      LEFT JOIN kader pk ON pk.id = g.pemandu_id
      WHERE a.kader_id = ?
      ORDER BY a.tanggal_masuk DESC
    `,
    ).bind(kaderId),

    env.DB.prepare(
      `
      SELECT e.id, e.kelompok_id, g.nama AS kelompok_nama, e.tanggal, e.catatan, u.nama_akun AS dicatat_oleh
      FROM khos_perkembangan e
      JOIN khos_kelompok g ON g.id = e.kelompok_id
      LEFT JOIN users u ON u.id = e.dicatat_oleh
      WHERE e.kader_id = ?
      ORDER BY e.tanggal DESC, e.created_at DESC
    `,
    ).bind(kaderId),

    env.DB.prepare(
      `
      SELECT p.id, p.kode, p.nama_kegiatan, p.materi, p.tanggal, p.komisariat, p.status, ps.hadir
      FROM pengajuan_mk_peserta ps
      JOIN pengajuan_mk p ON p.id = ps.pengajuan_id
      WHERE ps.kader_id = ? AND p.status IN ('Disetujui', 'Selesai')
      ORDER BY p.tanggal DESC
    `,
    ).bind(kaderId),
  ])

  return json({
    success: true,
    data: {
      kader: {
        id: kader.id,
        nama: kader.nama,
        komisariat: kader.komisariat,
        jenjang: kader.jenjang,
        statusKader: kader.status_kader,
        pemanduId: kader.pemandu_id,
      },

      khos: kelompok.results.map((k) => ({
        kelompokId: k.kelompok_id,
        nama: k.kelompok_nama,
        komisariat: k.kelompok_komisariat_list || k.kelompok_komisariat,
        statusKelompok: k.kelompok_status,
        pemandu: { kaderId: k.pemandu_id, nama: k.pemandu_nama ?? null },
        aktif: k.tanggal_keluar === null,
        tanggalMasuk: k.tanggal_masuk,
        tanggalKeluar: k.tanggal_keluar,
        alasanKeluar: k.alasan_keluar,
        kehadiran: {
          totalPertemuan: Number(k.total),
          hadir: Number(k.hadir),
          izin: Number(k.izin),
          sakit: Number(k.sakit),
          alpa: Number(k.alpa),
        },
      })),

      perkembangan: perkembangan.results.map((e) => ({
        id: e.id,
        kelompokId: e.kelompok_id,
        kelompok: e.kelompok_nama,
        tanggal: e.tanggal,
        catatan: e.catatan,
        dicatatOleh: e.dicatat_oleh ?? null,
      })),

      klasikal: klasikal.results.map((p) => ({
        pengajuanId: p.id,
        kode: p.kode,
        namaKegiatan: p.nama_kegiatan,
        materi: p.materi,
        tanggal: p.tanggal,
        komisariat: p.komisariat,
        status: p.status,
        hadir: p.hadir === null ? null : Number(p.hadir) === 1,
      })),
    },
  })
}

// ==========================================
// ROUTER
// ==========================================

export async function handleKhosRoutes(request, env, user) {
  const url = new URL(request.url)

  const path = url.pathname

  const method = request.method

  const routes = [
    ['materiList', /^\/api\/materi-mk$/],
    ['materiItem', /^\/api\/materi-mk\/([^/]+)$/],
    ['khosList', /^\/api\/khos$/],
    ['khosItem', /^\/api\/khos\/([^/]+)$/],
    ['khosAction', /^\/api\/khos\/([^/]+)\/(anggota|selesai|pertemuan|perkembangan)$/],
    ['pertemuanItem', /^\/api\/khos-pertemuan\/([^/]+)$/],
    ['perkembanganItem', /^\/api\/khos-perkembangan\/([^/]+)$/],
    ['riwayat', /^\/api\/kader\/([^/]+)\/riwayat-mk$/],
  ]

  let route = null

  let match = null

  for (const [name, pattern] of routes) {
    match = path.match(pattern)

    if (match) {
      route = name
      break
    }
  }

  if (!route) return null

  if (!user || Number(user.is_active) !== 1) {
    return json({ error: 'Unauthorized', message: 'Pengguna belum terautentikasi.' }, 401)
  }

  try {
    if (!VALID_ROLES.includes(user.role)) throw new ApiError('Role pengguna tidak valid.', 403)

    const id = match[1] ? decodeURIComponent(match[1]) : null

    if (id !== null && (!id.trim() || id.length > 100 || id.includes('/'))) throw new ApiError('ID tidak valid.')

    const isWrite = method === 'POST' || method === 'PATCH'

    if (isWrite) {
      const origin = request.headers.get('Origin')

      if (origin && origin !== url.origin) throw new ApiError('Origin tidak diizinkan.', 403)
    }

    if (route === 'materiList') {
      if (method === 'GET') return await listMateri(url, env)
      if (method === 'POST') return await createMateri(request, env, user)
    }

    if (route === 'materiItem' && method === 'PATCH') return await updateMateri(request, env, user, id)

    if (route === 'khosList') {
      if (method === 'GET') return await listKelompok(url, env)
      if (method === 'POST') return await createKelompok(request, env, user)
    }

    if (route === 'khosItem') {
      if (method === 'GET') return await kelompokDetail(env, id, user)
      if (method === 'PATCH') return await updateKelompok(request, env, user, id)
    }

    if (route === 'khosAction' && method === 'POST') {
      const action = match[2]

      if (action === 'anggota') return await ubahAnggota(request, env, user, id)
      if (action === 'selesai') return await selesaiKelompok(request, env, user, id)
      if (action === 'pertemuan') return await createPertemuan(request, env, user, id)
      return await createPerkembangan(request, env, user, id)
    }

    if (route === 'pertemuanItem' && method === 'PATCH') return await updatePertemuan(request, env, user, id)

    if (route === 'perkembanganItem' && method === 'PATCH') return await updatePerkembangan(request, env, user, id)

    if (route === 'riwayat' && method === 'GET') return await riwayatKader(env, user, id)

    throw new ApiError('Metode tidak tersedia pada endpoint ini.', 405)
  } catch (error) {
    if (error instanceof ApiError) {
      return json({ error: ERROR_NAMES[error.status] || 'Request Error', message: error.message }, error.status)
    }

    if (error instanceof URIError) {
      return json({ error: 'Bad Request', message: 'Format URL tidak valid.' }, 400)
    }

    throw error
  }
}
