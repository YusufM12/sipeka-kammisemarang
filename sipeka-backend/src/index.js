import { createRemoteJWKSet, jwtVerify } from 'jose'
import { handleKaderRoutes } from './routes/kader.js'
import { handlePemanduRoutes } from './routes/pemandu.js'
import { handleMutasiRoutes } from './routes/mutasi.js'
import { handleUserRoutes } from './routes/users.js'
import { handlePengajuanRoutes } from './routes/pengajuan.js'
import { handleKhosRoutes } from './routes/khos.js'
import { handleMonitoringRoutes } from './routes/monitoring.js'
import { handleReferensiRoutes } from './routes/referensi.js'
import { handleAuthRoutes } from './routes/auth.js'
import { getSessionUser } from './auth.js'

// ==========================================
// ROLE CONFIGURATION
// ==========================================

const ROLES = {
  SUPER_ADMIN: 'super_admin',
  ADMIN: 'admin',
  MEMBER: 'member',
}

const VALID_ROLES = Object.values(ROLES)

const EDIT_ROLES = [ROLES.SUPER_ADMIN, ROLES.ADMIN]

// ==========================================
// FEATURE CONFIGURATION
// ==========================================

const FEATURES = {
  CERTIFICATION_ENABLED: false,
}

// ==========================================
// JWT CACHE
// ==========================================

const jwksCache = new Map()

// ==========================================
// JSON RESPONSE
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

// ==========================================
// ROLE BASED ACCESS CONTROL
// ==========================================

function getPermissions(role) {
  const isAuthorized = VALID_ROLES.includes(role)

  const isAdmin = EDIT_ROLES.includes(role)

  const isSuperAdmin = role === ROLES.SUPER_ADMIN

  return {
    // Akses informasi dan master data

    canView: isAuthorized,

    canEdit: isAdmin,

    // Pengajuan dan pengelolaan MK

    canSubmitMK: isAuthorized,

    canProcessMK: isAdmin,

    // Sertifikasi

    canSubmitCertification: FEATURES.CERTIFICATION_ENABLED && isAuthorized,

    canProcessCertification: FEATURES.CERTIFICATION_ENABLED && isAdmin,

    // Arsip dan audit log

    canViewArchive: isAdmin,

    canViewAuditLog: isSuperAdmin,

    // Administrasi sistem

    canManageUsers: isSuperAdmin,

    canManageIntegration: isSuperAdmin,
  }
}

// ==========================================
// AUTHENTICATION
// ==========================================

async function authenticate(request, env) {
  // 1. Login SIPEKA (cookie sesi).
  const sessionUser = await getSessionUser(env, request)

  if (sessionUser) {
    return VALID_ROLES.includes(sessionUser.role) ? sessionUser : null
  }

  // 2. Masa transisi: Cloudflare Access (hanya bila dikonfigurasi dan
  //    header JWT ada). Dipakai Super Admin untuk menyetel password
  //    pertama sebelum Access dilepas. Nonaktifkan dengan menghapus
  //    TEAM_DOMAIN / POLICY_AUD dari wrangler.jsonc.
  return authenticateAccess(request, env)
}

async function authenticateAccess(request, env) {
  const token = request.headers.get('Cf-Access-Jwt-Assertion')

  if (!token || !env.TEAM_DOMAIN || !env.POLICY_AUD || env.POLICY_AUD.startsWith('GANTI_')) {
    return null
  }

  const teamDomain = env.TEAM_DOMAIN.replace(/\/$/, '')

  if (!jwksCache.has(teamDomain)) {
    jwksCache.set(teamDomain, createRemoteJWKSet(new URL(`${teamDomain}/cdn-cgi/access/certs`)))
  }

  let payload

  try {
    const verified = await jwtVerify(token, jwksCache.get(teamDomain), {
      issuer: teamDomain,
      audience: env.POLICY_AUD,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat', 'sub'],
    })

    payload = verified.payload
  } catch (error) {
    console.error('JWT verification failed:', error.message)

    return null
  }

  const email = String(payload.email || '').trim().toLowerCase()

  if (!email) return null

  const user = await env.DB.prepare(
    `
    SELECT id, kader_id, nama_akun, jabatan, komisariat, email, role, is_active, must_change_password,
      (password_hash IS NOT NULL) AS has_password
    FROM users
    WHERE lower(email) = ?
    LIMIT 1
  `,
  )
    .bind(email)
    .first()

  if (!user || Number(user.is_active) !== 1 || !VALID_ROLES.includes(user.role)) {
    return null
  }

  return { ...user, auth_method: 'access' }
}

// ==========================================
// MAIN WORKER
// ==========================================

export default {
  async fetch(request, env) {
    const url = new URL(request.url)

    const path = url.pathname

    try {
      // ------------------------------------
      // VALIDATE DATABASE
      // ------------------------------------

      if (!env.DB) {
        return json(
          {
            error: 'Database unavailable',

            message: 'Binding database DB belum tersedia.',
          },
          503,
        )
      }

      // ------------------------------------
      // CSRF: operasi tulis wajib dari origin SIPEKA sendiri
      // ------------------------------------
      // Cookie sesi SameSite=Strict + pemeriksaan Origin.

      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && path.startsWith('/api/')) {
        if (request.headers.get('Origin') !== url.origin) {
          return json(
            {
              error: 'Forbidden',

              message: 'Origin tidak diizinkan.',
            },
            403,
          )
        }
      }

      // ------------------------------------
      // AUTHENTICATION
      // ------------------------------------

      const user = await authenticate(request, env)

      // Login & logout dapat diakses tanpa sesi.
      const authResponse = await handleAuthRoutes(request, env, user)

      if (authResponse) {
        return authResponse
      }

      if (!user) {
        return json(
          {
            error: 'Unauthorized',

            message: 'Silakan login terlebih dahulu.',
          },
          401,
        )
      }

      // Password sementara (dibuat/direset Super Admin) wajib diganti
      // sebelum memakai fitur lain.
      if (Number(user.must_change_password) === 1 && user.auth_method === 'session' && path !== '/api/me') {
        return json(
          {
            error: 'Forbidden',

            message: 'Ganti password sementara Anda terlebih dahulu.',
          },
          403,
        )
      }

      const permissions = getPermissions(user.role)

      // ------------------------------------
      // ARSIP MUTASI API ROUTES
      // ------------------------------------
      // /api/kader/:id/mutasi tidak cocok dengan pola
      // handler Kader, tetapi didahulukan agar jelas.

      const mutasiResponse = await handleMutasiRoutes(request, env, user)

      if (mutasiResponse) {
        return mutasiResponse
      }

      // ------------------------------------
      // USER MANAGEMENT API ROUTES
      // ------------------------------------

      const userResponse = await handleUserRoutes(request, env, user)

      if (userResponse) {
        return userResponse
      }

      // ------------------------------------
      // PENGAJUAN MK API ROUTES
      // ------------------------------------

      const pengajuanResponse = await handlePengajuanRoutes(request, env, user)

      if (pengajuanResponse) {
        return pengajuanResponse
      }

      // ------------------------------------
      // MK KHOS, MATERI & RIWAYAT MK API ROUTES
      // ------------------------------------
      // /api/kader/:id/riwayat-mk tidak cocok dengan pola
      // handler Kader, tetapi didahulukan agar jelas.

      const khosResponse = await handleKhosRoutes(request, env, user)

      if (khosResponse) {
        return khosResponse
      }

      // ------------------------------------
      // MONITORING API ROUTES
      // ------------------------------------

      const monitoringResponse = await handleMonitoringRoutes(request, env, user)

      if (monitoringResponse) {
        return monitoringResponse
      }

      // ------------------------------------
      // REFERENSI (pilihan form & filter)
      // ------------------------------------

      const referensiResponse = await handleReferensiRoutes(request, env, user)

      if (referensiResponse) {
        return referensiResponse
      }

      // ------------------------------------
      // KADER API ROUTES
      // ------------------------------------

      const kaderResponse = await handleKaderRoutes(request, env, user)

      if (kaderResponse) {
        return kaderResponse
      }

      // ------------------------------------
      // PEMANDU API ROUTES
      // ------------------------------------

      const pemanduResponse = await handlePemanduRoutes(request, env, user)

      if (pemanduResponse) {
        return pemanduResponse
      }

      // ------------------------------------
      // ROOT ENDPOINT
      // ------------------------------------

      if (path === '/') {
        if (request.method !== 'GET') {
          return json(
            {
              error: 'Method not allowed',
            },
            405,
          )
        }

        return json({
          application: 'SIPEKA API',

          version: '1.1.0',

          status: 'running',

          authenticated: true,
        })
      }

      // ------------------------------------
      // HEALTH CHECK
      // ------------------------------------

      if (path === '/api/health') {
        if (request.method !== 'GET') {
          return json(
            {
              error: 'Method not allowed',
            },
            405,
          )
        }

        const result = await env.DB.prepare('SELECT 1 AS connected').first()

        return json({
          application: 'SIPEKA',

          status: 'ok',

          database: result?.connected === 1 ? 'connected' : 'error',

          authenticated: true,
        })
      }

      // ------------------------------------
      // CURRENT USER
      // ------------------------------------

      if (path === '/api/me') {
        if (request.method !== 'GET') {
          return json(
            {
              error: 'Method not allowed',
            },
            405,
          )
        }

        return json({
          id: user.id,

          namaAkun: user.nama_akun,

          jabatan: user.jabatan,

          komisariat: user.komisariat,

          authMethod: user.auth_method,

          mustChangePassword: Number(user.must_change_password) === 1,

          hasPassword: Number(user.has_password) === 1,

          email: user.email,

          role: user.role,

          permissions,
        })
      }

      // ------------------------------------
      // FEATURE STATUS
      // ------------------------------------

      if (path === '/api/features') {
        if (request.method !== 'GET') {
          return json(
            {
              error: 'Method not allowed',
            },
            405,
          )
        }

        return json({
          certification: {
            enabled: FEATURES.CERTIFICATION_ENABLED,

            status: FEATURES.CERTIFICATION_ENABLED ? 'active' : 'maintenance',
          },
        })
      }

      // ------------------------------------
      // PERMISSION TEST ENDPOINTS
      // ------------------------------------

      const permissionTests = {
        '/api/test-edit': {
          permission: 'canEdit',
          message: 'Pengguna memiliki izin edit.',
        },

        '/api/test-admin': {
          permission: 'canManageUsers',
          message: 'Pengguna dapat mengelola akun.',
        },

        '/api/test-submit-mk': {
          permission: 'canSubmitMK',
          message: 'Pengguna memiliki izin mengajukan MK.',
        },

        '/api/test-process-mk': {
          permission: 'canProcessMK',
          message: 'Pengguna memiliki izin memproses MK.',
        },

        '/api/test-submit-certification': {
          permission: 'canSubmitCertification',
          message: 'Pengguna memiliki izin mengajukan sertifikasi.',
        },
      }

      if (Object.hasOwn(permissionTests, path)) {
        if (request.method !== 'GET') {
          return json(
            {
              error: 'Method not allowed',
            },
            405,
          )
        }

        const test = permissionTests[path]

        if (!permissions[test.permission]) {
          return json(
            {
              error: 'Forbidden',

              permission: test.permission,

              message: 'Pengguna tidak memiliki izin ini.',
            },
            403,
          )
        }

        return json({
          status: 'allowed',

          role: user.role,

          permission: test.permission,

          message: test.message,
        })
      }

      // ------------------------------------
      // FUTURE API ROUTES
      // ------------------------------------

      // Kader
      // Pemandu
      // Arsip Mutasi
      // Pengajuan MK
      // Monitoring
      // Sertifikasi
      // Manajemen Pengguna

      // ------------------------------------
      // NOT FOUND
      // ------------------------------------

      return json(
        {
          error: 'Not Found',

          message: 'Endpoint tidak ditemukan.',
        },
        404,
      )
    } catch (error) {
      console.error('SIPEKA API Error:', error)

      return json(
        {
          error: 'Internal Server Error',

          message: 'Terjadi kesalahan pada server.',
        },
        500,
      )
    }
  },
}
