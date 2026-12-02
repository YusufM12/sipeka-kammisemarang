/**
 * ==========================================
 * SIPEKA - ARSIP & PEMULIHAN MUTASI API
 * Version 1.0 (Tahap 2C)
 * ==========================================
 *
 * GET  /api/arsip-mutasi
 * GET  /api/arsip-mutasi/:id
 * POST /api/kader/:id/mutasi
 * POST /api/arsip-mutasi/:id/restore
 *
 * Akses: super_admin dan admin.
 * Member: 403 (keputusan sementara Product Owner).
 *
 * Membutuhkan migration 0003_arsip_mutasi_integrity.sql.
 *
 * ATOMICITY
 * ------------------------------------------
 * D1 batch = satu transaksi, tetapi hanya di-rollback
 * jika sebuah statement GAGAL (error). Statement yang
 * mengenai 0 baris tidak membatalkan transaksi.
 *
 * Karena itu setiap operasi memakai operation token:
 * - Statement pertama menulis/menyaratkan operation_id.
 * - Semua statement berikutnya mensyaratkan baris
 *   dengan operation_id yang sama.
 * Hasilnya: semua statement mengenai 1 baris, atau
 * semua mengenai 0 baris (konflik, tidak ada perubahan).
 *
 * Statement assertion (_sipeka_assert) melempar error
 * jika terjadi kondisi sebagian, sehingga batch benar-
 * benar di-rollback. Trigger migration 0003 menjadi
 * lapisan pertahanan terakhir di tingkat database.
 *
 * Tidak menggunakan changes().
 */

// ==========================================
// CONFIGURATION
// ==========================================

const VALID_ROLES = ['super_admin', 'admin', 'member']

const ARCHIVE_ROLES = ['super_admin', 'admin']

const RESTORABLE_STATUSES = ['Aktif', 'Kurang Aktif', 'Tidak Aktif', 'Belum Diverifikasi']

const JENJANG_KADER = ['AB1', 'AB2', 'AB3']

const MAX_BODY_SIZE = 4096

export const SNAPSHOT_SCHEMA_VERSION = 1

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

async function readVersionBody(request) {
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
    if (key !== 'version') {
      throw new ApiError(`Field ${key} tidak dikenali.`)
    }
  }

  if (!Number.isSafeInteger(body.version) || body.version < 1) {
    throw new ApiError('Version data wajib disertakan.')
  }

  return body.version
}

// ==========================================
// FORMATTERS
// ==========================================

function formatArchiveRow(row) {
  return {
    kaderId: row.kader_id,

    nama: row.nama,

    jenisKelamin: row.jenis_kelamin,

    kampus: row.kampus,

    komisariat: row.komisariat,

    angkatan: row.angkatan,

    jenjang: row.jenjang,

    statusKader: row.status_kader,

    peran: {
      pemandu: Number(row.is_pemandu) === 1,

      instruktur: Number(row.is_instruktur) === 1,
    },

    version: Number(row.version),

    diarsipkanPada: row.diarsipkan_pada,

    diarsipkanOleh: row.diarsipkan_oleh,
  }
}

function parseSnapshot(value, kaderId) {
  let snapshot

  try {
    snapshot = JSON.parse(value)
  } catch {
    return null
  }

  if (
    !snapshot ||
    snapshot.schemaVersion !== SNAPSHOT_SCHEMA_VERSION ||
    snapshot.kader?.id !== kaderId ||
    !RESTORABLE_STATUSES.includes(snapshot.kader?.statusKader)
  ) {
    return null
  }

  return snapshot
}

// ==========================================
// ERROR MAPPING (D1)
// ==========================================

// Error berikut berarti batch di-rollback karena
// state berubah di tengah jalan (konflik), bukan
// kegagalan server.

function isConflictError(error) {
  const message = String(error?.message || '')

  return (
    message.includes('SIPEKA_INVARIANT') ||
    message.includes('UNIQUE constraint failed: arsip_mutasi') ||
    message.includes('CHECK constraint failed: ok = 1')
  )
}

// ==========================================
// SNAPSHOT SQL
// ==========================================
// Snapshot dibangun di dalam SQL pada transaksi yang
// sama dengan perubahan status, sehingga merekam state
// database yang sebenarnya pada saat Mutasi.
//
// Mentee hanya menyimpan id, status, dan version
// (keputusan Product Owner: tanpa nama).

export const SNAPSHOT_SQL = `
  json_object(
    'schemaVersion', ${SNAPSHOT_SCHEMA_VERSION},
    'operationId', ?1,
    'archivedAt', ?2,
    'archivedBy', ?3,

    'kader', json_object(
      'id', k.id,
      'nama', k.nama,
      'jenisKelamin', k.jenis_kelamin,
      'kampus', k.kampus,
      'fakultas', k.fakultas,
      'jurusan', k.jurusan,
      'angkatan', k.angkatan,
      'komisariat', k.komisariat,
      'statusKader', k.status_kader,
      'jenjang', k.jenjang,
      'level', k.level,
      'statusPembinaan', k.status_pembinaan,
      'kemauanBerperan', k.kemauan_berperan,
      'pemanduId', k.pemandu_id,
      'isPemandu', k.is_pemandu,
      'isInstruktur', k.is_instruktur,
      'dataTambahanJson', k.data_tambahan_json,
      'version', k.version,
      'createdAt', k.created_at,
      'updatedAt', k.updated_at
    ),

    'profilPemandu', json((
      SELECT json_object(
        'noHp', p.no_hp,
        'kesibukan', p.kesibukan,
        'bidangPekerjaan', p.bidang_pekerjaan,
        'tahunDpmk', p.tahun_dpmk,
        'kesediaan', p.kesediaan,
        'materi', json(p.materi_json),
        'catatan', p.catatan,
        'version', p.version,
        'updatedAt', p.updated_at
      )
      FROM profil_pemandu AS p
      WHERE p.kader_id = k.id
    )),

    'mentee', json((
      SELECT json_group_array(
        json_object(
          'id', m.id,
          'statusKader', m.status_kader,
          'version', m.version
        )
      )
      FROM kader AS m
      WHERE m.pemandu_id = k.id
    ))
  )
`

// ==========================================
// GET /api/arsip-mutasi
// ==========================================

async function listArchives(url, env) {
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

  const komisariat = url.searchParams.get('komisariat')

  const jenjang = url.searchParams.get('jenjang')

  const pemandu = url.searchParams.get('pemandu')

  if ([search, komisariat].some((value) => value && value.length > 255)) {
    throw new ApiError('Parameter pencarian terlalu panjang.')
  }

  if (jenjang && !JENJANG_KADER.includes(jenjang)) {
    throw new ApiError('Filter jenjang tidak valid.')
  }

  if (pemandu && !['true', 'false'].includes(pemandu)) {
    throw new ApiError('Filter Pemandu tidak valid.')
  }

  const conditions = ["k.status_kader = 'Mutasi'"]

  const params = []

  if (search) {
    // instr() dipakai agar karakter % dan _ tidak
    // diperlakukan sebagai wildcard.
    conditions.push(`
      (
        instr(lower(k.nama), lower(?)) > 0
        OR instr(lower(COALESCE(k.kampus, '')), lower(?)) > 0
        OR instr(lower(COALESCE(k.komisariat, '')), lower(?)) > 0
      )
    `)

    params.push(search, search, search)
  }

  if (komisariat) {
    conditions.push('k.komisariat = ?')

    params.push(komisariat)
  }

  if (jenjang) {
    conditions.push('k.jenjang = ?')

    params.push(jenjang)
  }

  if (pemandu) {
    conditions.push('k.is_pemandu = ?')

    params.push(pemandu === 'true' ? 1 : 0)
  }

  const where = conditions.join(' AND ')

  const offset = (page - 1) * limit

  const [countResult, listResult] = await env.DB.batch([
    env.DB.prepare(
      `
      SELECT COUNT(*) AS total
      FROM arsip_mutasi AS a
      INNER JOIN kader AS k ON k.id = a.kader_id
      WHERE ${where}
    `,
    ).bind(...params),

    env.DB.prepare(
      `
      SELECT
        a.kader_id,
        a.diarsipkan_pada,
        a.diarsipkan_oleh,
        k.nama,
        k.jenis_kelamin,
        k.kampus,
        k.komisariat,
        k.angkatan,
        k.jenjang,
        k.status_kader,
        k.is_pemandu,
        k.is_instruktur,
        k.version
      FROM arsip_mutasi AS a
      INNER JOIN kader AS k ON k.id = a.kader_id
      WHERE ${where}
      ORDER BY a.diarsipkan_pada DESC, a.kader_id ASC
      LIMIT ? OFFSET ?
    `,
    ).bind(...params, limit, offset),
  ])

  const total = Number(countResult.results[0]?.total || 0)

  return json({
    success: true,

    data: listResult.results.map(formatArchiveRow),

    pagination: {
      page,

      limit,

      total,

      totalPages: Math.ceil(total / limit),
    },
  })
}

// ==========================================
// GET /api/arsip-mutasi/:id
// ==========================================

async function findArchive(env, id) {
  return env.DB.prepare(
    `
    SELECT
      a.kader_id,
      a.operation_id,
      a.snapshot_json,
      a.diarsipkan_pada,
      a.diarsipkan_oleh,
      k.nama,
      k.jenis_kelamin,
      k.kampus,
      k.komisariat,
      k.angkatan,
      k.jenjang,
      k.status_kader,
      k.is_pemandu,
      k.is_instruktur,
      k.version
    FROM arsip_mutasi AS a
    INNER JOIN kader AS k ON k.id = a.kader_id
    WHERE a.kader_id = ?
    LIMIT 1
  `,
  )
    .bind(id)
    .first()
}

async function getArchiveDetail(env, id) {
  const row = await findArchive(env, id)

  if (!row || row.status_kader !== 'Mutasi') {
    throw new ApiError('Arsip Mutasi tidak ditemukan.', 404)
  }

  const snapshot = parseSnapshot(row.snapshot_json, id)

  if (!snapshot) {
    console.error('SIPEKA Mutasi: snapshot tidak valid', { kaderId: id })

    throw new ApiError('Data arsip tidak valid. Hubungi Super Admin.', 500)
  }

  return json({
    success: true,

    data: {
      ...formatArchiveRow(row),

      snapshot,
    },
  })
}

// ==========================================
// POST /api/kader/:id/mutasi
// ==========================================

// Mengembalikan ApiError jika ada alasan yang terlihat
// mengapa Mutasi tidak dapat dilakukan, atau null.

async function explainMutasiConflict(env, id, version) {
  const kader = await env.DB.prepare(
    `
    SELECT status_kader, version
    FROM kader
    WHERE id = ?
    LIMIT 1
  `,
  )
    .bind(id)
    .first()

  if (!kader) {
    return new ApiError('Data kader tidak ditemukan.', 404)
  }

  if (kader.status_kader === 'Mutasi') {
    return new ApiError('Kader sudah berada dalam Arsip Mutasi.', 409)
  }

  if (Number(kader.version) !== version) {
    return new ApiError('Data telah berubah. Muat ulang sebelum melakukan Mutasi.', 409)
  }

  const holder = await env.DB.prepare(
    `
    SELECT id
    FROM users
    WHERE kader_id = ?
      AND is_active = 1
    LIMIT 1
  `,
  )
    .bind(id)
    .first()

  if (holder) {
    // Akun SIPEKA bersifat kelembagaan (misalnya akun
    // ketumda). Kader ini tercatat sebagai pemegang akun
    // aktif, sehingga akses harus dialihkan terlebih dahulu.
    return new ApiError(
      'Kader tercatat sebagai pemegang akun SIPEKA aktif. Alihkan atau lepaskan pemegang akun terlebih dahulu.',
      409,
    )
  }

  return null
}

const MUTASI_RACE = 'Data berubah selama proses Mutasi. Muat ulang dan coba lagi.'

async function mutateKader(request, env, user, id) {
  const version = await readVersionBody(request)

  // Pemeriksaan awal untuk pesan error yang jelas.
  // Jaminan sebenarnya ada pada kondisi SQL di batch.

  const preError = await explainMutasiConflict(env, id, version)

  if (preError) {
    throw preError
  }

  const operationId = crypto.randomUUID()

  const now = new Date().toISOString()

  const statements = [
    // 1. Buat arsip aktif berisi snapshot state saat ini.
    env.DB.prepare(
      `
      INSERT INTO arsip_mutasi (
        kader_id,
        operation_id,
        snapshot_json,
        diarsipkan_pada,
        diarsipkan_oleh
      )
      SELECT
        k.id,
        ?1,
        ${SNAPSHOT_SQL},
        ?2,
        ?3
      FROM kader AS k
      WHERE k.id = ?4
        AND k.version = ?5
        AND k.status_kader <> 'Mutasi'
        AND NOT EXISTS (
          SELECT 1
          FROM users AS u
          WHERE u.kader_id = k.id
            AND u.is_active = 1
        )
    `,
    ).bind(operationId, now, user.id, id, version),

    // 2. Audit dicatat sebelum perubahan status,
    //    terikat pada arsip milik operasi ini.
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
        ?1,
        'kader',
        a.kader_id,
        'MUTASI',
        a.snapshot_json,
        json_object(
          'operationId', a.operation_id,
          'statusKader', 'Mutasi',
          'version', ?2
        )
      FROM arsip_mutasi AS a
      WHERE a.operation_id = ?3
    `,
    ).bind(user.id, version + 1, operationId),

    // 3. Ubah status master menjadi Mutasi.
    env.DB.prepare(
      `
      UPDATE kader
      SET
        status_kader = 'Mutasi',
        version = version + 1,
        updated_at = ?1
      WHERE id = ?2
        AND version = ?3
        AND status_kader <> 'Mutasi'
        AND EXISTS (
          SELECT 1
          FROM arsip_mutasi AS a
          WHERE a.kader_id = kader.id
            AND a.operation_id = ?4
        )
    `,
    ).bind(now, id, version, operationId),

    // 4. Assertion: semua langkah terjadi, atau tidak ada.
    env.DB.prepare(
      `
      INSERT INTO _sipeka_assert (ok)
      SELECT CASE
        WHEN NOT EXISTS (
          SELECT 1 FROM arsip_mutasi WHERE operation_id = ?1
        )
        AND NOT EXISTS (
          SELECT 1 FROM audit_log
          WHERE entity_type = 'kader'
            AND entity_id = ?2
            AND action = 'MUTASI'
            AND json_extract(after_json, '$.operationId') = ?1
        )
        THEN 1

        WHEN EXISTS (
          SELECT 1 FROM arsip_mutasi
          WHERE operation_id = ?1 AND kader_id = ?2
        )
        AND EXISTS (
          SELECT 1 FROM kader
          WHERE id = ?2
            AND version = ?3
            AND status_kader = 'Mutasi'
        )
        AND (
          SELECT COUNT(*) FROM audit_log
          WHERE entity_type = 'kader'
            AND entity_id = ?2
            AND action = 'MUTASI'
            AND json_extract(after_json, '$.operationId') = ?1
        ) = 1
        THEN 1

        ELSE 0
      END
    `,
    ).bind(operationId, id, version + 1),

    env.DB.prepare('DELETE FROM _sipeka_assert'),
  ]

  let results

  try {
    results = await env.DB.batch(statements)
  } catch (error) {
    if (isConflictError(error)) {
      console.warn('SIPEKA Mutasi rollback', { kaderId: id, reason: error.message })

      throw (await explainMutasiConflict(env, id, version)) || new ApiError(MUTASI_RACE, 409)
    }

    throw error
  }

  if (results[0].meta.changes !== 1) {
    // Tidak ada perubahan sama sekali (dijamin assertion).
    throw (await explainMutasiConflict(env, id, version)) || new ApiError(MUTASI_RACE, 409)
  }

  return json({
    success: true,

    message: 'Kader berhasil dipindahkan ke Arsip Mutasi.',

    data: {
      id,

      statusKader: 'Mutasi',

      version: version + 1,

      diarsipkanPada: now,
    },
  })
}

// ==========================================
// POST /api/arsip-mutasi/:id/restore
// ==========================================

// `row` dapat diberikan agar arsip hanya dibaca sekali.
// Membaca ulang di antara pemeriksaan dan penggunaan
// membuka race: arsip bisa sudah dihapus oleh pemulihan
// lain (temuan uji remote 2C, test concurrent restore).

async function explainRestoreConflict(env, id, version, row = undefined) {
  if (row === undefined) {
    row = await findArchive(env, id)
  }

  if (!row) {
    return new ApiError('Arsip Mutasi tidak ditemukan.', 404)
  }

  if (row.status_kader !== 'Mutasi') {
    console.error('SIPEKA Mutasi: arsip aktif untuk kader non-Mutasi', { kaderId: id })

    return new ApiError('Data arsip tidak konsisten. Hubungi Super Admin.', 500)
  }

  if (Number(row.version) !== version) {
    return new ApiError('Data telah berubah. Muat ulang sebelum memulihkan.', 409)
  }

  return null
}

const RESTORE_RACE = 'Data berubah selama proses pemulihan. Muat ulang dan coba lagi.'

async function restoreKader(request, env, user, id) {
  const version = await readVersionBody(request)

  const archive = await findArchive(env, id)

  const preError = await explainRestoreConflict(env, id, version, archive)

  if (preError) {
    throw preError
  }

  const snapshot = parseSnapshot(archive.snapshot_json, id)

  if (!snapshot) {
    console.error('SIPEKA Mutasi: snapshot tidak valid', { kaderId: id })

    throw new ApiError('Data arsip tidak valid. Hubungi Super Admin.', 500)
  }

  const archiveOperationId = archive.operation_id

  const restoreOperationId = crypto.randomUUID()

  const now = new Date().toISOString()

  // Status pemulihan dibaca langsung dari snapshot di
  // dalam SQL. Hanya status yang dikembalikan; master
  // data lain tidak ditimpa dengan snapshot lama.

  const restorableList = RESTORABLE_STATUSES.map((status) => `'${status}'`).join(', ')

  const statusFromSnapshot = `json_extract(a.snapshot_json, '$.kader.statusKader')`

  const statements = [
    // 1. Audit pemulihan, menyimpan seluruh arsip
    //    sebagai histori sebelum arsip aktif dihapus.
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
        ?1,
        'kader',
        k.id,
        'RESTORE_MUTASI',
        json_object(
          'statusKader', k.status_kader,
          'version', k.version,
          'archiveOperationId', a.operation_id,
          'diarsipkanPada', a.diarsipkan_pada,
          'diarsipkanOleh', a.diarsipkan_oleh,
          'snapshot', json(a.snapshot_json)
        ),
        json_object(
          'restoreOperationId', ?2,
          'statusKader', ${statusFromSnapshot},
          'version', k.version + 1
        )
      FROM kader AS k
      INNER JOIN arsip_mutasi AS a ON a.kader_id = k.id
      WHERE k.id = ?3
        AND k.version = ?4
        AND k.status_kader = 'Mutasi'
        AND a.operation_id = ?5
        AND ${statusFromSnapshot} IN (${restorableList})
    `,
    ).bind(user.id, restoreOperationId, id, version, archiveOperationId),

    // 2. Kembalikan status sebelum Mutasi.
    env.DB.prepare(
      `
      UPDATE kader
      SET
        status_kader = (
          SELECT ${statusFromSnapshot}
          FROM arsip_mutasi AS a
          WHERE a.kader_id = kader.id
            AND a.operation_id = ?1
        ),
        version = version + 1,
        updated_at = ?2
      WHERE id = ?3
        AND version = ?4
        AND status_kader = 'Mutasi'
        AND EXISTS (
          SELECT 1
          FROM arsip_mutasi AS a
          WHERE a.kader_id = kader.id
            AND a.operation_id = ?1
            AND ${statusFromSnapshot} IN (${restorableList})
        )
    `,
    ).bind(archiveOperationId, now, id, version),

    // 3. Hapus arsip aktif (histori tetap di audit_log).
    env.DB.prepare(
      `
      DELETE FROM arsip_mutasi
      WHERE kader_id = ?1
        AND operation_id = ?2
        AND EXISTS (
          SELECT 1
          FROM kader AS k
          WHERE k.id = arsip_mutasi.kader_id
            AND k.version = ?3
            AND k.status_kader <> 'Mutasi'
        )
    `,
    ).bind(id, archiveOperationId, version + 1),

    // 4. Assertion: semua langkah terjadi, atau tidak ada.
    //    Cabang pertama = operasi ini tidak mengubah apa pun:
    //    arsip masih utuh, ATAU arsip yang sama sudah
    //    dipulihkan tepat satu kali oleh operasi lain.
    env.DB.prepare(
      `
      INSERT INTO _sipeka_assert (ok)
      SELECT CASE
        WHEN NOT EXISTS (
          SELECT 1 FROM audit_log
          WHERE entity_type = 'kader'
            AND entity_id = ?1
            AND action = 'RESTORE_MUTASI'
            AND json_extract(after_json, '$.restoreOperationId') = ?2
        )
        AND (
          (
            EXISTS (
              SELECT 1 FROM kader
              WHERE id = ?1 AND status_kader = 'Mutasi'
            )
            AND EXISTS (
              SELECT 1 FROM arsip_mutasi
              WHERE kader_id = ?1 AND operation_id = ?3
            )
          )
          OR (
            SELECT COUNT(*) FROM audit_log
            WHERE entity_type = 'kader'
              AND entity_id = ?1
              AND action = 'RESTORE_MUTASI'
              AND json_extract(before_json, '$.archiveOperationId') = ?3
          ) = 1
        )
        THEN 1

        WHEN (
          SELECT COUNT(*) FROM audit_log
          WHERE entity_type = 'kader'
            AND entity_id = ?1
            AND action = 'RESTORE_MUTASI'
            AND json_extract(after_json, '$.restoreOperationId') = ?2
        ) = 1
        AND EXISTS (
          SELECT 1 FROM kader
          WHERE id = ?1
            AND version = ?4
            AND status_kader <> 'Mutasi'
        )
        AND NOT EXISTS (
          SELECT 1 FROM arsip_mutasi WHERE kader_id = ?1
        )
        THEN 1

        ELSE 0
      END
    `,
    ).bind(id, restoreOperationId, archiveOperationId, version + 1),

    env.DB.prepare('DELETE FROM _sipeka_assert'),
  ]

  let results

  try {
    results = await env.DB.batch(statements)
  } catch (error) {
    if (isConflictError(error)) {
      console.warn('SIPEKA Restore rollback', { kaderId: id, reason: error.message })

      throw (await explainRestoreConflict(env, id, version)) || new ApiError(RESTORE_RACE, 409)
    }

    throw error
  }

  if (results[0].meta.changes !== 1) {
    throw (await explainRestoreConflict(env, id, version)) || new ApiError(RESTORE_RACE, 409)
  }

  return json({
    success: true,

    message: 'Kader berhasil dipulihkan dari Arsip Mutasi.',

    data: {
      id,

      statusKader: snapshot.kader.statusKader,

      version: version + 1,
    },
  })
}

// ==========================================
// MUTASI ROUTER
// ==========================================

export async function handleMutasiRoutes(request, env, user) {
  const url = new URL(request.url)

  const path = url.pathname

  const method = request.method

  const isArchiveList = path === '/api/arsip-mutasi'

  const archiveDetailMatch = path.match(/^\/api\/arsip-mutasi\/([^/]+)$/)

  const restoreMatch = path.match(/^\/api\/arsip-mutasi\/([^/]+)\/restore$/)

  const mutasiMatch = path.match(/^\/api\/kader\/([^/]+)\/mutasi$/)

  if (!isArchiveList && !archiveDetailMatch && !restoreMatch && !mutasiMatch) {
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
    if (!ARCHIVE_ROLES.includes(user.role)) {
      throw new ApiError('Pengguna tidak memiliki izin mengakses Arsip Mutasi.', 403)
    }

    const match = archiveDetailMatch || restoreMatch || mutasiMatch

    const id = match ? decodeURIComponent(match[1]) : null

    if (id !== null && (!id.trim() || id.length > 100 || id.includes('/'))) {
      throw new ApiError('ID kader tidak valid.')
    }

    // --------------------------------------
    // READ
    // --------------------------------------

    if (isArchiveList || archiveDetailMatch) {
      if (method !== 'GET') {
        throw new ApiError('Metode tidak tersedia pada endpoint ini.', 405)
      }

      return isArchiveList ? await listArchives(url, env) : await getArchiveDetail(env, id)
    }

    // --------------------------------------
    // WRITE
    // --------------------------------------

    if (method !== 'POST') {
      throw new ApiError('Metode tidak tersedia pada endpoint ini.', 405)
    }

    const origin = request.headers.get('Origin')

    if (origin && origin !== url.origin) {
      throw new ApiError('Origin tidak diizinkan.', 403)
    }

    if (mutasiMatch) {
      return await mutateKader(request, env, user, id)
    }

    return await restoreKader(request, env, user, id)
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

    // Error lainnya ditangani index.js (500 generik).

    throw error
  }
}
