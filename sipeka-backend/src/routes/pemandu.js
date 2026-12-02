/**
 * ==========================================
 * SIPEKA - PEMANDU API
 * Version 1.0
 * ==========================================
 *
 * GET   /api/pemandu
 * GET   /api/pemandu/:id
 * GET   /api/pemandu/:id/mentee
 * PATCH /api/pemandu/:id/profil
 */

// ==========================================
// CONFIGURATION
// ==========================================

const VALID_ROLES = ['super_admin', 'admin', 'member']

const EDIT_ROLES = ['super_admin', 'admin']

const MAX_BODY_SIZE = 32768

const ALLOWED_FIELDS = [
  'noHp',
  'kesibukan',
  'bidangPekerjaan',
  'tahunDpmk',
  'kesediaan',
  'materi',
  'catatan',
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
// REQUEST BODY
// ==========================================

async function readBody(request) {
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
    if (!ALLOWED_FIELDS.includes(key)) {
      throw new ApiError(`Field ${key} tidak dapat diubah melalui profil Pemandu.`)
    }
  }

  return body
}

// ==========================================
// NORMALIZATION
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

function normalizePhone(value) {
  const phone = normalizeText(value, 'Nomor HP', 30)

  if (phone === null) {
    return null
  }

  const digits = phone.replace(/\D/g, '')

  if (!/^\+?[0-9 ()-]+$/.test(phone) || digits.length < 7 || digits.length > 15) {
    throw new ApiError('Format nomor HP tidak valid.')
  }

  return phone
}

function normalizeYear(value) {
  if (value === null || value === undefined || value === '') {
    return null
  }

  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d{4}$/.test(value.trim()))) {
    throw new ApiError('Tahun DPMK tidak valid.')
  }

  const year = Number(value)

  if (!Number.isInteger(year) || year < 1900 || year > new Date().getFullYear()) {
    throw new ApiError('Tahun DPMK tidak valid.')
  }

  return year
}

function normalizeMateri(value) {
  if (value === null || value === undefined) {
    return []
  }

  if (!Array.isArray(value)) {
    throw new ApiError('Materi harus berupa array.')
  }

  if (value.length > 100) {
    throw new ApiError('Jumlah materi maksimal 100.')
  }

  const materi = value.map((item) => {
    const text = normalizeText(item, 'Nama materi', 150)

    if (!text) {
      throw new ApiError('Nama materi tidak boleh kosong.')
    }

    return text
  })

  return [...new Set(materi)]
}

function parseMateri(value) {
  if (!value) return []

  try {
    const parsed = JSON.parse(value)

    if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === 'string')) {
      throw new Error('Invalid materi format')
    }

    return parsed
  } catch {
    throw new ApiError('Format materi pada database tidak valid.', 500)
  }
}

// ==========================================
// PROFILE FORMATTER
// ==========================================

function formatProfil(row) {
  return {
    noHp: row.no_hp ?? null,

    kesibukan: row.kesibukan ?? null,

    bidangPekerjaan: row.bidang_pekerjaan ?? null,

    tahunDpmk: row.tahun_dpmk ?? null,

    kesediaan: row.kesediaan ?? null,

    materi: parseMateri(row.materi_json),

    catatan: row.catatan ?? null,

    version: Number(row.profil_version || 0),

    updatedAt: row.profil_updated_at ?? null,
  }
}

// ==========================================
// PEMANDU FORMATTER
// ==========================================

function formatPemandu(row) {
  return {
    id: row.id,

    kaderId: row.id,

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

    peran: {
      pemandu: Number(row.is_pemandu) === 1,

      instruktur: Number(row.is_instruktur) === 1,
    },

    profilTersedia: row.profil_kader_id != null,

    profil: formatProfil(row),

    jumlahMentee: Number(row.jumlah_mentee || 0),

    kaderVersion: Number(row.version),

    kaderUpdatedAt: row.updated_at,
  }
}

// ==========================================
// MENTEE FORMATTER
// ==========================================

function formatMentee(row) {
  return {
    id: row.id,

    nama: row.nama,

    jenisKelamin: row.jenis_kelamin,

    kampus: row.kampus,

    komisariat: row.komisariat,

    angkatan: row.angkatan,

    jenjang: row.jenjang,

    level: row.level,

    statusKader: row.status_kader,

    statusPembinaan: row.status_pembinaan,

    pemanduId: row.pemandu_id,

    version: Number(row.version),
  }
}

// ==========================================
// COMMON DATABASE QUERY
// ==========================================

const PEMANDU_SELECT = `
  SELECT

    k.*,

    p.kader_id AS profil_kader_id,

    p.no_hp,

    p.kesibukan,

    p.bidang_pekerjaan,

    p.tahun_dpmk,

    p.kesediaan,

    p.materi_json,

    p.catatan,

    p.version AS profil_version,

    p.updated_at AS profil_updated_at,

    (
      SELECT COUNT(*)
      FROM kader AS m
      WHERE m.pemandu_id = k.id
        AND m.status_kader <> 'Mutasi'
    ) AS jumlah_mentee

  FROM pemandu_aktif AS k

  LEFT JOIN profil_pemandu AS p
    ON p.kader_id = k.id
`

// ==========================================
// PAGINATION
// ==========================================

function getPagination(url) {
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

  return {
    page,

    limit,

    offset: (page - 1) * limit,
  }
}

// ==========================================
// FIND PEMANDU
// ==========================================

async function findPemandu(env, id) {
  return env.DB.prepare(
    `
    ${PEMANDU_SELECT}

    WHERE k.id = ?

    LIMIT 1
  `,
  )
    .bind(id)
    .first()
}

// ==========================================
// GET /api/pemandu
// ==========================================

async function getPemanduList(request, env) {
  const url = new URL(request.url)

  const { page, limit, offset } = getPagination(url)

  const search = (url.searchParams.get('search') || '').trim()

  const komisariat = url.searchParams.get('komisariat')

  const kampus = url.searchParams.get('kampus')

  const jenjang = url.searchParams.get('jenjang')

  const kesediaan = url.searchParams.get('kesediaan')

  const status = url.searchParams.get('status')

  const profil = url.searchParams.get('profil')

  const instruktur = url.searchParams.get('instruktur')

  const conditions = ['1 = 1']

  const params = []

  // ----------------------------------------
  // FILTER VALIDATION
  // ----------------------------------------

  if ([search, komisariat, kampus, kesediaan].some((value) => value && value.length > 255)) {
    throw new ApiError('Parameter pencarian terlalu panjang.')
  }

  if (jenjang && !['AB2', 'AB3'].includes(jenjang)) {
    throw new ApiError('Filter jenjang Pemandu tidak valid.')
  }

  if (status && !['Aktif', 'Kurang Aktif', 'Tidak Aktif', 'Belum Diverifikasi'].includes(status)) {
    throw new ApiError('Filter status tidak valid.')
  }

  if (profil && !['tersedia', 'belum'].includes(profil)) {
    throw new ApiError('Filter profil tidak valid.')
  }

  if (instruktur && !['true', 'false'].includes(instruktur)) {
    throw new ApiError('Filter Instruktur tidak valid.')
  }

  // ----------------------------------------
  // SEARCH AND FILTER
  // ----------------------------------------

  if (search) {
    const keyword = `%${search}%`

    conditions.push(`
      (
        k.nama LIKE ?
        OR k.kampus LIKE ?
        OR k.komisariat LIKE ?
        OR p.bidang_pekerjaan LIKE ?
      )
    `)

    params.push(keyword, keyword, keyword, keyword)
  }

  if (komisariat) {
    conditions.push('k.komisariat = ?')

    params.push(komisariat)
  }

  if (kampus) {
    conditions.push('k.kampus = ?')

    params.push(kampus)
  }

  if (jenjang) {
    conditions.push('k.jenjang = ?')

    params.push(jenjang)
  }

  if (status) {
    conditions.push('k.status_kader = ?')

    params.push(status)
  }

  if (kesediaan) {
    conditions.push('p.kesediaan = ?')

    params.push(kesediaan)
  }

  if (profil === 'tersedia') {
    conditions.push('p.kader_id IS NOT NULL')
  }

  if (profil === 'belum') {
    conditions.push('p.kader_id IS NULL')
  }

  if (instruktur) {
    conditions.push('k.is_instruktur = ?')

    params.push(instruktur === 'true' ? 1 : 0)
  }

  const where = conditions.join(' AND ')

  // ----------------------------------------
  // EXECUTE DATABASE QUERY
  // ----------------------------------------

  const [countResult, listResult] = await env.DB.batch([
    env.DB.prepare(
      `
        SELECT COUNT(*) AS total

        FROM pemandu_aktif AS k

        LEFT JOIN profil_pemandu AS p
          ON p.kader_id = k.id

        WHERE ${where}
      `,
    ).bind(...params),

    env.DB.prepare(
      `
        ${PEMANDU_SELECT}

        WHERE ${where}

        ORDER BY
          k.nama COLLATE NOCASE ASC,
          k.id ASC

        LIMIT ? OFFSET ?
      `,
    ).bind(...params, limit, offset),
  ])

  const total = Number(countResult.results[0]?.total || 0)

  return json({
    success: true,

    data: listResult.results.map(formatPemandu),

    pagination: {
      page,

      limit,

      total,

      totalPages: Math.ceil(total / limit),
    },
  })
}

// ==========================================
// GET /api/pemandu/:id
// ==========================================

async function getPemanduDetail(env, id) {
  const row = await findPemandu(env, id)

  if (!row) {
    throw new ApiError('Pemandu tidak ditemukan atau sudah tidak memiliki peran Pemandu.', 404)
  }

  return json({
    success: true,

    data: formatPemandu(row),
  })
}

// ==========================================
// GET /api/pemandu/:id/mentee
// ==========================================

async function getMenteeList(request, env, id) {
  const url = new URL(request.url)

  const { page, limit, offset } = getPagination(url)

  const [pemanduResult, countResult, listResult] = await env.DB.batch([
    env.DB.prepare(
      `
      SELECT id, nama
      FROM pemandu_aktif
      WHERE id = ?
    `,
    ).bind(id),

    env.DB.prepare(
      `
      SELECT COUNT(*) AS total
      FROM kader
      WHERE pemandu_id = ?
        AND status_kader <> 'Mutasi'
    `,
    ).bind(id),

    env.DB.prepare(
      `
      SELECT *
      FROM kader
      WHERE pemandu_id = ?
        AND status_kader <> 'Mutasi'

      ORDER BY
        nama COLLATE NOCASE ASC,
        id ASC

      LIMIT ? OFFSET ?
    `,
    ).bind(id, limit, offset),
  ])

  const pemandu = pemanduResult.results[0]

  if (!pemandu) {
    throw new ApiError('Pemandu tidak ditemukan.', 404)
  }

  const total = Number(countResult.results[0]?.total || 0)

  return json({
    success: true,

    pemandu: {
      id: pemandu.id,

      nama: pemandu.nama,
    },

    data: listResult.results.map(formatMentee),

    pagination: {
      page,

      limit,

      total,

      totalPages: Math.ceil(total / limit),
    },
  })
}

// ==========================================
// PROFILE VALIDATION
// ==========================================

function validateProfil(body, existing) {
  const input = {
    ...existing,

    ...body,
  }

  return {
    noHp: normalizePhone(input.noHp),

    kesibukan: normalizeText(input.kesibukan, 'Kesibukan', 255),

    bidangPekerjaan: normalizeText(input.bidangPekerjaan, 'Bidang pekerjaan', 255),

    tahunDpmk: normalizeYear(input.tahunDpmk),

    kesediaan: normalizeText(input.kesediaan, 'Kesediaan', 100),

    materi: normalizeMateri(input.materi),

    catatan: normalizeText(input.catatan, 'Catatan', 3000),
  }
}

function profilValues(data) {
  return [
    data.noHp,

    data.kesibukan,

    data.bidangPekerjaan,

    data.tahunDpmk,

    data.kesediaan,

    JSON.stringify(data.materi),

    data.catatan,
  ]
}

// ==========================================
// PATCH /api/pemandu/:id/profil
// ==========================================

async function updateProfil(request, env, user, id) {
  const body = await readBody(request)

  if (!Number.isInteger(body.version) || body.version < 0) {
    throw new ApiError('Version profil wajib disertakan.')
  }

  if (Object.keys(body).length < 2) {
    throw new ApiError('Tidak ada data profil yang diperbarui.')
  }

  const row = await findPemandu(env, id)

  if (!row) {
    throw new ApiError('Pemandu tidak ditemukan.', 404)
  }

  const oldProfil = formatProfil(row)

  const profilExists = row.profil_kader_id != null

  if (body.version !== oldProfil.version) {
    throw new ApiError('Profil telah berubah. Muat ulang sebelum mengedit.', 409)
  }

  const data = validateProfil(body, oldProfil)

  const now = new Date().toISOString()

  const newProfil = {
    ...data,

    version: oldProfil.version + 1,

    updatedAt: now,
  }

  // ----------------------------------------
  // CREATE PROFILE
  // ----------------------------------------

  if (!profilExists) {
    const results = await env.DB.batch([
      // Audit hanya dibuat apabila profil
      // belum tersedia dan kader masih Pemandu.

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
          ?,
          'profil_pemandu',
          ?,
          'CREATE',
          NULL,
          ?
        WHERE EXISTS (
          SELECT 1
          FROM pemandu_aktif
          WHERE id = ?
        )
        AND NOT EXISTS (
          SELECT 1
          FROM profil_pemandu
          WHERE kader_id = ?
        )
      `,
      ).bind(user.id, id, JSON.stringify(newProfil), id, id),

      env.DB.prepare(
        `
        INSERT INTO profil_pemandu (
          kader_id,
          no_hp,
          kesibukan,
          bidang_pekerjaan,
          tahun_dpmk,
          kesediaan,
          materi_json,
          catatan,
          version,
          updated_at
        )
        SELECT
          ?, ?, ?, ?, ?, ?, ?, ?, 1, ?
        WHERE EXISTS (
          SELECT 1
          FROM pemandu_aktif
          WHERE id = ?
        )
        AND NOT EXISTS (
          SELECT 1
          FROM profil_pemandu
          WHERE kader_id = ?
        )
      `,
      ).bind(id, ...profilValues(data), now, id, id),
    ])

    if (results[1].meta.changes !== 1) {
      throw new ApiError('Profil atau status Pemandu telah berubah. Muat ulang data.', 409)
    }

    return json(
      {
        success: true,

        message: 'Profil Pemandu berhasil dibuat.',

        data: {
          kaderId: id,

          profil: newProfil,
        },
      },
      201,
    )
  }

  // ----------------------------------------
  // UPDATE PROFILE
  // ----------------------------------------

  const condition = `
    kader_id = ?
    AND version = ?
    AND EXISTS (
      SELECT 1
      FROM pemandu_aktif
      WHERE id = ?
    )
  `

  const conditionValues = [id, oldProfil.version, id]

  const results = await env.DB.batch([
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
        ?,
        'profil_pemandu',
        kader_id,
        'UPDATE',
        ?,
        ?
      FROM profil_pemandu
      WHERE ${condition}
    `,
    ).bind(user.id, JSON.stringify(oldProfil), JSON.stringify(newProfil), ...conditionValues),

    env.DB.prepare(
      `
      UPDATE profil_pemandu
      SET
        no_hp = ?,
        kesibukan = ?,
        bidang_pekerjaan = ?,
        tahun_dpmk = ?,
        kesediaan = ?,
        materi_json = ?,
        catatan = ?,
        version = version + 1,
        updated_at = ?
      WHERE ${condition}
    `,
    ).bind(...profilValues(data), now, ...conditionValues),
  ])

  if (results[1].meta.changes !== 1) {
    throw new ApiError('Profil atau status Pemandu telah berubah. Muat ulang data.', 409)
  }

  return json({
    success: true,

    message: 'Profil Pemandu berhasil diperbarui.',

    data: {
      kaderId: id,

      profil: newProfil,
    },
  })
}

// ==========================================
// MAIN PEMANDU ROUTER
// ==========================================

export async function handlePemanduRoutes(request, env, user) {
  const url = new URL(request.url)

  const path = url.pathname

  const method = request.method

  const isCollection = path === '/api/pemandu'

  const detailMatch = path.match(/^\/api\/pemandu\/([^/]+)$/)

  const menteeMatch = path.match(/^\/api\/pemandu\/([^/]+)\/mentee$/)

  const profilMatch = path.match(/^\/api\/pemandu\/([^/]+)\/profil$/)

  if (!isCollection && !detailMatch && !menteeMatch && !profilMatch) {
    return null
  }

  // ----------------------------------------
  // AUTHENTICATION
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
    const match = detailMatch || menteeMatch || profilMatch

    const id = match ? decodeURIComponent(match[1]) : null

    if (id !== null && (!id.trim() || id.length > 100 || id.includes('/'))) {
      throw new ApiError('ID Pemandu tidak valid.')
    }

    // --------------------------------------
    // READ ACCESS
    // --------------------------------------

    if (method === 'GET') {
      if (isCollection) {
        return await getPemanduList(request, env)
      }

      if (detailMatch) {
        return await getPemanduDetail(env, id)
      }

      if (menteeMatch) {
        return await getMenteeList(request, env, id)
      }
    }

    // --------------------------------------
    // EDIT PROFILE
    // --------------------------------------

    if (method === 'PATCH' && profilMatch) {
      if (!EDIT_ROLES.includes(user.role)) {
        throw new ApiError('Pengguna tidak memiliki izin mengubah profil Pemandu.', 403)
      }

      const origin = request.headers.get('Origin')

      if (origin && origin !== url.origin) {
        throw new ApiError('Origin tidak diizinkan.', 403)
      }

      return await updateProfil(request, env, user, id)
    }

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

        500: 'Internal Server Error',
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

    throw error
  }
}
