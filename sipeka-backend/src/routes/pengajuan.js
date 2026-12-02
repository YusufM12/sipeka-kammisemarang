/**
 * ==========================================
 * SIPEKA - PENGAJUAN MK KLASIKAL API
 * Version 1.0 (Tahap 2E)
 * ==========================================
 *
 * GET   /api/pengajuan-mk
 * GET   /api/pengajuan-mk/:id
 * POST  /api/pengajuan-mk
 * PATCH /api/pengajuan-mk/:id
 * POST  /api/pengajuan-mk/:id/proses    (Admin)
 * POST  /api/pengajuan-mk/:id/batal
 * POST  /api/pengajuan-mk/:id/selesai
 *
 * Keputusan Product Owner:
 * - Hanya MK Klasikal.
 * - Komisariat melekat pada akun Member. Revisi Tahap 4:
 *   Member MELIHAT pengajuan semua komisariat, tetapi hanya
 *   mengajukan, mengedit, membatalkan & mengabsen milik
 *   komisariatnya sendiri.
 *   Admin & Super Admin melihat semua.
 * - Pemateri: kader Pemandu operasional (pemandu_aktif),
 *   ATAU usulan pembicara bebas yang dinilai Admin.
 * - Diajukan -> Disetujui / Perlu Revisi / Ditolak.
 *   Perlu Revisi -> (diedit pengaju) -> Diajukan.
 *   Disetujui -> Selesai (dengan kehadiran peserta).
 *   Pengaju/Admin dapat membatalkan sebelum Selesai.
 *
 * Membutuhkan migration 0005_pengajuan_mk.sql
 * (dan 0003 untuk tabel _sipeka_assert).
 *
 * ATOMICITY: pola 2A/2C. Statement audit & tulis memakai
 * kondisi WHERE identik; data turunan (peserta) terikat
 * pada op_id operasi; assertion memaksa rollback bila
 * terjadi kondisi sebagian. Trigger 0005 menjaga transisi
 * status dan status akhir.
 */

// ==========================================
// CONFIGURATION
// ==========================================

const VALID_ROLES = ['super_admin', 'admin', 'member']

const PROCESS_ROLES = ['super_admin', 'admin']

const MAX_BODY_SIZE = 32768

const MAX_PESERTA = 300

const EDITABLE_FIELDS = [
  'namaKegiatan',
  'materi',
  'tanggal',
  'waktu',
  'tempat',
  'pemateriKaderId',
  'pemateriUsulan',
  'catatanPengaju',
  'pesertaIds',
]

const CREATE_FIELDS = [...EDITABLE_FIELDS, 'komisariat']

const UPDATE_FIELDS = [...EDITABLE_FIELDS, 'version']

const KEPUTUSAN = ['Disetujui', 'Perlu Revisi', 'Ditolak']

// Status yang masih dapat diedit / dibatalkan.
const EDITABLE_STATUS = ['Diajukan', 'Perlu Revisi', 'Disetujui']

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

function normalizeTanggal(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ApiError('Tanggal wajib dengan format YYYY-MM-DD.')
  }

  const date = new Date(`${value}T00:00:00Z`)

  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new ApiError('Tanggal tidak valid.')
  }

  const year = Number(value.slice(0, 4))

  if (year < 2000 || year > 2100) {
    throw new ApiError('Tanggal tidak valid.')
  }

  return value
}

function normalizeWaktu(value) {
  if (value === null || value === undefined || value === '') {
    return null
  }

  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new ApiError('Waktu harus dengan format HH:MM.')
  }

  return value
}

function normalizeIdList(value, field) {
  if (value === null || value === undefined) {
    return []
  }

  if (!Array.isArray(value)) {
    throw new ApiError(`${field} harus berupa array ID kader.`)
  }

  if (value.length > MAX_PESERTA) {
    throw new ApiError(`${field} maksimal ${MAX_PESERTA} kader.`)
  }

  const ids = value.map((item) => {
    if (typeof item !== 'string' || !item.trim() || item.trim().length > 100) {
      throw new ApiError(`${field} berisi ID kader yang tidak valid.`)
    }

    return item.trim()
  })

  return [...new Set(ids)]
}

// Tanggal hari ini menurut WIB (UTC+7).
function todayWib() {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10)
}

// ==========================================
// FORMATTERS
// ==========================================

const PENGAJUAN_SELECT = `
  SELECT
    p.*,
    pk.nama AS pemateri_nama,
    (
      SELECT 1 FROM pemandu_aktif pa WHERE pa.id = p.pemateri_kader_id
    ) AS pemateri_operasional,
    ua.nama_akun AS diajukan_oleh_akun,
    up.nama_akun AS diproses_oleh_akun,
    (SELECT COUNT(*) FROM pengajuan_mk_peserta ps WHERE ps.pengajuan_id = p.id) AS jumlah_peserta,
    (SELECT COUNT(*) FROM pengajuan_mk_peserta ps WHERE ps.pengajuan_id = p.id AND ps.hadir = 1) AS jumlah_hadir
  FROM pengajuan_mk AS p
  LEFT JOIN kader AS pk ON pk.id = p.pemateri_kader_id
  LEFT JOIN users AS ua ON ua.id = p.diajukan_oleh
  LEFT JOIN users AS up ON up.id = p.diproses_oleh
`

function formatPemateri(row) {
  if (row.pemateri_kader_id) {
    return {
      tipe: 'kader',

      kaderId: row.pemateri_kader_id,

      nama: row.pemateri_nama ?? null,

      // false jika Pemandu kemudian Mutasi / dicabut perannya.
      operasional: Number(row.pemateri_operasional) === 1,
    }
  }

  if (row.pemateri_usulan) {
    return {
      tipe: 'usulan',

      usulan: row.pemateri_usulan,
    }
  }

  return null
}

function formatPengajuan(row) {
  return {
    id: row.id,

    kode: row.kode,

    jenis: row.jenis,

    komisariat: row.komisariat,

    namaKegiatan: row.nama_kegiatan,

    materi: row.materi,

    tanggal: row.tanggal,

    waktu: row.waktu,

    tempat: row.tempat,

    pemateri: formatPemateri(row),

    catatanPengaju: row.catatan_pengaju,

    status: row.status,

    catatanVerifikator: row.catatan_verifikator,

    alasanBatal: row.alasan_batal,

    diajukanOleh: { id: row.diajukan_oleh, namaAkun: row.diajukan_oleh_akun ?? null },

    diprosesOleh: row.diproses_oleh
      ? { id: row.diproses_oleh, namaAkun: row.diproses_oleh_akun ?? null }
      : null,

    diprosesPada: row.diproses_pada,

    diselesaikanPada: row.diselesaikan_pada,

    jumlahPeserta: Number(row.jumlah_peserta || 0),

    jumlahHadir: Number(row.jumlah_hadir || 0),

    version: Number(row.version),

    createdAt: row.created_at,

    updatedAt: row.updated_at,
  }
}

function formatPeserta(row) {
  return {
    kaderId: row.kader_id,

    nama: row.nama,

    komisariat: row.komisariat,

    jenjang: row.jenjang,

    statusKader: row.status_kader,

    hadir: row.hadir === null || row.hadir === undefined ? null : Number(row.hadir) === 1,
  }
}

// Representasi audit (tanpa data identitas kader).
function auditPengajuan(data) {
  return {
    id: data.id,
    kode: data.kode,
    komisariat: data.komisariat,
    namaKegiatan: data.namaKegiatan,
    materi: data.materi,
    tanggal: data.tanggal,
    waktu: data.waktu,
    tempat: data.tempat,
    pemateriKaderId: data.pemateriKaderId,
    pemateriUsulan: data.pemateriUsulan,
    catatanPengaju: data.catatanPengaju,
    status: data.status,
    pesertaIds: data.pesertaIds,
    version: data.version,
  }
}

function rowToData(row, pesertaIds) {
  return {
    id: row.id,
    kode: row.kode,
    komisariat: row.komisariat,
    namaKegiatan: row.nama_kegiatan,
    materi: row.materi,
    tanggal: row.tanggal,
    waktu: row.waktu,
    tempat: row.tempat,
    pemateriKaderId: row.pemateri_kader_id,
    pemateriUsulan: row.pemateri_usulan,
    catatanPengaju: row.catatan_pengaju,
    status: row.status,
    pesertaIds,
    version: Number(row.version),
  }
}

// ==========================================
// ACCESS SCOPE
// ==========================================

function isProcessor(user) {
  return PROCESS_ROLES.includes(user.role)
}

// Member hanya boleh menyentuh pengajuan komisariatnya.
function scopeOf(user) {
  if (isProcessor(user)) {
    return { isMember: 0, komisariat: null }
  }

  return { isMember: 1, komisariat: user.komisariat || '' }
}

const SCOPE_SQL = (isMemberParam, komisariatParam) =>
  `(${isMemberParam} = 0 OR komisariat = ${komisariatParam})`

// ==========================================
// DATABASE HELPERS
// ==========================================

// Revisi Tahap 4 (keputusan Product Owner): semua akun boleh MELIHAT
// pengajuan seluruh komisariat. Mengubah/membatalkan/mengabsen tetap
// hanya Admin atau Member komisariat pengaju (lihat requireKelola dan
// SCOPE_SQL pada setiap statement tulis).
async function findPengajuan(env, id) {
  return env.DB.prepare(`${PENGAJUAN_SELECT} WHERE p.id = ?1 LIMIT 1`).bind(id).first()
}

function canKelola(user, row) {
  return isProcessor(user) || (Boolean(user.komisariat) && row.komisariat === user.komisariat)
}

function requireKelola(user, row) {
  if (!canKelola(user, row)) {
    throw new ApiError('Member hanya dapat mengelola pengajuan komisariatnya sendiri.', 403)
  }
}

async function findPesertaIds(env, id) {
  const result = await env.DB.prepare(
    `
    SELECT kader_id
    FROM pengajuan_mk_peserta
    WHERE pengajuan_id = ?
    ORDER BY kader_id
  `,
  )
    .bind(id)
    .all()

  return result.results.map((row) => row.kader_id)
}

async function validatePemateriKader(env, kaderId) {
  if (!kaderId) return

  const row = await env.DB.prepare('SELECT id FROM pemandu_aktif WHERE id = ? LIMIT 1')
    .bind(kaderId)
    .first()

  if (!row) {
    throw new ApiError('Pemateri harus kader yang berstatus Pemandu (bukan Mutasi). Gunakan usulan pemateri untuk pembicara lain.')
  }
}

async function validatePeserta(env, ids) {
  if (ids.length === 0) return

  const result = await env.DB.prepare(
    `
    SELECT id
    FROM kader
    WHERE id IN (SELECT value FROM json_each(?))
      AND status_kader <> 'Mutasi'
  `,
  )
    .bind(JSON.stringify(ids))
    .all()

  if (result.results.length !== ids.length) {
    const valid = new Set(result.results.map((row) => row.id))

    const invalid = ids.filter((id) => !valid.has(id))

    throw new ApiError(
      `Peserta tidak ditemukan atau berstatus Mutasi: ${invalid.slice(0, 5).join(', ')}${invalid.length > 5 ? ', ...' : ''}`,
    )
  }
}

function mapDatabaseError(error) {
  const message = String(error?.message || '')

  const invariant = message.match(/SIPEKA_INVARIANT: ([^:]+?\.)(?: ([^:]+?\.))?/)

  if (invariant) {
    return new ApiError([invariant[1], invariant[2]].filter(Boolean).join(' '), 409)
  }

  if (message.includes('CHECK constraint failed: ok = 1')) {
    return new ApiError('Data berubah selama proses. Muat ulang dan coba lagi.', 409)
  }

  return null
}

function resolvePemateri(base, body) {
  let pemateriKaderId = base.pemateriKaderId ?? null

  let pemateriUsulan = base.pemateriUsulan ?? null

  if (body.pemateriKaderId !== undefined) {
    pemateriKaderId = normalizeText(body.pemateriKaderId, 'ID pemateri', 100)

    if (pemateriKaderId) pemateriUsulan = null
  }

  if (body.pemateriUsulan !== undefined) {
    pemateriUsulan = normalizeText(body.pemateriUsulan, 'Usulan pemateri', 500)

    if (pemateriUsulan) pemateriKaderId = null
  }

  if (
    body.pemateriKaderId !== undefined &&
    body.pemateriUsulan !== undefined &&
    body.pemateriKaderId &&
    body.pemateriUsulan
  ) {
    throw new ApiError('Pilih salah satu: pemateri dari Pemandu atau usulan pemateri.')
  }

  return { pemateriKaderId, pemateriUsulan }
}

// ==========================================
// GET /api/pengajuan-mk
// ==========================================

async function listPengajuan(url, env, user) {
  const page = Number(url.searchParams.get('page') || 1)

  const limit = Number(url.searchParams.get('limit') || 50)

  if (
    !Number.isInteger(page) ||
    page < 1 ||
    page > 1000000 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    throw new ApiError('Parameter pagination tidak valid.')
  }

  const search = (url.searchParams.get('search') || '').trim()

  const status = url.searchParams.get('status')

  const komisariat = url.searchParams.get('komisariat')

  const dari = url.searchParams.get('dari')

  const sampai = url.searchParams.get('sampai')

  if ([search, komisariat].some((value) => value && value.length > 255)) {
    throw new ApiError('Parameter pencarian terlalu panjang.')
  }

  const validStatus = ['Diajukan', 'Perlu Revisi', 'Disetujui', 'Ditolak', 'Dibatalkan', 'Selesai']

  if (status && !validStatus.includes(status)) {
    throw new ApiError('Filter status tidak valid.')
  }

  if (dari) normalizeTanggal(dari)

  if (sampai) normalizeTanggal(sampai)

  // Semua akun melihat seluruh komisariat (revisi Tahap 4).
  const conditions = ['1 = 1']

  const params = []

  if (search) {
    conditions.push(`
      (
        instr(lower(p.nama_kegiatan), lower(?)) > 0
        OR instr(lower(p.materi), lower(?)) > 0
        OR instr(lower(p.kode), lower(?)) > 0
      )
    `)

    params.push(search, search, search)
  }

  if (status) {
    conditions.push('p.status = ?')

    params.push(status)
  }

  if (komisariat) {
    conditions.push('p.komisariat = ?')

    params.push(komisariat)
  }

  if (dari) {
    conditions.push('p.tanggal >= ?')

    params.push(dari)
  }

  if (sampai) {
    conditions.push('p.tanggal <= ?')

    params.push(sampai)
  }

  const where = conditions.join(' AND ')

  const offset = (page - 1) * limit

  const [countResult, listResult] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS total FROM pengajuan_mk AS p WHERE ${where}`).bind(...params),

    env.DB.prepare(
      `
      ${PENGAJUAN_SELECT}
      WHERE ${where}
      ORDER BY p.tanggal DESC, p.created_at DESC, p.id ASC
      LIMIT ? OFFSET ?
    `,
    ).bind(...params, limit, offset),
  ])

  const total = Number(countResult.results[0]?.total || 0)

  return json({
    success: true,

    data: listResult.results.map(formatPengajuan),

    pagination: {
      page,

      limit,

      total,

      totalPages: Math.ceil(total / limit),
    },
  })
}

// ==========================================
// GET /api/pengajuan-mk/:id
// ==========================================

async function detailResponse(env, id, user, status = 200, message) {
  const row = await findPengajuan(env, id)

  if (!row) {
    throw new ApiError('Pengajuan tidak ditemukan.', 404)
  }

  const peserta = await env.DB.prepare(
    `
    SELECT ps.kader_id, ps.hadir, k.nama, k.komisariat, k.jenjang, k.status_kader
    FROM pengajuan_mk_peserta AS ps
    LEFT JOIN kader AS k ON k.id = ps.kader_id
    WHERE ps.pengajuan_id = ?
    ORDER BY k.nama COLLATE NOCASE ASC, ps.kader_id ASC
  `,
  )
    .bind(id)
    .all()

  return json(
    {
      success: true,

      ...(message && { message }),

      data: {
        ...formatPengajuan(row),

        peserta: peserta.results.map(formatPeserta),
      },
    },
    status,
  )
}

// ==========================================
// SHARED BATCH PIECES
// ==========================================

// Ganti seluruh peserta, terikat pada op_id operasi ini.
function pesertaStatements(env, id, opId, pesertaIds) {
  return [
    env.DB.prepare(
      `
      DELETE FROM pengajuan_mk_peserta
      WHERE pengajuan_id = ?1
        AND EXISTS (SELECT 1 FROM pengajuan_mk WHERE id = ?1 AND op_id = ?2)
    `,
    ).bind(id, opId),

    env.DB.prepare(
      `
      INSERT INTO pengajuan_mk_peserta (pengajuan_id, kader_id, hadir)
      SELECT ?1, k.id, NULL
      FROM kader AS k
      WHERE k.id IN (SELECT value FROM json_each(?3))
        AND k.status_kader <> 'Mutasi'
        AND EXISTS (SELECT 1 FROM pengajuan_mk WHERE id = ?1 AND op_id = ?2)
    `,
    ).bind(id, opId, JSON.stringify(pesertaIds)),
  ]
}

// Assertion: operasi terjadi lengkap, atau tidak sama sekali.
function assertStatements(env, id, opId, action, expectedPeserta) {
  return [
    env.DB.prepare(
      `
      INSERT INTO _sipeka_assert (ok)
      SELECT CASE
        WHEN NOT EXISTS (SELECT 1 FROM pengajuan_mk WHERE id = ?1 AND op_id = ?2)
         AND NOT EXISTS (
           SELECT 1 FROM audit_log
           WHERE entity_type = 'pengajuan_mk' AND entity_id = ?1 AND action = ?3
             AND json_extract(after_json, '$.opId') = ?2
         )
        THEN 1

        WHEN EXISTS (SELECT 1 FROM pengajuan_mk WHERE id = ?1 AND op_id = ?2)
         AND (
           SELECT COUNT(*) FROM audit_log
           WHERE entity_type = 'pengajuan_mk' AND entity_id = ?1 AND action = ?3
             AND json_extract(after_json, '$.opId') = ?2
         ) = 1
         AND (?4 < 0 OR (SELECT COUNT(*) FROM pengajuan_mk_peserta WHERE pengajuan_id = ?1) = ?4)
        THEN 1

        ELSE 0
      END
    `,
    ).bind(id, opId, action, expectedPeserta),

    env.DB.prepare('DELETE FROM _sipeka_assert'),
  ]
}

// ==========================================
// POST /api/pengajuan-mk
// ==========================================

async function createPengajuan(request, env, user) {
  const body = await readBody(request, CREATE_FIELDS)

  let komisariat

  if (isProcessor(user)) {
    komisariat = normalizeText(body.komisariat, 'Komisariat', 255, true)
  } else {
    if (body.komisariat !== undefined) {
      throw new ApiError('Komisariat ditentukan otomatis dari akun Member.')
    }

    komisariat = user.komisariat

    if (!komisariat) {
      throw new ApiError('Akun Member belum memiliki komisariat. Hubungi Super Admin.', 403)
    }
  }

  const { pemateriKaderId, pemateriUsulan } = resolvePemateri({}, body)

  // Keputusan Product Owner: pemateri ditentukan saat mengajukan
  // (Pemandu yang menguasai materi, atau usulan pembicara).
  if (!pemateriKaderId && !pemateriUsulan) {
    throw new ApiError('Pemateri wajib ditentukan: pilih Pemandu atau tulis usulan pemateri.')
  }

  const tanggal = normalizeTanggal(body.tanggal)

  const id = crypto.randomUUID()

  const opId = crypto.randomUUID()

  const data = {
    id,

    kode: `MK-${tanggal.slice(0, 4)}-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`,

    komisariat,

    namaKegiatan: normalizeText(body.namaKegiatan, 'Nama kegiatan', 200, true),

    materi: normalizeText(body.materi, 'Materi', 200, true),

    tanggal,

    waktu: normalizeWaktu(body.waktu),

    tempat: normalizeText(body.tempat, 'Tempat', 255),

    pemateriKaderId,

    pemateriUsulan,

    catatanPengaju: normalizeText(body.catatanPengaju, 'Catatan', 2000),

    status: 'Diajukan',

    pesertaIds: normalizeIdList(body.pesertaIds, 'Peserta'),

    version: 1,
  }

  await validatePemateriKader(env, data.pemateriKaderId)

  await validatePeserta(env, data.pesertaIds)

  const now = new Date().toISOString()

  try {
    await env.DB.batch([
      env.DB.prepare(
        `
        INSERT INTO pengajuan_mk (
          id, kode, jenis, komisariat, nama_kegiatan, materi, tanggal, waktu, tempat,
          pemateri_kader_id, pemateri_usulan, catatan_pengaju, status,
          diajukan_oleh, op_id, version, created_at, updated_at
        )
        SELECT
          ?1, ?2, 'MK Klasikal', ?3, ?4, ?5, ?6, ?7, ?8,
          ?9, ?10, ?11, 'Diajukan',
          ?12, ?13, 1, ?14, ?14
        WHERE ?9 IS NULL OR EXISTS (SELECT 1 FROM pemandu_aktif WHERE id = ?9)
      `,
      ).bind(
        data.id,
        data.kode,
        data.komisariat,
        data.namaKegiatan,
        data.materi,
        data.tanggal,
        data.waktu,
        data.tempat,
        data.pemateriKaderId,
        data.pemateriUsulan,
        data.catatanPengaju,
        user.id,
        opId,
        now,
      ),

      ...pesertaStatements(env, id, opId, data.pesertaIds).slice(1),

      env.DB.prepare(
        `
        INSERT INTO audit_log (actor_user_id, entity_type, entity_id, action, before_json, after_json)
        SELECT ?1, 'pengajuan_mk', id, 'CREATE', NULL, ?2
        FROM pengajuan_mk
        WHERE id = ?3 AND op_id = ?4
      `,
      ).bind(user.id, JSON.stringify({ ...auditPengajuan(data), opId }), id, opId),

      ...assertStatements(env, id, opId, 'CREATE', data.pesertaIds.length),
    ])
  } catch (error) {
    throw mapDatabaseError(error) || error
  }

  const created = await env.DB.prepare('SELECT 1 FROM pengajuan_mk WHERE id = ?').bind(id).first()

  if (!created) {
    throw new ApiError('Status Pemandu pemateri berubah. Muat ulang dan coba lagi.', 409)
  }

  return detailResponse(env, id, user, 201, 'Pengajuan MK berhasil dikirim.')
}

// ==========================================
// PATCH /api/pengajuan-mk/:id
// ==========================================

async function updatePengajuan(request, env, user, id) {
  const body = await readBody(request, UPDATE_FIELDS)

  const version = requireVersion(body)

  if (Object.keys(body).length < 2) {
    throw new ApiError('Tidak ada data yang diperbarui.')
  }

  const row = await findPengajuan(env, id)

  if (!row) {
    throw new ApiError('Pengajuan tidak ditemukan.', 404)
  }

  requireKelola(user, row)

  if (version !== Number(row.version)) {
    throw new ApiError('Pengajuan telah berubah. Muat ulang sebelum mengedit.', 409)
  }

  if (!EDITABLE_STATUS.includes(row.status)) {
    throw new ApiError(`Pengajuan berstatus ${row.status} tidak dapat diubah.`, 409)
  }

  const member = !isProcessor(user)

  // Setelah disetujui, Member hanya dapat mengelola peserta.
  if (member && row.status === 'Disetujui') {
    const other = Object.keys(body).filter((key) => !['version', 'pesertaIds'].includes(key))

    if (other.length > 0) {
      throw new ApiError(
        'Pengajuan sudah disetujui. Member hanya dapat mengubah peserta; perubahan lain hubungi Admin atau batalkan pengajuan.',
        409,
      )
    }
  }

  const oldPeserta = await findPesertaIds(env, id)

  const oldData = rowToData(row, oldPeserta)

  const pemateri = resolvePemateri(oldData, body)

  const data = {
    ...oldData,

    ...(body.namaKegiatan !== undefined && {
      namaKegiatan: normalizeText(body.namaKegiatan, 'Nama kegiatan', 200, true),
    }),

    ...(body.materi !== undefined && { materi: normalizeText(body.materi, 'Materi', 200, true) }),

    ...(body.tanggal !== undefined && { tanggal: normalizeTanggal(body.tanggal) }),

    ...(body.waktu !== undefined && { waktu: normalizeWaktu(body.waktu) }),

    ...(body.tempat !== undefined && { tempat: normalizeText(body.tempat, 'Tempat', 255) }),

    ...pemateri,

    ...(body.catatanPengaju !== undefined && {
      catatanPengaju: normalizeText(body.catatanPengaju, 'Catatan', 2000),
    }),

    ...(body.pesertaIds !== undefined && { pesertaIds: normalizeIdList(body.pesertaIds, 'Peserta') }),

    // Revisi oleh pengaju mengirim ulang pengajuan.
    status: member && oldData.status === 'Perlu Revisi' ? 'Diajukan' : oldData.status,

    version: oldData.version + 1,
  }

  if (!data.pemateriKaderId && !data.pemateriUsulan) {
    throw new ApiError('Pemateri wajib ditentukan: pilih Pemandu atau tulis usulan pemateri.')
  }

  const pemateriChanged = data.pemateriKaderId !== oldData.pemateriKaderId

  if (pemateriChanged) {
    await validatePemateriKader(env, data.pemateriKaderId)
  }

  const pesertaChanged = body.pesertaIds !== undefined

  if (pesertaChanged) {
    await validatePeserta(env, data.pesertaIds)
  }

  const opId = crypto.randomUUID()

  const now = new Date().toISOString()

  const scope = scopeOf(user)

  // ?1 id, ?2 version, ?3 isMember, ?4 komisariat member,
  // ?5 pemateriChanged, ?6 pemateriKaderId baru
  const condition = `
    id = ?1
    AND version = ?2
    AND status IN ('Diajukan', 'Perlu Revisi', 'Disetujui')
    AND ${SCOPE_SQL('?3', '?4')}
    AND (?5 = 0 OR ?6 IS NULL OR EXISTS (SELECT 1 FROM pemandu_aktif WHERE id = ?6))
  `

  const conditionValues = [id, version, scope.isMember, scope.komisariat, Number(pemateriChanged), data.pemateriKaderId]

  const statements = [
    env.DB.prepare(
      `
      INSERT INTO audit_log (actor_user_id, entity_type, entity_id, action, before_json, after_json)
      SELECT ?7, 'pengajuan_mk', id, 'UPDATE', ?8, ?9
      FROM pengajuan_mk
      WHERE ${condition}
    `,
    ).bind(
      ...conditionValues,
      user.id,
      JSON.stringify(auditPengajuan(oldData)),
      JSON.stringify({ ...auditPengajuan(data), opId }),
    ),

    env.DB.prepare(
      `
      UPDATE pengajuan_mk
      SET
        nama_kegiatan = ?7,
        materi = ?8,
        tanggal = ?9,
        waktu = ?10,
        tempat = ?11,
        pemateri_kader_id = ?6,
        pemateri_usulan = ?12,
        catatan_pengaju = ?13,
        status = ?14,
        op_id = ?15,
        version = version + 1,
        updated_at = ?16
      WHERE ${condition}
    `,
    ).bind(
      ...conditionValues,
      data.namaKegiatan,
      data.materi,
      data.tanggal,
      data.waktu,
      data.tempat,
      data.pemateriUsulan,
      data.catatanPengaju,
      data.status,
      opId,
      now,
    ),

    ...(pesertaChanged ? pesertaStatements(env, id, opId, data.pesertaIds) : []),

    ...assertStatements(env, id, opId, 'UPDATE', pesertaChanged ? data.pesertaIds.length : -1),
  ]

  let results

  try {
    results = await env.DB.batch(statements)
  } catch (error) {
    throw mapDatabaseError(error) || error
  }

  if (results[1].meta.changes !== 1) {
    throw new ApiError('Pengajuan atau status Pemandu pemateri telah berubah. Muat ulang dan coba lagi.', 409)
  }

  return detailResponse(
    env,
    id,
    user,
    200,
    data.status !== oldData.status ? 'Revisi berhasil dikirim ulang.' : 'Pengajuan berhasil diperbarui.',
  )
}

// ==========================================
// POST /api/pengajuan-mk/:id/proses (Admin)
// ==========================================

async function prosesPengajuan(request, env, user, id) {
  if (!isProcessor(user)) {
    throw new ApiError('Hanya Admin yang dapat memproses pengajuan.', 403)
  }

  const body = await readBody(request, ['version', 'keputusan', 'catatan'])

  const version = requireVersion(body)

  if (!KEPUTUSAN.includes(body.keputusan)) {
    throw new ApiError('Keputusan harus salah satu dari: Disetujui, Perlu Revisi, Ditolak.')
  }

  const catatan = normalizeText(body.catatan, 'Catatan verifikator', 2000, body.keputusan !== 'Disetujui')

  const row = await findPengajuan(env, id)

  if (!row) {
    throw new ApiError('Pengajuan tidak ditemukan.', 404)
  }

  if (version !== Number(row.version)) {
    throw new ApiError('Pengajuan telah berubah. Muat ulang sebelum memproses.', 409)
  }

  if (row.status !== 'Diajukan') {
    throw new ApiError(`Hanya pengajuan berstatus Diajukan yang dapat diproses (saat ini: ${row.status}).`, 409)
  }

  if (body.keputusan === 'Disetujui') {
    if (!row.pemateri_kader_id && !row.pemateri_usulan) {
      throw new ApiError('Pengajuan belum memiliki pemateri. Minta revisi atau lengkapi pemateri terlebih dahulu.')
    }

    if (row.pemateri_kader_id && Number(row.pemateri_operasional) !== 1) {
      throw new ApiError('Pemateri tidak lagi berstatus Pemandu operasional. Minta revisi pemateri.', 409)
    }
  }

  const opId = crypto.randomUUID()

  const now = new Date().toISOString()

  // Persetujuan mensyaratkan pemateri Pemandu masih operasional.
  const condition = `
    id = ?1
    AND version = ?2
    AND status = 'Diajukan'
    AND (
      ?3 <> 'Disetujui'
      OR pemateri_usulan IS NOT NULL
      OR EXISTS (SELECT 1 FROM pemandu_aktif WHERE id = pemateri_kader_id)
    )
  `

  const results = await env.DB.batch([
    env.DB.prepare(
      `
      INSERT INTO audit_log (actor_user_id, entity_type, entity_id, action, before_json, after_json)
      SELECT ?4, 'pengajuan_mk', id, 'PROSES',
        json_object('status', status, 'version', version),
        json_object('status', ?3, 'catatanVerifikator', ?5, 'version', version + 1, 'opId', ?6)
      FROM pengajuan_mk
      WHERE ${condition}
    `,
    ).bind(id, version, body.keputusan, user.id, catatan, opId),

    env.DB.prepare(
      `
      UPDATE pengajuan_mk
      SET
        status = ?3,
        catatan_verifikator = ?5,
        diproses_oleh = ?4,
        diproses_pada = ?7,
        op_id = ?6,
        version = version + 1,
        updated_at = ?7
      WHERE ${condition}
    `,
    ).bind(id, version, body.keputusan, user.id, catatan, opId, now),
  ]).catch((error) => {
    throw mapDatabaseError(error) || error
  })

  if (results[1].meta.changes !== 1) {
    throw new ApiError('Pengajuan atau status pemateri telah berubah. Muat ulang dan coba lagi.', 409)
  }

  const messages = {
    Disetujui: 'Pengajuan disetujui.',
    'Perlu Revisi': 'Pengajuan dikembalikan untuk revisi.',
    Ditolak: 'Pengajuan ditolak.',
  }

  return detailResponse(env, id, user, 200, messages[body.keputusan])
}

// ==========================================
// POST /api/pengajuan-mk/:id/batal
// ==========================================

async function batalPengajuan(request, env, user, id) {
  const body = await readBody(request, ['version', 'alasan'])

  const version = requireVersion(body)

  const alasan = normalizeText(body.alasan, 'Alasan pembatalan', 1000, true)

  const row = await findPengajuan(env, id)

  if (!row) {
    throw new ApiError('Pengajuan tidak ditemukan.', 404)
  }

  requireKelola(user, row)

  if (version !== Number(row.version)) {
    throw new ApiError('Pengajuan telah berubah. Muat ulang sebelum membatalkan.', 409)
  }

  if (!EDITABLE_STATUS.includes(row.status)) {
    throw new ApiError(`Pengajuan berstatus ${row.status} tidak dapat dibatalkan.`, 409)
  }

  const scope = scopeOf(user)

  const opId = crypto.randomUUID()

  const now = new Date().toISOString()

  const condition = `
    id = ?1
    AND version = ?2
    AND status IN ('Diajukan', 'Perlu Revisi', 'Disetujui')
    AND ${SCOPE_SQL('?3', '?4')}
  `

  const results = await env.DB.batch([
    env.DB.prepare(
      `
      INSERT INTO audit_log (actor_user_id, entity_type, entity_id, action, before_json, after_json)
      SELECT ?5, 'pengajuan_mk', id, 'BATAL',
        json_object('status', status, 'version', version),
        json_object('status', 'Dibatalkan', 'alasan', ?6, 'version', version + 1, 'opId', ?7)
      FROM pengajuan_mk
      WHERE ${condition}
    `,
    ).bind(id, version, scope.isMember, scope.komisariat, user.id, alasan, opId),

    env.DB.prepare(
      `
      UPDATE pengajuan_mk
      SET
        status = 'Dibatalkan',
        alasan_batal = ?6,
        op_id = ?7,
        version = version + 1,
        updated_at = ?8
      WHERE ${condition}
    `,
    ).bind(id, version, scope.isMember, scope.komisariat, user.id, alasan, opId, now),
  ]).catch((error) => {
    throw mapDatabaseError(error) || error
  })

  if (results[1].meta.changes !== 1) {
    throw new ApiError('Pengajuan telah berubah. Muat ulang dan coba lagi.', 409)
  }

  return detailResponse(env, id, user, 200, 'Pengajuan dibatalkan.')
}

// ==========================================
// POST /api/pengajuan-mk/:id/selesai
// ==========================================

async function selesaiPengajuan(request, env, user, id) {
  const body = await readBody(request, ['version', 'hadirIds'])

  const version = requireVersion(body)

  if (!Array.isArray(body.hadirIds)) {
    throw new ApiError('hadirIds wajib berupa array ID kader yang hadir (boleh kosong).')
  }

  const hadirIds = normalizeIdList(body.hadirIds, 'Daftar hadir')

  const row = await findPengajuan(env, id)

  if (!row) {
    throw new ApiError('Pengajuan tidak ditemukan.', 404)
  }

  requireKelola(user, row)

  if (version !== Number(row.version)) {
    throw new ApiError('Pengajuan telah berubah. Muat ulang sebelum menyelesaikan.', 409)
  }

  if (row.status !== 'Disetujui') {
    throw new ApiError(`Hanya pengajuan berstatus Disetujui yang dapat diselesaikan (saat ini: ${row.status}).`, 409)
  }

  const today = todayWib()

  if (row.tanggal > today) {
    throw new ApiError(`Kegiatan dijadwalkan ${row.tanggal}; belum dapat ditandai Selesai.`, 409)
  }

  // Absen (keputusan Product Owner): daftar hadir = seluruh kader AB 1
  // operasional. Yang diklik Hadir tercatat hadir; AB 1 lainnya tercatat
  // tidak hadir. Kader non-AB 1 hanya dapat dicatat bila sudah terdaftar
  // sebagai peserta.
  const peserta = new Set(await findPesertaIds(env, id))

  if (hadirIds.length > 0) {
    const valid = await env.DB.prepare(
      `
      SELECT id FROM kader
      WHERE id IN (SELECT value FROM json_each(?1))
        AND status_kader <> 'Mutasi'
        AND (jenjang = 'AB1' OR id IN (SELECT kader_id FROM pengajuan_mk_peserta WHERE pengajuan_id = ?2))
    `,
    )
      .bind(JSON.stringify(hadirIds), id)
      .all()

    const validIds = new Set(valid.results.map((r) => r.id))

    const invalid = hadirIds.filter((kaderId) => !validIds.has(kaderId) && !peserta.has(kaderId))

    if (invalid.length > 0) {
      throw new ApiError(`Kader berikut bukan kader AB 1 operasional / peserta kegiatan: ${invalid.slice(0, 5).join(', ')}`)
    }
  }

  const scope = scopeOf(user)

  const opId = crypto.randomUUID()

  const now = new Date().toISOString()

  // ?1 id, ?2 version, ?3 isMember, ?4 komisariat, ?5 today
  const condition = `
    id = ?1
    AND version = ?2
    AND status = 'Disetujui'
    AND tanggal <= ?5
    AND ${SCOPE_SQL('?3', '?4')}
  `

  const conditionValues = [id, version, scope.isMember, scope.komisariat, today]

  try {
    await env.DB.batch([
      env.DB.prepare(
        `
        INSERT INTO audit_log (actor_user_id, entity_type, entity_id, action, before_json, after_json)
        SELECT ?6, 'pengajuan_mk', id, 'SELESAI',
          json_object('status', status, 'version', version),
          json_object('status', 'Selesai', 'hadirIds', json(?7), 'version', version + 1, 'opId', ?8)
        FROM pengajuan_mk
        WHERE ${condition}
      `,
      ).bind(...conditionValues, user.id, JSON.stringify(hadirIds), opId),

      // Seluruh kader AB 1 operasional masuk daftar absen kegiatan ini.
      env.DB.prepare(
        `
        INSERT OR IGNORE INTO pengajuan_mk_peserta (pengajuan_id, kader_id, hadir)
        SELECT ?1, k.id, NULL
        FROM kader AS k
        WHERE k.jenjang = 'AB1'
          AND k.status_kader <> 'Mutasi'
          AND EXISTS (SELECT 1 FROM pengajuan_mk WHERE ${condition})
      `,
      ).bind(...conditionValues),

      // Kehadiran dicatat sebelum status menjadi akhir.
      env.DB.prepare(
        `
        UPDATE pengajuan_mk_peserta
        SET hadir = CASE WHEN kader_id IN (SELECT value FROM json_each(?7)) THEN 1 ELSE 0 END
        WHERE pengajuan_id = ?1
          AND EXISTS (SELECT 1 FROM pengajuan_mk WHERE ${condition})
      `,
      ).bind(...conditionValues, null, JSON.stringify(hadirIds)),

      env.DB.prepare(
        `
        UPDATE pengajuan_mk
        SET
          status = 'Selesai',
          diselesaikan_oleh = ?6,
          diselesaikan_pada = ?9,
          op_id = ?8,
          version = version + 1,
          updated_at = ?9
        WHERE ${condition}
      `,
      ).bind(...conditionValues, user.id, null, opId, now),

      env.DB.prepare(
        `
        INSERT INTO _sipeka_assert (ok)
        SELECT CASE
          WHEN NOT EXISTS (SELECT 1 FROM pengajuan_mk WHERE id = ?1 AND op_id = ?2) THEN 1
          WHEN (SELECT COUNT(*) FROM pengajuan_mk_peserta WHERE pengajuan_id = ?1 AND hadir = 1) = ?3
           AND (SELECT COUNT(*) FROM pengajuan_mk_peserta WHERE pengajuan_id = ?1 AND hadir IS NULL) = 0
           AND (
             SELECT COUNT(*) FROM audit_log
             WHERE entity_type = 'pengajuan_mk' AND entity_id = ?1 AND action = 'SELESAI'
               AND json_extract(after_json, '$.opId') = ?2
           ) = 1
          THEN 1
          ELSE 0
        END
      `,
      ).bind(id, opId, hadirIds.length),

      env.DB.prepare('DELETE FROM _sipeka_assert'),
    ])
  } catch (error) {
    throw mapDatabaseError(error) || error
  }

  const after = await env.DB.prepare('SELECT op_id FROM pengajuan_mk WHERE id = ?').bind(id).first()

  if (after?.op_id !== opId) {
    throw new ApiError('Pengajuan telah berubah. Muat ulang dan coba lagi.', 409)
  }

  return detailResponse(env, id, user, 200, 'Kegiatan ditandai Selesai dan kehadiran tercatat.')
}

// ==========================================
// ROUTER
// ==========================================

export async function handlePengajuanRoutes(request, env, user) {
  const url = new URL(request.url)

  const path = url.pathname

  const method = request.method

  const isCollection = path === '/api/pengajuan-mk'

  const detailMatch = path.match(/^\/api\/pengajuan-mk\/([^/]+)$/)

  const actionMatch = path.match(/^\/api\/pengajuan-mk\/([^/]+)\/(proses|batal|selesai)$/)

  if (!isCollection && !detailMatch && !actionMatch) {
    return null
  }

  if (!user || Number(user.is_active) !== 1) {
    return json(
      {
        error: 'Unauthorized',

        message: 'Pengguna belum terautentikasi.',
      },
      401,
    )
  }

  try {
    if (!VALID_ROLES.includes(user.role)) {
      throw new ApiError('Role pengguna tidak valid.', 403)
    }

    const match = detailMatch || actionMatch

    const id = match ? decodeURIComponent(match[1]) : null

    if (id !== null && (!id.trim() || id.length > 100 || id.includes('/'))) {
      throw new ApiError('ID pengajuan tidak valid.')
    }

    if (method === 'GET' && !actionMatch) {
      return isCollection ? await listPengajuan(url, env, user) : await detailResponse(env, id, user)
    }

    const isWrite =
      (method === 'POST' && (isCollection || actionMatch)) || (method === 'PATCH' && detailMatch)

    if (!isWrite) {
      throw new ApiError('Metode tidak tersedia pada endpoint ini.', 405)
    }

    const origin = request.headers.get('Origin')

    if (origin && origin !== url.origin) {
      throw new ApiError('Origin tidak diizinkan.', 403)
    }

    if (isCollection) return await createPengajuan(request, env, user)

    if (detailMatch) return await updatePengajuan(request, env, user, id)

    const action = actionMatch[2]

    if (action === 'proses') return await prosesPengajuan(request, env, user, id)

    if (action === 'batal') return await batalPengajuan(request, env, user, id)

    return await selesaiPengajuan(request, env, user, id)
  } catch (error) {
    if (error instanceof ApiError) {
      return json(
        {
          error: ERROR_NAMES[error.status] || 'Request Error',

          message: error.message,
        },
        error.status,
      )
    }

    if (error instanceof URIError) {
      return json(
        {
          error: 'Bad Request',

          message: 'Format URL tidak valid.',
        },
        400,
      )
    }

    throw error
  }
}
