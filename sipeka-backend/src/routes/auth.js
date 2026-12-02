/**
 * ==========================================
 * SIPEKA - AUTH API
 * ==========================================
 *
 * POST /api/auth/login      { email, password }        (tanpa login)
 * POST /api/auth/logout                                (sesi aktif)
 * POST /api/auth/password   { passwordLama, passwordBaru } (sesi aktif)
 *
 * Keamanan:
 * - Pesan gagal login seragam ("Email atau password salah").
 * - Akun dikunci 15 menit setelah 5 kali gagal berturut-turut.
 * - Login berhasil menghapus penguncian & menyegarkan hash bila iterasi
 *   konfigurasi lebih tinggi dari hash tersimpan.
 * - Ganti password menghapus sesi lain milik pengguna tersebut.
 */

import {
  LOCK_MS,
  MAX_FAILED_LOGIN,
  clearSessionCookie,
  configuredIterations,
  createSession,
  currentSessionId,
  deleteSession,
  dummyVerify,
  hashPassword,
  passwordPolicyError,
  verifyPassword,
} from '../auth.js'

const MAX_BODY_SIZE = 4096

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    status,

    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  })
}

class ApiError extends Error {
  constructor(message, status = 400) {
    super(message)

    this.status = status
  }
}

const ERROR_NAMES = { 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 405: 'Method Not Allowed', 413: 'Payload Too Large', 415: 'Unsupported Media Type', 429: 'Too Many Requests' }

async function readBody(request, allowed) {
  const contentType = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase()

  if (contentType !== 'application/json') throw new ApiError('Content-Type harus application/json.', 415)

  const raw = await request.text()

  if (raw.length > MAX_BODY_SIZE) throw new ApiError('Ukuran request terlalu besar.', 413)

  let body

  try {
    body = JSON.parse(raw)
  } catch {
    throw new ApiError('Format JSON tidak valid.')
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError('Request harus berupa objek JSON.')

  for (const key of Object.keys(body)) {
    if (!allowed.includes(key)) throw new ApiError(`Field ${key} tidak dikenali.`)
  }

  return body
}

// ------------------------------------------
// LOGIN
// ------------------------------------------

const GAGAL = 'Email atau password salah.'

async function login(request, env) {
  const body = await readBody(request, ['email', 'password'])

  const email = String(body.email || '').trim().toLowerCase()

  const password = typeof body.password === 'string' ? body.password : ''

  if (!email || !password || email.length > 254 || password.length > 128) throw new ApiError(GAGAL, 401)

  const iterations = configuredIterations(env)

  const user = await env.DB.prepare(
    `
    SELECT id, email, role, is_active, password_hash, failed_login_count, locked_until, must_change_password
    FROM users WHERE lower(email) = ? LIMIT 1
  `,
  )
    .bind(email)
    .first()

  if (!user || !user.password_hash || Number(user.is_active) !== 1) {
    await dummyVerify(password, iterations)

    throw new ApiError(GAGAL, 401)
  }

  const now = Date.now()

  if (user.locked_until && Date.parse(user.locked_until) > now) {
    const menit = Math.ceil((Date.parse(user.locked_until) - now) / 60000)

    throw new ApiError(`Terlalu banyak percobaan gagal. Coba lagi dalam ${menit} menit atau hubungi Super Admin.`, 429)
  }

  const { valid, iterations: storedIterations } = await verifyPassword(password, user.password_hash)

  if (!valid) {
    const failed = Number(user.failed_login_count || 0) + 1

    const lock = failed >= MAX_FAILED_LOGIN

    await env.DB.prepare('UPDATE users SET failed_login_count = ?, locked_until = ? WHERE id = ?')
      .bind(lock ? 0 : failed, lock ? new Date(now + LOCK_MS).toISOString() : null, user.id)
      .run()

    throw new ApiError(GAGAL, 401)
  }

  const statements = [env.DB.prepare('UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE id = ?').bind(user.id)]

  // Perbarui hash bila konfigurasi iterasi dinaikkan.
  if (storedIterations < iterations) {
    statements.push(env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(await hashPassword(password, iterations), user.id))
  }

  // Bersihkan sesi kedaluwarsa milik pengguna ini.
  statements.push(env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?').bind(user.id, new Date(now).toISOString()))

  await env.DB.batch(statements)

  const { cookie } = await createSession(env, user.id, request.headers.get('User-Agent'))

  return json(
    { success: true, message: 'Login berhasil.', data: { mustChangePassword: Number(user.must_change_password) === 1 } },
    200,
    { 'Set-Cookie': cookie },
  )
}

// ------------------------------------------
// LOGOUT
// ------------------------------------------

async function logout(request, env) {
  await deleteSession(env, request)

  return json({ success: true, message: 'Anda telah keluar.' }, 200, { 'Set-Cookie': clearSessionCookie() })
}

// ------------------------------------------
// GANTI PASSWORD (pengguna sendiri)
// ------------------------------------------

async function gantiPassword(request, env, user) {
  if (!user) throw new ApiError('Pengguna belum terautentikasi.', 401)

  const body = await readBody(request, ['passwordLama', 'passwordBaru'])

  const row = await env.DB.prepare('SELECT password_hash FROM users WHERE id = ?').bind(user.id).first()

  // Akun yang belum punya password (masa transisi Cloudflare Access) tidak
  // perlu password lama.
  if (row?.password_hash) {
    const { valid } = await verifyPassword(String(body.passwordLama || ''), row.password_hash)

    if (!valid) throw new ApiError('Password lama salah.', 400)
  }

  const policy = passwordPolicyError(body.passwordBaru)

  if (policy) throw new ApiError(policy)

  if (body.passwordBaru === body.passwordLama) throw new ApiError('Password baru harus berbeda dari password lama.')

  const now = new Date().toISOString()

  const sessionId = await currentSessionId(request)

  await env.DB.batch([
    env.DB.prepare(
      'UPDATE users SET password_hash = ?, password_updated_at = ?, must_change_password = 0, failed_login_count = 0, locked_until = NULL WHERE id = ?',
    ).bind(await hashPassword(body.passwordBaru, configuredIterations(env)), now, user.id),

    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND id IS NOT ?').bind(user.id, sessionId),

    env.DB.prepare(
      `INSERT INTO audit_log (actor_user_id, entity_type, entity_id, action, before_json, after_json) VALUES (?, 'user', ?, 'PASSWORD_CHANGE', NULL, ?)`,
    ).bind(user.id, user.id, JSON.stringify({ at: now })),
  ])

  return json({ success: true, message: 'Password berhasil diganti.' })
}

// ------------------------------------------
// ROUTER
// ------------------------------------------

export async function handleAuthRoutes(request, env, user) {
  const url = new URL(request.url)

  const match = url.pathname.match(/^\/api\/auth\/(login|logout|password)$/)

  if (!match) return null

  try {
    if (request.method !== 'POST') throw new ApiError('Metode tidak tersedia pada endpoint ini.', 405)

    if (match[1] === 'login') return await login(request, env)

    if (match[1] === 'logout') return await logout(request, env)

    return await gantiPassword(request, env, user)
  } catch (error) {
    if (error instanceof ApiError) {
      return json({ error: ERROR_NAMES[error.status] || 'Request Error', message: error.message }, error.status)
    }

    throw error
  }
}
