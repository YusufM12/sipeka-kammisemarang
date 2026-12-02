/**
 * ==========================================
 * SIPEKA - KADER API
 * Version 2.0
 * ==========================================
 *
 * GET   /api/kader
 * GET   /api/kader/:id
 * POST  /api/kader
 * PATCH /api/kader/:id
 *
 * Roles:
 * - super_admin
 * - admin
 * - member
 */

// ==========================================
// CONFIGURATION
// ==========================================

const VALID_ROLES = ['super_admin', 'admin', 'member']

const EDIT_ROLES = ['super_admin', 'admin']

const STATUS_KADER = ['Aktif', 'Kurang Aktif', 'Tidak Aktif', 'Belum Diverifikasi']

const JENJANG_KADER = ['AB1', 'AB2', 'AB3']

const ELIGIBLE_PERAN = ['AB2', 'AB3']

const MAX_BODY_SIZE = 32768

const ALLOWED_FIELDS = [
  'nama',
  'jenisKelamin',
  'kampus',
  'fakultas',
  'jurusan',
  'angkatan',
  'komisariat',
  'statusKader',
  'jenjang',
  'level',
  'statusPembinaan',
  'kemauanBerperan',
  'pemanduId',
  'peran',
  'version',
]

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

// ==========================================
// REQUEST BODY VALIDATION
// ==========================================

async function readBody(request) {
  const contentType = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase()

  if (contentType !== 'application/json') {
    throw new ApiError('Content-Type harus application/json.', 415)
  }

  const declaredSize = Number(request.headers.get('Content-Length') || 0)

  if (declaredSize > MAX_BODY_SIZE) {
    throw new ApiError('Ukuran request terlalu besar.', 413)
  }

  if (!request.body) {
    throw new ApiError('Request body wajib diisi.')
  }

  const reader = request.body.getReader()

  const decoder = new TextDecoder()

  let size = 0

  let raw = ''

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
    if (!ALLOWED_FIELDS.includes(key)) {
      throw new ApiError(`Field ${key} tidak dikenali.`)
    }
  }

  return body
}

// ==========================================
// NORMALIZATION HELPERS
// ==========================================

function normalizeText(value, field, maxLength = 255) {
  if (value === null || value === undefined) {
    return null
  }

  if (typeof value !== 'string') {
    throw new ApiError(`${field} harus berupa teks.`)
  }

  const text = value.trim()

  if (text.length > maxLength) {
    throw new ApiError(`${field} terlalu panjang.`)
  }

  return text || null
}

function normalizeBoolean(value, field) {
  if (value === true || value === 1) {
    return true
  }

  if (value === false || value === 0) {
    return false
  }

  throw new ApiError(`${field} harus bernilai true atau false.`)
}

function normalizeAngkatan(value) {
  if (value === null || value === undefined || value === '') {
    return null
  }

  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d{4}$/.test(value.trim()))) {
    throw new ApiError('Tahun angkatan tidak valid.')
  }

  const year = Number(value)

  const maxYear = new Date().getFullYear() + 1

  if (!Number.isInteger(year) || year < 1900 || year > maxYear) {
    throw new ApiError('Tahun angkatan tidak valid.')
  }

  return year
}

// ==========================================
// BUSINESS RULE VALIDATION
// ==========================================

function validateKader(body, existing = {}) {
  const input = {
    ...existing,
    ...body,
  }

  const nama = normalizeText(input.nama, 'Nama', 255)

  if (!nama) {
    throw new ApiError('Nama kader wajib diisi.')
  }

  // ----------------------------------------
  // STATUS KADER
  // ----------------------------------------

  const statusKader = input.statusKader === undefined ? 'Belum Diverifikasi' : input.statusKader

  if (!STATUS_KADER.includes(statusKader)) {
    throw new ApiError('Status kader tidak valid. Mutasi harus menggunakan endpoint khusus.')
  }

  // ----------------------------------------
  // JENJANG KADER
  // ----------------------------------------

  const jenjang = normalizeText(input.jenjang, 'Jenjang', 10)

  if (jenjang !== null && !JENJANG_KADER.includes(jenjang)) {
    throw new ApiError('Jenjang kader tidak valid.')
  }

  // ----------------------------------------
  // PERAN KADER
  // ----------------------------------------

  if (body.peran !== undefined) {
    if (!body.peran || typeof body.peran !== 'object' || Array.isArray(body.peran)) {
      throw new ApiError('Format peran tidak valid.')
    }

    for (const key of Object.keys(body.peran)) {
      if (!['pemandu', 'instruktur'].includes(key)) {
        throw new ApiError(`Peran ${key} tidak dikenali.`)
      }
    }
  }

  const peran = {
    pemandu: false,
    instruktur: false,

    ...(existing.peran || {}),

    ...(body.peran || {}),
  }

  const isPemandu = normalizeBoolean(peran.pemandu, 'Pemandu')

  const isInstruktur = normalizeBoolean(peran.instruktur, 'Instruktur')

  // Aturan bisnis SIPEKA terbaru:
  // AB1 tidak boleh menjadi Pemandu.
  // AB1 tidak boleh menjadi Instruktur.
  // Jenjang kosong juga tidak memenuhi syarat.
  // AB3 tidak otomatis menjadi Pemandu.
  // Instruktur tidak otomatis menjadi Pemandu.

  if ((isPemandu || isInstruktur) && !ELIGIBLE_PERAN.includes(jenjang)) {
    throw new ApiError('Pemandu dan Instruktur minimal harus AB2.')
  }

  // ----------------------------------------
  // RETURN VALIDATED DATA
  // ----------------------------------------

  return {
    nama,

    jenisKelamin: normalizeText(input.jenisKelamin, 'Jenis kelamin', 50),

    kampus: normalizeText(input.kampus, 'Kampus'),

    fakultas: normalizeText(input.fakultas, 'Fakultas'),

    jurusan: normalizeText(input.jurusan, 'Jurusan'),

    angkatan: normalizeAngkatan(input.angkatan),

    komisariat: normalizeText(input.komisariat, 'Komisariat'),

    statusKader,

    jenjang,

    level: normalizeText(input.level, 'Level'),

    statusPembinaan: normalizeText(input.statusPembinaan, 'Status pembinaan'),

    kemauanBerperan: normalizeText(input.kemauanBerperan, 'Kemauan berperan'),

    pemanduId: normalizeText(input.pemanduId, 'ID Pemandu', 100),

    peran: {
      pemandu: isPemandu,
      instruktur: isInstruktur,
    },
  }
}

// ==========================================
// DATABASE FORMATTER
// ==========================================

function formatKader(row) {
  return {
    id: row.id,

    nama: row.nama,

    jenisKelamin: row.jenis_kelamin,

    kampus: row.kampus,

    fakultas: row.fakultas,

    jurusan: row.jurusan,

    angkatan: row.angkatan,

    komisariat: row.komisariat,

    statusKader: row.status_kader,

    jenjang: row.jenjang,

    level: row.level,

    statusPembinaan: row.status_pembinaan,

    kemauanBerperan: row.kemauan_berperan,

    pemanduId: row.pemandu_id,

    peran: {
      pemandu: Number(row.is_pemandu) === 1,

      instruktur: Number(row.is_instruktur) === 1,
    },

    version: Number(row.version),

    createdAt: row.created_at,

    updatedAt: row.updated_at,
  }
}

function kaderValues(data) {
  return [
    data.nama,

    data.jenisKelamin,

    data.kampus,

    data.fakultas,

    data.jurusan,

    data.angkatan,

    data.komisariat,

    data.statusKader,

    data.jenjang,

    data.level,

    data.statusPembinaan,

    data.kemauanBerperan,

    data.pemanduId,

    Number(data.peran.pemandu),

    Number(data.peran.instruktur),
  ]
}

// ==========================================
// DATABASE HELPERS
// ==========================================

async function findKader(env, id) {
  return env.DB.prepare(
    `
    SELECT *
    FROM kader
    WHERE id = ?
      AND status_kader <> 'Mutasi'
    LIMIT 1
  `,
  )
    .bind(id)
    .first()
}

async function validatePemandu(env, pemanduId, kaderId) {
  if (!pemanduId) return

  if (pemanduId === kaderId) {
    throw new ApiError('Kader tidak dapat menjadi Pemandu bagi dirinya sendiri.')
  }

  const pemandu = await env.DB.prepare(
    `
    SELECT id
    FROM pemandu_aktif
    WHERE id = ?
    LIMIT 1
  `,
  )
    .bind(pemanduId)
    .first()

  if (!pemandu) {
    throw new ApiError('Pemandu tidak ditemukan atau tidak memenuhi syarat.')
  }
}

// ==========================================
// GET /api/kader
// ==========================================

async function getKaderList(request, env) {
  const url = new URL(request.url)

  const search = (url.searchParams.get('search') || '').trim()

  const komisariat = url.searchParams.get('komisariat')

  const kampus = url.searchParams.get('kampus')

  const jenjang = url.searchParams.get('jenjang')

  const status = url.searchParams.get('status')

  const peran = url.searchParams.get('peran')

  const page = Number(url.searchParams.get('page') || 1)

  const limit = Number(url.searchParams.get('limit') || 50)

  // ----------------------------------------
  // PAGINATION VALIDATION
  // ----------------------------------------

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

  if ([search, komisariat, kampus].some((value) => value && value.length > 255)) {
    throw new ApiError('Parameter pencarian terlalu panjang.')
  }

  if (jenjang && !JENJANG_KADER.includes(jenjang)) {
    throw new ApiError('Filter jenjang tidak valid.')
  }

  if (status && !STATUS_KADER.includes(status)) {
    throw new ApiError('Filter status tidak valid.')
  }

  if (peran && !['pemandu', 'instruktur'].includes(peran)) {
    throw new ApiError('Filter peran tidak valid.')
  }

  // ----------------------------------------
  // QUERY CONDITIONS
  // ----------------------------------------

  const conditions = ["status_kader <> 'Mutasi'"]

  const params = []

  if (search) {
    conditions.push(`
      (
        nama LIKE ?
        OR komisariat LIKE ?
        OR kampus LIKE ?
        OR fakultas LIKE ?
        OR jurusan LIKE ?
      )
    `)

    const keyword = `%${search}%`

    params.push(keyword, keyword, keyword, keyword, keyword)
  }

  if (komisariat) {
    conditions.push('komisariat = ?')

    params.push(komisariat)
  }

  if (kampus) {
    conditions.push('kampus = ?')

    params.push(kampus)
  }

  if (jenjang) {
    conditions.push('jenjang = ?')

    params.push(jenjang)
  }

  if (status) {
    conditions.push('status_kader = ?')

    params.push(status)
  }

  if (peran === 'pemandu') {
    conditions.push('is_pemandu = 1')

    conditions.push("jenjang IN ('AB2', 'AB3')")
  }

  if (peran === 'instruktur') {
    conditions.push('is_instruktur = 1')

    conditions.push("jenjang IN ('AB2', 'AB3')")
  }

  const where = conditions.join(' AND ')

  const offset = (page - 1) * limit

  // ----------------------------------------
  // EXECUTE QUERY
  // ----------------------------------------

  const [countResult, listResult] = await env.DB.batch([
    env.DB.prepare(
      `
        SELECT COUNT(*) AS total
        FROM kader
        WHERE ${where}
      `,
    ).bind(...params),

    env.DB.prepare(
      `
        SELECT *
        FROM kader
        WHERE ${where}
        ORDER BY nama COLLATE NOCASE ASC, id ASC
        LIMIT ? OFFSET ?
      `,
    ).bind(...params, limit, offset),
  ])

  const total = Number(countResult.results[0]?.total || 0)

  return json({
    success: true,

    data: listResult.results.map(formatKader),

    pagination: {
      page,

      limit,

      total,

      totalPages: Math.ceil(total / limit),
    },
  })
}

// ==========================================
// GET /api/kader/:id
// ==========================================

async function getKaderDetail(env, id) {
  const kader = await findKader(env, id)

  if (!kader) {
    throw new ApiError('Data kader tidak ditemukan.', 404)
  }

  return json({
    success: true,

    data: formatKader(kader),
  })
}

// ==========================================
// POST /api/kader
// ==========================================

async function createKader(request, env, user) {
  const body = await readBody(request)

  if (Object.hasOwn(body, 'version')) {
    throw new ApiError('Version ditentukan otomatis oleh sistem.')
  }

  const data = validateKader(body)

  const id = crypto.randomUUID()

  await validatePemandu(env, data.pemanduId, id)

  const now = new Date().toISOString()

  const newData = {
    id,

    ...data,

    version: 1,

    createdAt: now,

    updatedAt: now,
  }

  // Insert kader dan audit log secara atomik.
  // Audit hanya dibuat jika kader berhasil masuk.

  const results = await env.DB.batch([
    env.DB.prepare(
      `
      INSERT INTO kader (
        id,
        nama,
        jenis_kelamin,
        kampus,
        fakultas,
        jurusan,
        angkatan,
        komisariat,
        status_kader,
        jenjang,
        level,
        status_pembinaan,
        kemauan_berperan,
        pemandu_id,
        is_pemandu,
        is_instruktur,
        version,
        created_at,
        updated_at
      )
      SELECT
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, 1, ?, ?
      WHERE
        ? IS NULL
        OR EXISTS (
          SELECT 1
          FROM pemandu_aktif
          WHERE id = ?
        )
    `,
    ).bind(id, ...kaderValues(data), now, now, data.pemanduId, data.pemanduId),

    env.DB.prepare(
      `
      INSERT INTO audit_log (
        actor_user_id,
        entity_type,
        entity_id,
        action,
        before_json,
        after_json
      )
      SELECT
        ?, 'kader', id, 'CREATE', NULL, ?
      FROM kader
      WHERE id = ?
    `,
    ).bind(user.id, JSON.stringify(newData), id),
  ])

  if (results[0].meta.changes !== 1) {
    throw new ApiError('Status Pemandu telah berubah. Muat ulang data.', 409)
  }

  return json(
    {
      success: true,

      message: 'Data kader berhasil ditambahkan.',

      data: newData,
    },
    201,
  )
}

// ==========================================
// PATCH /api/kader/:id
// ==========================================

async function updateKader(request, env, user, id) {
  const existing = await findKader(env, id)

  if (!existing) {
    throw new ApiError('Data kader tidak ditemukan.', 404)
  }

  const body = await readBody(request)

  // ----------------------------------------
  // VERSION VALIDATION
  // ----------------------------------------

  if (!Number.isInteger(body.version) || body.version < 1) {
    throw new ApiError('Version data wajib disertakan.')
  }

  if (Object.keys(body).length < 2) {
    throw new ApiError('Tidak ada data yang diperbarui.')
  }

  if (body.version !== Number(existing.version)) {
    throw new ApiError('Data telah berubah. Muat ulang sebelum mengedit.', 409)
  }

  const oldData = formatKader(existing)

  const data = validateKader(body, oldData)

  // Validasi Pemandu jika relasinya berubah.
  // Relasi historis yang sudah ada dipertahankan.

  const pemanduChanged = data.pemanduId !== oldData.pemanduId

  if (pemanduChanged) {
    await validatePemandu(env, data.pemanduId, id)
  }

  const now = new Date().toISOString()

  const updatedData = {
    ...oldData,

    ...data,

    version: oldData.version + 1,

    updatedAt: now,
  }

  // ----------------------------------------
  // ATOMIC UPDATE + AUDIT LOG
  // ----------------------------------------

  const updateCondition = `
    id = ?
    AND version = ?
    AND status_kader <> 'Mutasi'
    AND (
      ? = 0
      OR ? IS NULL
      OR EXISTS (
        SELECT 1
        FROM pemandu_aktif
        WHERE id = ?
      )
    )
  `

  const conditionValues = [
    id,

    oldData.version,

    Number(pemanduChanged),

    data.pemanduId,

    data.pemanduId,
  ]

  const results = await env.DB.batch([
    // Audit hanya dicatat jika kondisi update cocok.

    env.DB.prepare(
      `
      INSERT INTO audit_log (
        actor_user_id,
        entity_type,
        entity_id,
        action,
        before_json,
        after_json
      )
      SELECT
        ?, 'kader', id, 'UPDATE', ?, ?
      FROM kader
      WHERE ${updateCondition}
    `,
    ).bind(user.id, JSON.stringify(oldData), JSON.stringify(updatedData), ...conditionValues),

    env.DB.prepare(
      `
      UPDATE kader
      SET
        nama = ?,
        jenis_kelamin = ?,
        kampus = ?,
        fakultas = ?,
        jurusan = ?,
        angkatan = ?,
        komisariat = ?,
        status_kader = ?,
        jenjang = ?,
        level = ?,
        status_pembinaan = ?,
        kemauan_berperan = ?,
        pemandu_id = ?,
        is_pemandu = ?,
        is_instruktur = ?,
        version = version + 1,
        updated_at = ?
      WHERE ${updateCondition}
    `,
    ).bind(...kaderValues(data), now, ...conditionValues),
  ])

  if (results[1].meta.changes !== 1) {
    throw new ApiError('Data atau status Pemandu telah berubah. Silakan muat ulang.', 409)
  }

  return json({
    success: true,

    message: 'Data kader berhasil diperbarui.',

    data: updatedData,
  })
}

// ==========================================
// KADER ROUTER
// ==========================================

export async function handleKaderRoutes(request, env, user) {
  const url = new URL(request.url)

  const path = url.pathname

  const method = request.method

  const isCollection = path === '/api/kader'

  const detailMatch = path.match(/^\/api\/kader\/([^/]+)$/)

  if (!isCollection && !detailMatch) {
    return null
  }

  // ----------------------------------------
  // AUTHENTICATION & AUTHORIZATION
  // ----------------------------------------

  if (!user || Number(user.is_active) !== 1) {
    return json(
      {
        error: 'Unauthorized',

        message: 'Pengguna belum terautentikasi.',
      },
      401,
    )
  }

  if (!VALID_ROLES.includes(user.role)) {
    return json(
      {
        error: 'Forbidden',

        message: 'Role pengguna tidak valid.',
      },
      403,
    )
  }

  try {
    const id = detailMatch ? decodeURIComponent(detailMatch[1]) : null

    if (id !== null && (id.length > 100 || !id.trim() || id.includes('/'))) {
      throw new ApiError('ID kader tidak valid.')
    }

    // --------------------------------------
    // READ ACCESS
    // --------------------------------------

    if (method === 'GET') {
      if (isCollection) {
        return await getKaderList(request, env)
      }

      return await getKaderDetail(env, id)
    }

    // --------------------------------------
    // WRITE ACCESS
    // --------------------------------------

    if (method === 'POST' || method === 'PATCH') {
      if (!EDIT_ROLES.includes(user.role)) {
        throw new ApiError('Pengguna tidak memiliki izin mengubah master data kader.', 403)
      }

      // Pembatasan origin untuk operasi tulis.

      const origin = request.headers.get('Origin')

      if (origin && origin !== url.origin) {
        throw new ApiError('Origin tidak diizinkan.', 403)
      }

      if (method === 'POST' && isCollection) {
        return await createKader(request, env, user)
      }

      if (method === 'PATCH' && detailMatch) {
        return await updateKader(request, env, user, id)
      }
    }

    // DELETE tidak disediakan.
    // Mutasi akan menggunakan endpoint khusus.

    return json(
      {
        error: 'Method Not Allowed',

        message: 'Metode tidak tersedia pada endpoint ini.',
      },
      405,
    )
  } catch (error) {
    if (error instanceof ApiError) {
      const errorNames = {
        400: 'Bad Request',

        403: 'Forbidden',

        404: 'Not Found',

        409: 'Conflict',

        413: 'Payload Too Large',

        415: 'Unsupported Media Type',
      }

      return json(
        {
          error: errorNames[error.status] || 'Request Error',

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

    // Perlindungan tambahan dari trigger D1.

    if (String(error.message).includes('Pemandu dan Instruktur minimal harus AB2')) {
      return json(
        {
          error: 'Bad Request',

          message: 'Pemandu dan Instruktur minimal harus AB2.',
        },
        400,
      )
    }

    // Invariant database (migration 0003/0004), misalnya
    // jenjang pemegang akun Member diturunkan di bawah AB2.

    const invariant = String(error.message).match(/SIPEKA_INVARIANT: ([^:]+?\.)(?: ([^:]+?\.))?/)

    if (invariant) {
      return json(
        {
          error: 'Conflict',

          message: [invariant[1], invariant[2]].filter(Boolean).join(' '),
        },
        409,
      )
    }

    // Error lainnya ditangani index.js.

    throw error
  }
}
