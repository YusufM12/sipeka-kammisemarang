/**
 * ==========================================
 * SIPEKA - REFERENSI API
 * Version 1.0 (Tahap 3)
 * ==========================================
 *
 * GET /api/referensi
 *
 * Nilai pilihan untuk form & filter frontend:
 * daftar komisariat, kampus, fakultas, level, status
 * pembinaan yang sudah dipakai di data, beserta enum
 * baku (status kader, jenjang, role).
 *
 * Semua role yang terautentikasi (Member juga dapat
 * membaca Database Kader lintas komisariat).
 */

const VALID_ROLES = ['super_admin', 'admin', 'member']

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

const DISTINCT = (column) => `
  SELECT DISTINCT trim(${column}) AS nilai
  FROM kader
  WHERE ${column} IS NOT NULL AND trim(${column}) <> '' AND status_kader <> 'Mutasi'
  ORDER BY nilai COLLATE NOCASE
`

export async function handleReferensiRoutes(request, env, user) {
  const url = new URL(request.url)

  if (url.pathname !== '/api/referensi') return null

  if (!user || Number(user.is_active) !== 1 || !VALID_ROLES.includes(user.role)) {
    return json({ error: 'Unauthorized', message: 'Pengguna belum terautentikasi.' }, 401)
  }

  if (request.method !== 'GET') {
    return json({ error: 'Method Not Allowed', message: 'Metode tidak tersedia pada endpoint ini.' }, 405)
  }

  const [kampus, fakultas, level, pembinaan, komisariatKader, komisariatLain] = await env.DB.batch([
    env.DB.prepare(DISTINCT('kampus')),
    env.DB.prepare(DISTINCT('fakultas')),
    env.DB.prepare(DISTINCT('level')),
    env.DB.prepare(DISTINCT('status_pembinaan')),
    env.DB.prepare(DISTINCT('komisariat')),
    env.DB.prepare(`
      SELECT komisariat AS nilai FROM users WHERE komisariat IS NOT NULL AND trim(komisariat) <> ''
      UNION
      SELECT komisariat FROM khos_kelompok
      UNION
      SELECT komisariat FROM khos_kelompok_komisariat
      UNION
      SELECT komisariat FROM pengajuan_mk
    `),
  ])

  const values = (result) => result.results.map((row) => row.nilai)

  const komisariat = [...new Set([...values(komisariatKader), ...values(komisariatLain).map((v) => String(v).trim())])]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'id', { sensitivity: 'base' }))

  return json({
    success: true,

    data: {
      komisariat,
      kampus: values(kampus),
      fakultas: values(fakultas),
      level: values(level),
      statusPembinaan: values(pembinaan),

      statusKader: ['Aktif', 'Kurang Aktif', 'Tidak Aktif', 'Belum Diverifikasi'],
      jenjang: ['AB1', 'AB2', 'AB3'],
      jenisKelamin: ['Laki-laki', 'Perempuan'],
      role: ['super_admin', 'admin', 'member'],
    },
  })
}
