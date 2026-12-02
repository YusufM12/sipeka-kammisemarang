/**
 * ==========================================
 * SIPEKA - AUTENTIKASI (email + password)
 * ==========================================
 *
 * - Password: PBKDF2-SHA256, salt acak 16 byte per pengguna.
 *   Format tersimpan: pbkdf2_sha256$<iterasi>$<salt b64>$<hash b64>
 *   Iterasi dapat dinaikkan lewat env PASSWORD_ITERATIONS; hash lama
 *   otomatis diperbarui saat pengguna berhasil login.
 *   Catatan biaya CPU (diukur di workerd): ~0,47 ms per 1.000 iterasi.
 *   Paket Workers Free (10 ms CPU/request) -> default 15.000.
 *   Paket Paid -> disarankan 100.000 (batas maksimum WebCrypto Workers).
 *
 * - Sesi: token acak 32 byte di cookie HttpOnly + Secure + SameSite=Strict.
 *   Database hanya menyimpan SHA-256 token. Kedaluwarsa jika tidak aktif
 *   12 jam, dan maksimal 7 hari sejak login.
 */

export const SESSION_COOKIE = 'sipeka_session'

const DEFAULT_ITERATIONS = 15000

const MAX_ITERATIONS = 100000

const IDLE_MS = 12 * 3600 * 1000

const ABSOLUTE_MS = 7 * 24 * 3600 * 1000

const TOUCH_INTERVAL_MS = 5 * 60 * 1000

export const MAX_FAILED_LOGIN = 5

export const LOCK_MS = 15 * 60 * 1000

const encoder = new TextEncoder()

// ------------------------------------------
// Encoding helpers
// ------------------------------------------

function toBase64(bytes) {
  let binary = ''

  for (const b of bytes) binary += String.fromCharCode(b)

  return btoa(binary)
}

function fromBase64(text) {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
}

function toHex(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function toBase64Url(bytes) {
  return toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false

  let diff = 0

  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]

  return diff === 0
}

// ------------------------------------------
// Password
// ------------------------------------------

export function configuredIterations(env) {
  const value = Number(env?.PASSWORD_ITERATIONS || DEFAULT_ITERATIONS)

  if (!Number.isInteger(value) || value < 10000) return DEFAULT_ITERATIONS

  return Math.min(value, MAX_ITERATIONS)
}

async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])

  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256)

  return new Uint8Array(bits)
}

export async function hashPassword(password, iterations) {
  const salt = crypto.getRandomValues(new Uint8Array(16))

  const hash = await derive(password, salt, iterations)

  return `pbkdf2_sha256$${iterations}$${toBase64(salt)}$${toBase64(hash)}`
}

/** @returns {Promise<{ valid: boolean, iterations: number }>} */
export async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$')

  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') {
    return { valid: false, iterations: 0 }
  }

  const iterations = Number(parts[1])

  const hash = await derive(password, fromBase64(parts[2]), iterations)

  return { valid: timingSafeEqual(hash, fromBase64(parts[3])), iterations }
}

// Dipakai saat email tidak ditemukan, agar waktu respons tidak membocorkan
// apakah email terdaftar.
export async function dummyVerify(password, iterations) {
  await derive(password || 'x', new Uint8Array(16), iterations)
}

/** Kebijakan password. Mengembalikan pesan error atau null. */
export function passwordPolicyError(password) {
  if (typeof password !== 'string') return 'Password wajib diisi.'

  if (password.length < 10) return 'Password minimal 10 karakter.'

  if (password.length > 128) return 'Password maksimal 128 karakter.'

  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Password harus mengandung huruf dan angka.'

  return null
}

// ------------------------------------------
// Session
// ------------------------------------------

async function sha256Hex(text) {
  return toHex(await crypto.subtle.digest('SHA-256', encoder.encode(text)))
}

export function readSessionToken(request) {
  const cookie = request.headers.get('Cookie') || ''

  for (const part of cookie.split(';')) {
    const [name, ...rest] = part.trim().split('=')

    if (name === SESSION_COOKIE) return rest.join('=') || null
  }

  return null
}

export function sessionCookie(token, maxAgeSeconds) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAgeSeconds}`
}

export function clearSessionCookie() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`
}

/** Membuat sesi baru. Mengembalikan { token, cookie }. */
export async function createSession(env, userId, userAgent) {
  const token = toBase64Url(crypto.getRandomValues(new Uint8Array(32)))

  const id = await sha256Hex(token)

  const now = Date.now()

  await env.DB.prepare(
    `
    INSERT INTO sessions (id, user_id, created_at, expires_at, last_seen_at, user_agent)
    VALUES (?, ?, ?, ?, ?, ?)
  `,
  )
    .bind(
      id,
      userId,
      new Date(now).toISOString(),
      new Date(now + IDLE_MS).toISOString(),
      new Date(now).toISOString(),
      String(userAgent || '').slice(0, 300),
    )
    .run()

  return { token, cookie: sessionCookie(token, Math.floor(ABSOLUTE_MS / 1000)) }
}

/**
 * Mencari pengguna dari cookie sesi. Sesi kedaluwarsa atau akun nonaktif
 * diperlakukan sebagai tidak login. Masa aktif diperpanjang (sliding) tanpa
 * melewati batas absolut.
 */
export async function getSessionUser(env, request) {
  const token = readSessionToken(request)

  if (!token || token.length > 100) return null

  const id = await sha256Hex(token)

  const now = Date.now()

  const row = await env.DB.prepare(
    `
    SELECT
      s.id AS session_id, s.created_at AS session_created, s.expires_at, s.last_seen_at,
      u.id, u.kader_id, u.nama_akun, u.jabatan, u.komisariat, u.email, u.role, u.is_active,
      u.must_change_password, (u.password_hash IS NOT NULL) AS has_password
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.id = ?
    LIMIT 1
  `,
  )
    .bind(id)
    .first()

  if (!row) return null

  if (Date.parse(row.expires_at) <= now || Number(row.is_active) !== 1) {
    await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(id).run()

    return null
  }

  if (now - Date.parse(row.last_seen_at) > TOUCH_INTERVAL_MS) {
    const absolute = Date.parse(row.session_created) + ABSOLUTE_MS

    await env.DB.prepare('UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?')
      .bind(new Date(now).toISOString(), new Date(Math.min(now + IDLE_MS, absolute)).toISOString(), id)
      .run()
  }

  return { ...row, auth_method: 'session' }
}

export async function deleteSession(env, request) {
  const token = readSessionToken(request)

  if (!token || token.length > 100) return

  await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(await sha256Hex(token)).run()
}

export async function currentSessionId(request) {
  const token = readSessionToken(request)

  return token ? sha256Hex(token) : null
}
