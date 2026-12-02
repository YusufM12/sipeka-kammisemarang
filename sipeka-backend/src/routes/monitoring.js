/**
 * ==========================================
 * SIPEKA - MONITORING API
 * Version 1.0 (Tahap 2G)
 * ==========================================
 *
 * GET /api/monitoring/ringkasan
 * GET /api/monitoring/perhatian       (kader perlu perhatian)
 * GET /api/monitoring/kelompok        (kelompok MK Khos perlu tindak lanjut)
 * GET /api/monitoring/pemandu         (beban Pemandu)
 * GET /api/monitoring/kandidat-level  (kandidat kenaikan level AB1)
 *
 * Semua endpoint hanya-baca. Parameter umum: ?komisariat=
 *
 * Keputusan Product Owner:
 * - Akses (revisi Tahap 4): semua role melihat semua
 *   komisariat (boleh filter). Jumlah Arsip Mutasi tetap
 *   hanya untuk Admin.
 * - Kader perlu perhatian: status Kurang/Tidak Aktif; belum
 *   punya Pemandu atau Pemandu tidak operasional; kehadiran
 *   MK Khos rendah (Alpa pada 3 pertemuan terakhir berturut-
 *   turut di kelompok aktif); data belum lengkap (Belum
 *   Diverifikasi / jenjang kosong).
 * - Kelompok perlu tindak lanjut: tanpa pertemuan 30 hari;
 *   anggota > 12; Pemandu tidak operasional; tanpa anggota.
 * - Beban Pemandu: target rasio 1:15 (mentee aktif > 15
 *   ditandai). Satu Pemandu boleh memegang > 1 kelompok.
 * - Kandidat level AB1 hanya ditampilkan (syarat kuantitatif
 *   MK Khos & Klasikal); kenaikan tetap diputuskan pengelola.
 * - Halaman Informasi tetap statis di frontend (tanpa API).
 */

// ==========================================
// CONFIGURATION (ambang batas monitoring)
// ==========================================

export const MONITORING_CONFIG = {
  hariTanpaPertemuan: 30,

  maksMenteePemandu: 15,

  maksAnggotaKelompok: 12,

  alpaBerturut: 3,

  // Syarat kuantitatif level AB1 (lihat halaman Informasi).
  levelAB1: [
    { level: 'Madya', minKhos: 3, minKlasikal: 2 },
    { level: 'Utama', minKhos: 6, minKlasikal: 6 },
  ],
}

const VALID_ROLES = ['super_admin', 'admin', 'member']

const ADMIN_ROLES = ['super_admin', 'admin']

const KATEGORI_PERHATIAN = [
  'STATUS_KURANG_AKTIF',
  'STATUS_TIDAK_AKTIF',
  'TANPA_PEMANDU',
  'PEMANDU_TIDAK_OPERASIONAL',
  'KEHADIRAN_RENDAH',
  'BELUM_DIVERIFIKASI',
  'JENJANG_KOSONG',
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

const ERROR_NAMES = {
  400: 'Bad Request',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
}

// ==========================================
// HELPERS
// ==========================================

function todayWib() {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10)
}

function daysAgo(days) {
  return new Date(Date.now() + 7 * 3600 * 1000 - days * 86400 * 1000).toISOString().slice(0, 10)
}

function isAdmin(user) {
  return ADMIN_ROLES.includes(user.role)
}

// Komisariat yang diminta (null = semua). Revisi Tahap 4 (keputusan
// Product Owner): Admin & Member sama-sama boleh melihat semua
// komisariat atau memfilter satu komisariat. Frontend menampilkan
// komisariat akun Member sebagai pilihan awal.
function resolveKomisariat(url) {
  const requested = (url.searchParams.get('komisariat') || '').trim() || null

  if (requested && requested.length > 255) {
    throw new ApiError('Parameter komisariat terlalu panjang.')
  }

  return requested
}

function getPagination(url) {
  const page = Number(url.searchParams.get('page') || 1)

  const limit = Number(url.searchParams.get('limit') || 50)

  if (!Number.isInteger(page) || page < 1 || page > 1000000 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new ApiError('Parameter pagination tidak valid.')
  }

  return { page, limit, offset: (page - 1) * limit }
}

// ==========================================
// SQL BUILDING BLOCKS
// ==========================================

// Kader dengan Alpa pada N pertemuan terakhir berturut-turut
// di kelompok aktifnya.
const KEHADIRAN_RENDAH_CTE = `
  ranked_absensi AS (
    SELECT
      s.kader_id,
      s.status,
      ROW_NUMBER() OVER (
        PARTITION BY s.kader_id
        ORDER BY p.tanggal DESC, p.created_at DESC
      ) AS rn
    FROM khos_absensi AS s
    JOIN khos_pertemuan AS p ON p.id = s.pertemuan_id
    JOIN khos_anggota AS a
      ON a.kelompok_id = p.kelompok_id
     AND a.kader_id = s.kader_id
     AND a.tanggal_keluar IS NULL
  ),
  kehadiran_rendah AS (
    SELECT kader_id
    FROM ranked_absensi
    WHERE rn <= ?alpa
    GROUP BY kader_id
    HAVING COUNT(*) = ?alpa AND SUM(status = 'Alpa') = ?alpa
  )
`

// Bendera perhatian per kader operasional (bukan Mutasi).
const PERHATIAN_CTE = `
  WITH
  ${KEHADIRAN_RENDAH_CTE},
  flags AS (
    SELECT
      k.id,
      k.nama,
      k.komisariat,
      k.kampus,
      k.jenjang,
      k.status_kader,
      k.pemandu_id,
      pm.nama AS pemandu_nama,
      (k.status_kader = 'Kurang Aktif') AS f_kurang_aktif,
      (k.status_kader = 'Tidak Aktif') AS f_tidak_aktif,
      (k.pemandu_id IS NULL) AS f_tanpa_pemandu,
      (k.pemandu_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pemandu_aktif pa WHERE pa.id = k.pemandu_id)) AS f_pemandu_nonop,
      (k.id IN (SELECT kader_id FROM kehadiran_rendah)) AS f_kehadiran_rendah,
      (k.status_kader = 'Belum Diverifikasi') AS f_belum_verifikasi,
      (k.jenjang IS NULL) AS f_jenjang_kosong
    FROM kader AS k
    LEFT JOIN kader AS pm ON pm.id = k.pemandu_id
    WHERE k.status_kader <> 'Mutasi'
      AND (?kom IS NULL OR k.komisariat = ?kom)
  )
`

// SQLite tidak mendukung parameter bernama bercampur ?NNN
// secara nyaman di semua driver; ganti placeholder bernama
// menjadi nomor tetap.
function bindNamed(sql, mapping) {
  let out = sql

  for (const [name, index] of Object.entries(mapping)) {
    out = out.replaceAll(`?${name}`, `?${index}`)
  }

  return out
}

const FLAG_COLUMNS = {
  STATUS_KURANG_AKTIF: 'f_kurang_aktif',
  STATUS_TIDAK_AKTIF: 'f_tidak_aktif',
  TANPA_PEMANDU: 'f_tanpa_pemandu',
  PEMANDU_TIDAK_OPERASIONAL: 'f_pemandu_nonop',
  KEHADIRAN_RENDAH: 'f_kehadiran_rendah',
  BELUM_DIVERIFIKASI: 'f_belum_verifikasi',
  JENJANG_KOSONG: 'f_jenjang_kosong',
}

const ANY_FLAG = Object.values(FLAG_COLUMNS).join(' + ') + ' > 0'

// ==========================================
// GET /api/monitoring/perhatian
// ==========================================

async function getPerhatian(url, env, user) {
  const komisariat = resolveKomisariat(url)

  const { page, limit, offset } = getPagination(url)

  const kategori = url.searchParams.get('kategori')

  if (kategori && !KATEGORI_PERHATIAN.includes(kategori)) {
    throw new ApiError(`Kategori tidak valid. Pilihan: ${KATEGORI_PERHATIAN.join(', ')}.`)
  }

  const filter = kategori ? `${FLAG_COLUMNS[kategori]} = 1` : ANY_FLAG

  const cte = bindNamed(PERHATIAN_CTE, { kom: 1, alpa: 2 })

  const [countResult, listResult] = await env.DB.batch([
    env.DB.prepare(`${cte} SELECT COUNT(*) AS total FROM flags WHERE ${filter}`).bind(
      komisariat,
      MONITORING_CONFIG.alpaBerturut,
    ),

    env.DB.prepare(
      `
      ${cte}
      SELECT * FROM flags
      WHERE ${filter}
      ORDER BY (${Object.values(FLAG_COLUMNS).join(' + ')}) DESC, nama COLLATE NOCASE ASC, id ASC
      LIMIT ?3 OFFSET ?4
    `,
    ).bind(komisariat, MONITORING_CONFIG.alpaBerturut, limit, offset),
  ])

  const total = Number(countResult.results[0]?.total || 0)

  return json({
    success: true,

    komisariat,

    data: listResult.results.map((row) => ({
      id: row.id,
      nama: row.nama,
      komisariat: row.komisariat,
      kampus: row.kampus,
      jenjang: row.jenjang,
      statusKader: row.status_kader,
      pemandu: row.pemandu_id ? { kaderId: row.pemandu_id, nama: row.pemandu_nama ?? null } : null,
      alasan: KATEGORI_PERHATIAN.filter((key) => Number(row[FLAG_COLUMNS[key]]) === 1),
    })),

    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  })
}

// ==========================================
// GET /api/monitoring/kelompok
// ==========================================

async function getKelompok(url, env, user) {
  const komisariat = resolveKomisariat(url)

  const batasTanggal = daysAgo(MONITORING_CONFIG.hariTanpaPertemuan)

  const result = await env.DB.prepare(
    `
    SELECT
      g.id, g.nama, g.tanggal_mulai, g.pemandu_id,
      COALESCE((SELECT group_concat(komisariat, ', ') FROM (
        SELECT komisariat FROM khos_kelompok_komisariat WHERE kelompok_id = g.id ORDER BY urutan, komisariat
      )), g.komisariat) AS komisariat,
      pk.nama AS pemandu_nama,
      (SELECT 1 FROM pemandu_aktif pa WHERE pa.id = g.pemandu_id) AS pemandu_operasional,
      (SELECT COUNT(*) FROM khos_anggota a JOIN kader k ON k.id = a.kader_id
        WHERE a.kelompok_id = g.id AND a.tanggal_keluar IS NULL AND k.status_kader <> 'Mutasi') AS jumlah_anggota,
      (SELECT MAX(p.tanggal) FROM khos_pertemuan p WHERE p.kelompok_id = g.id) AS pertemuan_terakhir
    FROM khos_kelompok g
    LEFT JOIN kader pk ON pk.id = g.pemandu_id
    WHERE g.status = 'Aktif'
      AND (?1 IS NULL OR EXISTS (SELECT 1 FROM khos_kelompok_komisariat kk WHERE kk.kelompok_id = g.id AND kk.komisariat = ?1))
    ORDER BY g.nama COLLATE NOCASE
  `,
  )
    .bind(komisariat)
    .all()

  const data = result.results.map((row) => {
    const acuan = row.pertemuan_terakhir || row.tanggal_mulai

    const alasan = []

    if (acuan < batasTanggal) alasan.push('TANPA_PERTEMUAN')

    if (Number(row.jumlah_anggota) > MONITORING_CONFIG.maksAnggotaKelompok) alasan.push('ANGGOTA_MELEBIHI_BATAS')

    if (Number(row.jumlah_anggota) === 0) alasan.push('TANPA_ANGGOTA')

    if (Number(row.pemandu_operasional) !== 1) alasan.push('PEMANDU_TIDAK_OPERASIONAL')

    return {
      id: row.id,
      nama: row.nama,
      komisariat: row.komisariat,
      pemandu: { kaderId: row.pemandu_id, nama: row.pemandu_nama ?? null, operasional: Number(row.pemandu_operasional) === 1 },
      jumlahAnggota: Number(row.jumlah_anggota),
      pertemuanTerakhir: row.pertemuan_terakhir ?? null,
      hariSejakPertemuan: Math.floor((Date.parse(todayWib()) - Date.parse(acuan)) / 86400000),
      alasan,
    }
  })

  const semua = url.searchParams.get('semua') === 'true'

  return json({
    success: true,
    komisariat,
    batas: {
      hariTanpaPertemuan: MONITORING_CONFIG.hariTanpaPertemuan,
      maksAnggotaKelompok: MONITORING_CONFIG.maksAnggotaKelompok,
    },
    data: semua ? data : data.filter((item) => item.alasan.length > 0),
  })
}

// ==========================================
// GET /api/monitoring/pemandu
// ==========================================

async function getPemandu(url, env, user) {
  const komisariat = resolveKomisariat(url)

  const result = await env.DB.prepare(
    `
    SELECT
      k.id, k.nama, k.komisariat, k.jenjang, k.status_kader, k.is_instruktur,
      p.kesediaan,
      (SELECT COUNT(*) FROM kader m WHERE m.pemandu_id = k.id AND m.status_kader <> 'Mutasi') AS jumlah_mentee,
      (SELECT COUNT(*) FROM khos_kelompok g WHERE g.pemandu_id = k.id AND g.status = 'Aktif') AS jumlah_kelompok
    FROM pemandu_aktif k
    LEFT JOIN profil_pemandu p ON p.kader_id = k.id
    WHERE (?1 IS NULL OR k.komisariat = ?1)
    ORDER BY jumlah_mentee DESC, k.nama COLLATE NOCASE
  `,
  )
    .bind(komisariat)
    .all()

  const data = result.results.map((row) => ({
    id: row.id,
    nama: row.nama,
    komisariat: row.komisariat,
    jenjang: row.jenjang,
    statusKader: row.status_kader,
    instruktur: Number(row.is_instruktur) === 1,
    kesediaan: row.kesediaan ?? null,
    jumlahMentee: Number(row.jumlah_mentee),
    jumlahKelompokAktif: Number(row.jumlah_kelompok),
    bebanBerlebih: Number(row.jumlah_mentee) > MONITORING_CONFIG.maksMenteePemandu,
  }))

  return json({
    success: true,
    komisariat,
    batas: { maksMenteePemandu: MONITORING_CONFIG.maksMenteePemandu },
    ringkasan: {
      jumlahPemandu: data.length,
      bebanBerlebih: data.filter((item) => item.bebanBerlebih).length,
      tanpaMentee: data.filter((item) => item.jumlahMentee === 0).length,
      totalMentee: data.reduce((sum, item) => sum + item.jumlahMentee, 0),
    },
    data,
  })
}

// ==========================================
// GET /api/monitoring/kandidat-level
// ==========================================

function normalizeLevel(value) {
  return String(value || '').trim().toLowerCase()
}

async function getKandidatLevel(url, env, user) {
  const komisariat = resolveKomisariat(url)

  const result = await env.DB.prepare(
    `
    SELECT
      k.id, k.nama, k.komisariat, k.level, k.status_kader, k.status_pembinaan,
      (SELECT COUNT(*) FROM khos_absensi s WHERE s.kader_id = k.id AND s.status = 'Hadir') AS khos_hadir,
      (SELECT COUNT(*) FROM pengajuan_mk_peserta ps JOIN pengajuan_mk p ON p.id = ps.pengajuan_id
        WHERE ps.kader_id = k.id AND ps.hadir = 1 AND p.status = 'Selesai') AS klasikal_hadir
    FROM kader k
    WHERE k.status_kader <> 'Mutasi'
      AND k.jenjang = 'AB1'
      AND (?1 IS NULL OR k.komisariat = ?1)
    ORDER BY k.nama COLLATE NOCASE
  `,
  )
    .bind(komisariat)
    .all()

  const urutan = MONITORING_CONFIG.levelAB1.map((item) => normalizeLevel(item.level))

  const data = []

  for (const row of result.results) {
    const khos = Number(row.khos_hadir)

    const klasikal = Number(row.klasikal_hadir)

    const levelSaatIni = normalizeLevel(row.level)

    const posisi = urutan.indexOf(levelSaatIni)

    // Level tertinggi yang syarat kuantitatifnya terpenuhi
    // dan lebih tinggi dari level saat ini.
    let kandidat = null

    MONITORING_CONFIG.levelAB1.forEach((syarat, index) => {
      if (index > posisi && khos >= syarat.minKhos && klasikal >= syarat.minKlasikal) {
        kandidat = syarat
      }
    })

    if (!kandidat) continue

    const pembinaan = row.status_pembinaan ? normalizeLevel(row.status_pembinaan) !== 'tidak keduanya' : null

    data.push({
      id: row.id,
      nama: row.nama,
      komisariat: row.komisariat,
      levelSaatIni: row.level,
      kandidatLevel: kandidat.level,
      syarat: {
        mkKhos: { hadir: khos, minimal: kandidat.minKhos, terpenuhi: true },
        mkKlasikal: { hadir: klasikal, minimal: kandidat.minKlasikal, terpenuhi: true },
        // Syarat kualitatif: perlu verifikasi pengelola.
        statusAktif: row.status_kader === 'Aktif',
        ikutPembinaan: pembinaan,
      },
    })
  }

  return json({
    success: true,
    komisariat,
    syaratKuantitatif: MONITORING_CONFIG.levelAB1,
    catatan: 'Kandidat berdasarkan syarat kuantitatif. Kenaikan level tetap diputuskan pengelola melalui edit data kader.',
    data,
  })
}

// ==========================================
// GET /api/monitoring/ringkasan
// ==========================================

async function getRingkasan(url, env, user) {
  const komisariat = resolveKomisariat(url)

  const batasTanggal = daysAgo(MONITORING_CONFIG.hariTanpaPertemuan)

  const cte = bindNamed(PERHATIAN_CTE, { kom: 1, alpa: 2 })

  const [kaderStats, jenjang, perKomisariat, perhatian, khos, pengajuan, pemandu, arsip] = await env.DB.batch([
    env.DB.prepare(
      `
      SELECT
        COUNT(*) AS total,
        SUM(status_kader = 'Aktif') AS aktif,
        SUM(status_kader = 'Kurang Aktif') AS kurang_aktif,
        SUM(status_kader = 'Tidak Aktif') AS tidak_aktif,
        SUM(status_kader = 'Belum Diverifikasi') AS belum_diverifikasi,
        SUM(is_pemandu = 1 AND jenjang IN ('AB2', 'AB3')) AS pemandu,
        SUM(is_instruktur = 1 AND jenjang IN ('AB2', 'AB3')) AS instruktur,
        SUM(pemandu_id IS NOT NULL) AS punya_pemandu,
        SUM(status_pembinaan IS NOT NULL AND status_pembinaan <> 'Tidak Keduanya') AS ikut_pembinaan
      FROM kader
      WHERE status_kader <> 'Mutasi' AND (?1 IS NULL OR komisariat = ?1)
    `,
    ).bind(komisariat),

    env.DB.prepare(
      `
      SELECT COALESCE(jenjang, 'Belum diketahui') AS jenjang, COUNT(*) AS jumlah
      FROM kader
      WHERE status_kader <> 'Mutasi' AND (?1 IS NULL OR komisariat = ?1)
      GROUP BY COALESCE(jenjang, 'Belum diketahui')
      ORDER BY jenjang
    `,
    ).bind(komisariat),

    env.DB.prepare(
      `
      SELECT COALESCE(komisariat, 'Belum diketahui') AS komisariat, COUNT(*) AS jumlah
      FROM kader
      WHERE status_kader <> 'Mutasi' AND (?1 IS NULL OR komisariat = ?1)
      GROUP BY COALESCE(komisariat, 'Belum diketahui')
      ORDER BY jumlah DESC
    `,
    ).bind(komisariat),

    env.DB.prepare(
      `
      ${cte}
      SELECT
        SUM(${ANY_FLAG}) AS total,
        ${Object.entries(FLAG_COLUMNS)
          .map(([key, col]) => `SUM(${col}) AS ${key}`)
          .join(',\n        ')}
      FROM flags
    `,
    ).bind(komisariat, MONITORING_CONFIG.alpaBerturut),

    env.DB.prepare(
      `
      SELECT
        COUNT(*) AS kelompok_aktif,
        (SELECT COUNT(*) FROM khos_anggota a JOIN khos_kelompok g2 ON g2.id = a.kelompok_id
          WHERE a.tanggal_keluar IS NULL AND g2.status = 'Aktif' AND (?1 IS NULL OR EXISTS (SELECT 1 FROM khos_kelompok_komisariat kk WHERE kk.kelompok_id = g2.id AND kk.komisariat = ?1))) AS anggota_aktif,
        (SELECT COUNT(*) FROM khos_pertemuan p JOIN khos_kelompok g3 ON g3.id = p.kelompok_id
          WHERE p.tanggal >= ?2 AND (?1 IS NULL OR EXISTS (SELECT 1 FROM khos_kelompok_komisariat kk WHERE kk.kelompok_id = g3.id AND kk.komisariat = ?1))) AS pertemuan_periode,
        SUM(COALESCE((SELECT MAX(p.tanggal) FROM khos_pertemuan p WHERE p.kelompok_id = g.id), g.tanggal_mulai) < ?2) AS kelompok_tanpa_pertemuan
      FROM khos_kelompok g
      WHERE g.status = 'Aktif' AND (?1 IS NULL OR EXISTS (SELECT 1 FROM khos_kelompok_komisariat kk WHERE kk.kelompok_id = g.id AND kk.komisariat = ?1))
    `,
    ).bind(komisariat, batasTanggal),

    env.DB.prepare(
      `
      SELECT status, COUNT(*) AS jumlah
      FROM pengajuan_mk
      WHERE (?1 IS NULL OR komisariat = ?1)
      GROUP BY status
    `,
    ).bind(komisariat),

    env.DB.prepare(
      `
      SELECT COUNT(*) AS beban_berlebih FROM (
        SELECT k.id FROM pemandu_aktif k
        WHERE (?1 IS NULL OR k.komisariat = ?1)
          AND (SELECT COUNT(*) FROM kader m WHERE m.pemandu_id = k.id AND m.status_kader <> 'Mutasi') > ?2
      )
    `,
    ).bind(komisariat, MONITORING_CONFIG.maksMenteePemandu),

    // Jumlah Mutasi hanya untuk Admin (akses Arsip Mutasi).
    env.DB.prepare(
      `
      SELECT COUNT(*) AS jumlah FROM arsip_mutasi a JOIN kader k ON k.id = a.kader_id
      WHERE ?2 = 1 AND (?1 IS NULL OR k.komisariat = ?1)
    `,
    ).bind(komisariat, Number(isAdmin(user))),
  ])

  const k = kaderStats.results[0] || {}

  const total = Number(k.total || 0)

  const n = (value) => Number(value || 0)

  const p = perhatian.results[0] || {}

  const g = khos.results[0] || {}

  const pengajuanStatus = Object.fromEntries(pengajuan.results.map((row) => [row.status, n(row.jumlah)]))

  return json({
    success: true,

    komisariat,

    batas: MONITORING_CONFIG,

    data: {
      kader: {
        total,
        aktif: n(k.aktif),
        kurangAktif: n(k.kurang_aktif),
        tidakAktif: n(k.tidak_aktif),
        belumDiverifikasi: n(k.belum_diverifikasi),
        pemandu: n(k.pemandu),
        instruktur: n(k.instruktur),
        punyaPemandu: n(k.punya_pemandu),
        tanpaPemandu: total - n(k.punya_pemandu),
        ikutPembinaan: n(k.ikut_pembinaan),
        persenPembinaan: total ? Math.round((n(k.ikut_pembinaan) / total) * 100) : 0,
        perJenjang: jenjang.results.map((row) => ({ jenjang: row.jenjang, jumlah: n(row.jumlah) })),
        perKomisariat: perKomisariat.results.map((row) => ({ komisariat: row.komisariat, jumlah: n(row.jumlah) })),
      },

      perhatian: {
        total: n(p.total),
        perKategori: Object.fromEntries(KATEGORI_PERHATIAN.map((key) => [key, n(p[key])])),
      },

      khos: {
        kelompokAktif: n(g.kelompok_aktif),
        anggotaAktif: n(g.anggota_aktif),
        pertemuanPeriode: n(g.pertemuan_periode),
        kelompokTanpaPertemuan: n(g.kelompok_tanpa_pertemuan),
      },

      pengajuanMk: {
        menunggu: pengajuanStatus['Diajukan'] || 0,
        perluRevisi: pengajuanStatus['Perlu Revisi'] || 0,
        disetujui: pengajuanStatus['Disetujui'] || 0,
        selesai: pengajuanStatus['Selesai'] || 0,
        ditolak: pengajuanStatus['Ditolak'] || 0,
        dibatalkan: pengajuanStatus['Dibatalkan'] || 0,
      },

      pemandu: {
        bebanBerlebih: n(pemandu.results[0]?.beban_berlebih),
      },

      mutasi: isAdmin(user) ? { arsipAktif: n(arsip.results[0]?.jumlah) } : null,
    },
  })
}

// ==========================================
// ROUTER
// ==========================================

export async function handleMonitoringRoutes(request, env, user) {
  const url = new URL(request.url)

  const match = url.pathname.match(/^\/api\/monitoring\/(ringkasan|perhatian|kelompok|pemandu|kandidat-level)$/)

  if (!match && url.pathname !== '/api/monitoring') {
    return null
  }

  if (!user || Number(user.is_active) !== 1) {
    return json({ error: 'Unauthorized', message: 'Pengguna belum terautentikasi.' }, 401)
  }

  try {
    if (!VALID_ROLES.includes(user.role)) throw new ApiError('Role pengguna tidak valid.', 403)

    if (!match) throw new ApiError('Endpoint tidak ditemukan.', 404)

    if (request.method !== 'GET') throw new ApiError('Metode tidak tersedia pada endpoint ini.', 405)

    const handlers = {
      ringkasan: getRingkasan,
      perhatian: getPerhatian,
      kelompok: getKelompok,
      pemandu: getPemandu,
      'kandidat-level': getKandidatLevel,
    }

    return await handlers[match[1]](url, env, user)
  } catch (error) {
    if (error instanceof ApiError) {
      return json({ error: ERROR_NAMES[error.status] || 'Request Error', message: error.message }, error.status)
    }

    throw error
  }
}
