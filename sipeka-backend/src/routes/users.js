/**
 * ==========================================
 * SIPEKA - MANAJEMEN PENGGUNA API
 * Version 1.1 (Tahap 2D)
 * ==========================================
 *
 * GET   /api/users
 * GET   /api/users/:id
 * POST  /api/users
 * PATCH /api/users/:id
 *
 * Akses: hanya super_admin.
 * DELETE tidak tersedia (akun hanya dinonaktifkan).
 *
 * MODEL AKUN (keputusan Product Owner)
 * ------------------------------------------
 * Akun = email kelembagaan + role, dengan nama akun yang
 * mudah dibaca (mis. "ketumda"). Akun tidak terhubung ke
 * data kader. Serah terima jabatan diurus Product Owner
 * di luar aplikasi; role ditentukan oleh email.
 *
 * Membutuhkan migration 0004_users_management.sql.
 *
 * ATOMICITY: pola Tahap 2A. Audit ditulis lebih dulu
 * dengan kondisi WHERE yang identik dengan statement
 * tulis. Trigger 0004 melindungi Super Admin terakhir
 * dan mencegah penghapusan akun.
 */

import { configuredIterations, hashPassword, passwordPolicyError } from '../auth.js'

// ==========================================
// CONFIGURATION
// ==========================================

const VALID_ROLES = ['super_admin', 'admin', 'member']

const MANAGE_ROLES = ['super_admin']

const MAX_BODY_SIZE = 8192

const CREATE_FIELDS = ['namaAkun', 'jabatan', 'komisariat', 'email', 'role', 'isActive', 'password']

const UPDATE_FIELDS = ['jabatan', 'komisariat', 'email', 'role', 'isActive', 'version']

// Nama tampilan akun, mis. "Kaderisasi Fatahillah" (huruf, angka, spasi, . - ( ) & ').
const NAMA_AKUN_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} .\-()&']{1,98}[\p{L}\p{N})]$/u

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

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
      throw new ApiError(
        key === 'namaAkun'
          ? 'Nama akun tidak dapat diubah.'
          : `Field ${key} tidak dikenali.`,
      )
    }
  }

  return body
}

// ==========================================
// NORMALIZATION
// ==========================================

function normalizeNamaAkun(value) {
  if (typeof value !== 'string') {
    throw new ApiError('Nama akun wajib diisi.')
  }

  const nama = value.trim().replace(/\s+/g, ' ')

  if (!NAMA_AKUN_PATTERN.test(nama)) {
    throw new ApiError('Nama akun 3-100 karakter (huruf, angka, spasi), contoh: Kaderisasi Fatahillah.')
  }

  return nama
}

function normalizeJabatan(value) {
  if (value === null || value === undefined) {
    return null
  }

  if (typeof value !== 'string') {
    throw new ApiError('Jabatan harus berupa teks.')
  }

  const jabatan = value.trim()

  if (jabatan.length > 100) {
    throw new ApiError('Jabatan terlalu panjang.')
  }

  return jabatan || null
}

function normalizeKomisariat(value) {
  if (value === null || value === undefined) {
    return null
  }

  if (typeof value !== 'string') {
    throw new ApiError('Komisariat harus berupa teks.')
  }

  const komisariat = value.trim()

  if (komisariat.length > 255) {
    throw new ApiError('Komisariat terlalu panjang.')
  }

  return komisariat || null
}

// Akun Member mewakili satu komisariat (Tahap 2E).
function validateRoleKomisariat(data) {
  if (data.role === 'member' && !data.komisariat) {
    throw new ApiError('Akun Member wajib memiliki komisariat.')
  }
}

function normalizeEmail(value) {
  if (typeof value !== 'string') {
    throw new ApiError('Email wajib diisi.')
  }

  const email = value.trim().toLowerCase()

  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw new ApiError('Format email tidak valid.')
  }

  return email
}

function normalizeRole(value) {
  if (!VALID_ROLES.includes(value)) {
    throw new ApiError('Role tidak valid. Pilihan: super_admin, admin, member.')
  }

  return value
}

function normalizeActive(value) {
  if (value === true || value === 1) return true

  if (value === false || value === 0) return false

  throw new ApiError('isActive harus bernilai true atau false.')
}

// ==========================================
// FORMATTER
// ==========================================

const USER_SELECT = `
  SELECT
    id,
    nama_akun,
    jabatan,
    komisariat,
    email,
    role,
    is_active,
    (password_hash IS NOT NULL) AS has_password,
    must_change_password,
    locked_until,
    version,
    created_at,
    updated_at
  FROM users
`

function formatUser(row) {
  return {
    id: row.id,

    namaAkun: row.nama_akun,

    jabatan: row.jabatan,

    komisariat: row.komisariat,

    email: row.email,

    role: row.role,

    isActive: Number(row.is_active) === 1,

    hasPassword: Number(row.has_password) === 1,

    mustChangePassword: Number(row.must_change_password) === 1,

    lockedUntil: row.locked_until && Date.parse(row.locked_until) > Date.now() ? row.locked_until : null,

    version: Number(row.version),

    createdAt: row.created_at,

    updatedAt: row.updated_at,
  }
}

function auditUser(data) {
  return {
    id: data.id,
    namaAkun: data.namaAkun,
    jabatan: data.jabatan,
    komisariat: data.komisariat,
    email: data.email,
    role: data.role,
    isActive: data.isActive,
    version: data.version,
  }
}

// ==========================================
// DATABASE HELPERS
// ==========================================

async function findUser(env, id) {
  return env.DB.prepare(`${USER_SELECT} WHERE id = ? LIMIT 1`).bind(id).first()
}

async function validateLastSuperAdmin(env, existing, role, isActive) {
  const demoted =
    existing.role === 'super_admin' &&
    Number(existing.is_active) === 1 &&
    (role !== 'super_admin' || !isActive)

  if (!demoted) return

  const other = await env.DB.prepare(
    `
    SELECT COUNT(*) AS n
    FROM users
    WHERE role = 'super_admin'
      AND is_active = 1
      AND id <> ?
  `,
  )
    .bind(existing.id)
    .first()

  if (Number(other?.n || 0) === 0) {
    throw new ApiError('Super Admin aktif terakhir tidak dapat diturunkan atau dinonaktifkan.', 409)
  }
}

function mapDatabaseError(error) {
  const message = String(error?.message || '')

  if (message.includes('UNIQUE constraint failed') && message.includes('email')) {
    return new ApiError('Email sudah digunakan oleh akun lain.', 409)
  }

  if (message.includes('UNIQUE constraint failed') && message.includes('nama_akun')) {
    return new ApiError('Nama akun sudah digunakan.', 409)
  }

  const invariant = message.match(/SIPEKA_INVARIANT: ([^:]+?\.)(?: ([^:]+?\.))?/)

  if (invariant) {
    return new ApiError([invariant[1], invariant[2]].filter(Boolean).join(' '), 409)
  }

  return null
}

// ==========================================
// GET /api/users
// ==========================================

async function listUsers(url, env) {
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

  const role = url.searchParams.get('role')

  const active = url.searchParams.get('active')

  if (search.length > 255) {
    throw new ApiError('Parameter pencarian terlalu panjang.')
  }

  if (role && !VALID_ROLES.includes(role)) {
    throw new ApiError('Filter role tidak valid.')
  }

  if (active && !['true', 'false'].includes(active)) {
    throw new ApiError('Filter active tidak valid.')
  }

  const conditions = ['1 = 1']

  const params = []

  if (search) {
    conditions.push(`
      (
        instr(lower(COALESCE(nama_akun, '')), lower(?)) > 0
        OR instr(lower(COALESCE(jabatan, '')), lower(?)) > 0
        OR instr(lower(COALESCE(komisariat, '')), lower(?)) > 0
        OR instr(lower(email), lower(?)) > 0
      )
    `)

    params.push(search, search, search, search)
  }

  if (role) {
    conditions.push('role = ?')

    params.push(role)
  }

  if (active) {
    conditions.push('is_active = ?')

    params.push(active === 'true' ? 1 : 0)
  }

  const where = conditions.join(' AND ')

  const offset = (page - 1) * limit

  const [countResult, listResult] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS total FROM users WHERE ${where}`).bind(...params),

    env.DB.prepare(
      `
      ${USER_SELECT}
      WHERE ${where}
      ORDER BY
        CASE role WHEN 'super_admin' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,
        nama_akun COLLATE NOCASE ASC,
        id ASC
      LIMIT ? OFFSET ?
    `,
    ).bind(...params, limit, offset),
  ])

  const total = Number(countResult.results[0]?.total || 0)

  return json({
    success: true,

    data: listResult.results.map(formatUser),

    pagination: {
      page,

      limit,

      total,

      totalPages: Math.ceil(total / limit),
    },
  })
}

// ==========================================
// GET /api/users/:id
// ==========================================

async function getUserDetail(env, id) {
  const row = await findUser(env, id)

  if (!row) {
    throw new ApiError('Akun tidak ditemukan.', 404)
  }

  return json({
    success: true,

    data: formatUser(row),
  })
}

// ==========================================
// POST /api/users
// ==========================================

async function createUser(request, env, actor) {
  const body = await readBody(request, CREATE_FIELDS)

  const data = {
    id: crypto.randomUUID(),

    namaAkun: normalizeNamaAkun(body.namaAkun),

    jabatan: normalizeJabatan(body.jabatan),

    komisariat: normalizeKomisariat(body.komisariat),

    email: normalizeEmail(body.email),

    role: normalizeRole(body.role),

    isActive: body.isActive === undefined ? true : normalizeActive(body.isActive),

    version: 1,
  }

  validateRoleKomisariat(data)

  let passwordHash = null

  if (body.password !== undefined && body.password !== null && body.password !== '') {
    const policy = passwordPolicyError(body.password)

    if (policy) throw new ApiError(policy)

    passwordHash = await hashPassword(body.password, configuredIterations(env))
  }

  const duplicate = await env.DB.prepare('SELECT 1 FROM users WHERE lower(nama_akun) = lower(?) LIMIT 1').bind(data.namaAkun).first()

  if (duplicate) throw new ApiError('Nama akun sudah digunakan.', 409)

  const now = new Date().toISOString()

  try {
    await env.DB.batch([
      env.DB.prepare(
        `
        INSERT INTO users (
          id,
          nama_akun,
          jabatan,
          komisariat,
          email,
          role,
          is_active,
          version,
          created_at,
          updated_at,
          password_hash,
          password_updated_at,
          must_change_password
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 1, ?8, ?8, ?9, ?10, ?11)
      `,
      ).bind(
        data.id,
        data.namaAkun,
        data.jabatan,
        data.komisariat,
        data.email,
        data.role,
        Number(data.isActive),
        now,
        passwordHash,
        passwordHash ? now : null,
        // Password awal dari Super Admin bersifat sementara.
        passwordHash ? 1 : 0,
      ),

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
        VALUES (?, 'user', ?, 'CREATE', NULL, ?)
      `,
      ).bind(actor.id, data.id, JSON.stringify(auditUser(data))),
    ])
  } catch (error) {
    throw mapDatabaseError(error) || error
  }

  return json(
    {
      success: true,

      message:
        'Akun berhasil dibuat. Pastikan email juga diizinkan pada kebijakan Cloudflare Access.',

      data: formatUser(await findUser(env, data.id)),
    },
    201,
  )
}

// ==========================================
// PATCH /api/users/:id
// ==========================================

async function updateUser(request, env, actor, id) {
  const body = await readBody(request, UPDATE_FIELDS)

  if (!Number.isInteger(body.version) || body.version < 1) {
    throw new ApiError('Version data wajib disertakan.')
  }

  if (Object.keys(body).length < 2) {
    throw new ApiError('Tidak ada data yang diperbarui.')
  }

  const existing = await findUser(env, id)

  if (!existing) {
    throw new ApiError('Akun tidak ditemukan.', 404)
  }

  if (body.version !== Number(existing.version)) {
    throw new ApiError('Data akun telah berubah. Muat ulang sebelum mengedit.', 409)
  }

  const oldData = auditUser({
    id: existing.id,
    namaAkun: existing.nama_akun,
    jabatan: existing.jabatan,
    komisariat: existing.komisariat,
    email: existing.email,
    role: existing.role,
    isActive: Number(existing.is_active) === 1,
    version: Number(existing.version),
  })

  const data = {
    ...oldData,

    ...(body.jabatan !== undefined && { jabatan: normalizeJabatan(body.jabatan) }),

    ...(body.komisariat !== undefined && { komisariat: normalizeKomisariat(body.komisariat) }),

    ...(body.email !== undefined && { email: normalizeEmail(body.email) }),

    ...(body.role !== undefined && { role: normalizeRole(body.role) }),

    ...(body.isActive !== undefined && { isActive: normalizeActive(body.isActive) }),

    version: oldData.version + 1,
  }

  // Pencegahan mengunci diri sendiri.
  if (id === actor.id) {
    if (data.role !== oldData.role) {
      throw new ApiError('Tidak dapat mengubah role akun sendiri.', 403)
    }

    if (!data.isActive) {
      throw new ApiError('Tidak dapat menonaktifkan akun sendiri.', 403)
    }

    if (data.email !== oldData.email) {
      throw new ApiError('Tidak dapat mengubah email login akun sendiri.', 403)
    }
  }

  validateRoleKomisariat(data)

  await validateLastSuperAdmin(env, existing, data.role, data.isActive)

  const now = new Date().toISOString()

  // Kondisi identik untuk audit dan update.
  // ?1 id, ?2 version lama, ?3 role baru, ?4 isActive baru.
  const condition = `
    id = ?1
    AND version = ?2
    AND NOT (
      role = 'super_admin'
      AND is_active = 1
      AND (?3 <> 'super_admin' OR ?4 = 0)
      AND NOT EXISTS (
        SELECT 1 FROM users AS o
        WHERE o.role = 'super_admin'
          AND o.is_active = 1
          AND o.id <> ?1
      )
    )
  `

  const conditionValues = [id, oldData.version, data.role, Number(data.isActive)]

  let results

  try {
    results = await env.DB.batch([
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
        SELECT ?5, 'user', id, 'UPDATE', ?6, ?7
        FROM users
        WHERE ${condition}
      `,
      ).bind(...conditionValues, actor.id, JSON.stringify(oldData), JSON.stringify(data)),

      env.DB.prepare(
        `
        UPDATE users
        SET
          jabatan = ?5,
          email = ?6,
          komisariat = ?8,
          role = ?3,
          is_active = ?4,
          version = version + 1,
          updated_at = ?7
        WHERE ${condition}
      `,
      ).bind(...conditionValues, data.jabatan, data.email, now, data.komisariat),
    ])
  } catch (error) {
    throw mapDatabaseError(error) || error
  }

  if (results[1].meta.changes !== 1) {
    throw new ApiError('Data akun telah berubah. Muat ulang dan coba lagi.', 409)
  }

  return json({
    success: true,

    message: 'Akun berhasil diperbarui.',

    data: formatUser(await findUser(env, id)),
  })
}

// ==========================================
// POST /api/users/:id/password (reset oleh Super Admin)
// ==========================================
// Password baru bersifat sementara: pengguna wajib menggantinya saat login.
// Semua sesi pengguna tersebut dihentikan & penguncian dibuka.

async function resetPassword(request, env, actor, id) {
  const body = await readBody(request, ['passwordBaru'])

  const policy = passwordPolicyError(body.passwordBaru)

  if (policy) throw new ApiError(policy)

  const existing = await findUser(env, id)

  if (!existing) throw new ApiError('Akun tidak ditemukan.', 404)

  if (id === actor.id) throw new ApiError('Gunakan menu Ganti Password untuk akun sendiri.', 403)

  const now = new Date().toISOString()

  await env.DB.batch([
    env.DB.prepare(
      `UPDATE users SET password_hash = ?, password_updated_at = ?, must_change_password = 1,
         failed_login_count = 0, locked_until = NULL, updated_at = ? WHERE id = ?`,
    ).bind(await hashPassword(body.passwordBaru, configuredIterations(env)), now, now, id),

    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id),

    env.DB.prepare(
      `INSERT INTO audit_log (actor_user_id, entity_type, entity_id, action, before_json, after_json) VALUES (?, 'user', ?, 'PASSWORD_RESET', NULL, ?)`,
    ).bind(actor.id, id, JSON.stringify({ at: now })),
  ])

  return json({
    success: true,

    message: 'Password direset. Pengguna wajib menggantinya saat login berikutnya.',

    data: formatUser(await findUser(env, id)),
  })
}

// ==========================================
// USERS ROUTER
// ==========================================

export async function handleUserRoutes(request, env, user) {
  const url = new URL(request.url)

  const path = url.pathname

  const method = request.method

  const isCollection = path === '/api/users'

  const detailMatch = path.match(/^\/api\/users\/([^/]+)$/)

  const passwordMatch = path.match(/^\/api\/users\/([^/]+)\/password$/)

  if (!isCollection && !detailMatch && !passwordMatch) {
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
    if (!MANAGE_ROLES.includes(user.role)) {
      throw new ApiError('Hanya Super Admin yang dapat mengelola akun.', 403)
    }

    const idMatch = detailMatch || passwordMatch

    const id = idMatch ? decodeURIComponent(idMatch[1]) : null

    if (passwordMatch) {
      if (method !== 'POST') throw new ApiError('Metode tidak tersedia pada endpoint ini.', 405)

      if (!id.trim() || id.length > 100) throw new ApiError('ID akun tidak valid.')

      return await resetPassword(request, env, user, id)
    }

    if (id !== null && (!id.trim() || id.length > 100 || id.includes('/'))) {
      throw new ApiError('ID akun tidak valid.')
    }

    if (method === 'GET') {
      return isCollection ? await listUsers(url, env) : await getUserDetail(env, id)
    }

    if ((method === 'POST' && isCollection) || (method === 'PATCH' && detailMatch)) {
      const origin = request.headers.get('Origin')

      if (origin && origin !== url.origin) {
        throw new ApiError('Origin tidak diizinkan.', 403)
      }

      return method === 'POST'
        ? await createUser(request, env, user)
        : await updateUser(request, env, user, id)
    }

    throw new ApiError('Metode tidak tersedia pada endpoint ini.', 405)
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
