// SIPEKA 2C - local integration test (isolated local D1 via getPlatformProxy)
import { fileURLToPath } from 'node:url'
import { getPlatformProxy } from 'wrangler'
import { handleKaderRoutes } from '../../src/routes/kader.js'
import { handlePemanduRoutes } from '../../src/routes/pemandu.js'
import { handleMutasiRoutes } from '../../src/routes/mutasi.js'

const STATE = process.argv[2]
const { env, dispose } = await getPlatformProxy({
  configPath: fileURLToPath(new URL('../../wrangler.jsonc', import.meta.url)),
  persist: { path: STATE + '/v3' },
})
const DB = env.DB
const ORIGIN = 'https://sipeka.test'
const ADMIN = { id: 'TEST-U-ADMIN', role: 'admin', is_active: 1 }
const MEMBER = { id: 'TEST-U-MEMBER', role: 'member', is_active: 1 }

await DB.batch([
  DB.prepare("INSERT OR IGNORE INTO users (id,email,role) VALUES ('TEST-U-ADMIN','admin@test.invalid','admin')"),
  DB.prepare("INSERT OR IGNORE INTO users (id,email,role) VALUES ('TEST-U-MEMBER','member@test.invalid','member')"),
])

let assertionRollbacks = 0
const origWarn = console.warn
console.warn = (...a) => { if (JSON.stringify(a).includes('ok = 1')) assertionRollbacks++; origWarn(...a) }

const rows = []
const check = (name, expected, actual) => {
  const ok = JSON.stringify(expected) === JSON.stringify(actual)
  rows.push({ Test: name, Expected: JSON.stringify(expected), Actual: JSON.stringify(actual), Result: ok ? 'PASS' : 'FAIL' })
  return ok
}

async function call(user, path, method = 'GET', body, headers = {}) {
  const init = { method, headers: { ...headers } }
  if (body !== undefined) {
    init.headers['Content-Type'] ??= 'application/json'
    init.body = typeof body === 'string' ? body : JSON.stringify(body)
  }
  const req = () => new Request(ORIGIN + path, init)
  const res =
    (await handleMutasiRoutes(req(), env, user)) ||
    (await handleKaderRoutes(req(), env, user)) ||
    (await handlePemanduRoutes(req(), env, user))
  if (!res) return { status: 404, data: null }
  return { status: res.status, data: await res.json() }
}
const one = async (sql, ...b) => DB.prepare(sql).bind(...b).first()
const count = async (sql, ...b) => Number((await one(sql, ...b))?.n)
const arsipCount = (id) => count('SELECT COUNT(*) n FROM arsip_mutasi WHERE kader_id=?', id)
const auditCount = (id, action) => count('SELECT COUNT(*) n FROM audit_log WHERE entity_id=? AND action=?', id, action)

async function create(nama, extra = {}) {
  const r = await call(ADMIN, '/api/kader', 'POST', { nama: 'TEST-2C-' + nama, statusKader: 'Aktif', jenjang: 'AB2', ...extra })
  if (r.status !== 201) throw new Error('create failed ' + JSON.stringify(r))
  return r.data.data
}

// ---------- 1. Kader biasa ----------
{
  const k = await create('BIASA', { statusKader: 'Kurang Aktif' })
  const u = `/api/kader/${k.id}/mutasi`
  let r
  r = await call(ADMIN, u, 'POST', { version: 0 }); check('1.01 Mutasi version 0 -> 400', 400, r.status)
  r = await call(ADMIN, u, 'POST', { version: 1, statusKader: 'Aktif' }); check('1.02 Field tambahan -> 400', 400, r.status)
  r = await call(ADMIN, u, 'POST', 'version=1', { 'Content-Type': 'text/plain' }); check('1.03 Content-Type salah -> 415', 415, r.status)
  r = await call(ADMIN, u, 'GET'); check('1.04 GET /mutasi -> 405', 405, r.status)
  r = await call(ADMIN, u, 'POST', { version: 1 }, { Origin: 'https://evil.test' }); check('1.05 Origin asing -> 403', 403, r.status)
  r = await call(ADMIN, u, 'POST', { version: 2 }); check('1.06 Version basi -> 409', 409, r.status)
  r = await call(ADMIN, '/api/kader/TIDAK-ADA/mutasi', 'POST', { version: 1 }); check('1.07 ID tidak ada -> 404', 404, r.status)
  r = await call(ADMIN, `/api/kader/${'x'.repeat(101)}/mutasi`, 'POST', { version: 1 }); check('1.08 ID > 100 char -> 400', 400, r.status)
  check('1.09 Belum ada arsip/audit', [0, 0], [await arsipCount(k.id), await auditCount(k.id, 'MUTASI')])

  r = await call(ADMIN, u, 'POST', { version: 1 }); check('1.10 Mutasi sukses -> 200', 200, r.status)
  check('1.11 Response {success, version 2}', [true, 2], [r.data?.success, r.data?.data?.version])
  const row = await one('SELECT status_kader, version FROM kader WHERE id=?', k.id)
  check('1.12 DB status Mutasi, version 2', ['Mutasi', 2], [row.status_kader, row.version])
  check('1.13 Arsip 1, audit MUTASI 1', [1, 1], [await arsipCount(k.id), await auditCount(k.id, 'MUTASI')])

  r = await call(ADMIN, u, 'POST', { version: 1 }); check('1.14 Replay version lama -> 409', 409, r.status)
  r = await call(ADMIN, u, 'POST', { version: 2 }); check('1.15 Mutasi ulang -> 409', 409, r.status)
  check('1.16 Audit MUTASI tetap 1', 1, await auditCount(k.id, 'MUTASI'))
  check('1.17 Error punya error+message', true, !!(r.data?.error && r.data?.message))

  r = await call(ADMIN, `/api/kader?search=${encodeURIComponent('TEST-2C-BIASA')}`)
  check('1.18 Tidak muncul di daftar operasional', false, r.data.data.some((x) => x.id === k.id))
  r = await call(ADMIN, `/api/kader/${k.id}`); check('1.19 GET kader Mutasi -> 404', 404, r.status)
  r = await call(ADMIN, `/api/kader/${k.id}`, 'PATCH', { version: 2, nama: 'X' }); check('1.20 PATCH kader Mutasi -> 404', 404, r.status)

  r = await call(ADMIN, `/api/arsip-mutasi/${k.id}`); check('1.21 Detail arsip -> 200', 200, r.status)
  const snap = r.data?.data?.snapshot
  check('1.22 Snapshot status sebelum Mutasi', 'Kurang Aktif', snap?.kader?.statusKader)
  check('1.23 Snapshot id & schemaVersion', [k.id, 1], [snap?.kader?.id, snap?.schemaVersion])

  r = await call(ADMIN, `/api/arsip-mutasi/${k.id}/restore`, 'POST', { version: 1 }); check('1.24 Restore version basi -> 409', 409, r.status)
  r = await call(ADMIN, `/api/arsip-mutasi/${k.id}/restore`, 'POST', { version: 2 }); check('1.25 Restore sukses -> 200', 200, r.status)
  check('1.26 Response status & version 3', ['Kurang Aktif', 3], [r.data?.data?.statusKader, r.data?.data?.version])
  const row2 = await one('SELECT status_kader, version FROM kader WHERE id=?', k.id)
  check('1.27 DB dipulihkan (bukan Aktif), version naik', ['Kurang Aktif', 3], [row2.status_kader, row2.version])
  check('1.28 Arsip 0, audit RESTORE 1', [0, 1], [await arsipCount(k.id), await auditCount(k.id, 'RESTORE_MUTASI')])
  const ra = await one("SELECT before_json FROM audit_log WHERE entity_id=? AND action='RESTORE_MUTASI'", k.id)
  check('1.29 Audit restore simpan snapshot historis', 'Kurang Aktif', JSON.parse(ra.before_json)?.snapshot?.kader?.statusKader)
  r = await call(ADMIN, `/api/arsip-mutasi/${k.id}/restore`, 'POST', { version: 3 }); check('1.30 Restore ulang -> 404', 404, r.status)

  r = await call(ADMIN, u, 'POST', { version: 3 }); check('1.31 Mutasi berulang -> 200', 200, r.status)
  r = await call(ADMIN, `/api/arsip-mutasi/${k.id}/restore`, 'POST', { version: 4 }); check('1.32 Restore berulang -> 200', 200, r.status)
  check('1.33 Audit MUTASI=2, RESTORE=2', [2, 2], [await auditCount(k.id, 'MUTASI'), await auditCount(k.id, 'RESTORE_MUTASI')])
}

// ---------- 2. Pemandu + mentee ----------
{
  const p = await create('PEMANDU', { jenjang: 'AB3', peran: { pemandu: true, instruktur: true } })
  const m = await create('MENTEE', { jenjang: 'AB1', pemanduId: p.id })
  const p2 = await create('PEMANDU-2', { jenjang: 'AB2', peran: { pemandu: true } })
  let r = await call(ADMIN, `/api/pemandu/${p.id}/profil`, 'PATCH', { version: 0, kesibukan: 'TEST-2C PROFIL', noHp: '08123456789', materi: ['Materi A', 'Materi B'] })
  check('2.01 Buat profil Pemandu -> 201', 201, r.status)
  r = await call(ADMIN, `/api/kader/${p.id}/mutasi`, 'POST', { version: 1 }); check('2.02 Mutasi Pemandu -> 200', 200, r.status)
  r = await call(ADMIN, `/api/pemandu/${p.id}`); check('2.03 Hilang dari Database Pemandu', 404, r.status)
  r = await call(ADMIN, `/api/pemandu/${p.id}/profil`, 'PATCH', { version: 1, kesibukan: 'X' }); check('2.04 Edit profil Pemandu Mutasi -> 404', 404, r.status)
  check('2.05 Profil tetap tersimpan', 1, await count('SELECT COUNT(*) n FROM profil_pemandu WHERE kader_id=?', p.id))
  r = await call(ADMIN, `/api/arsip-mutasi/${p.id}`)
  const snap = r.data.data.snapshot
  check('2.06 Snapshot peran Pemandu & Instruktur', [1, 1], [snap.kader.isPemandu, snap.kader.isInstruktur])
  check('2.07 Snapshot profil, materi = array', ['TEST-2C PROFIL', ['Materi A', 'Materi B']], [snap.profilPemandu?.kesibukan, snap.profilPemandu?.materi])
  check('2.08 Snapshot mentee tanpa nama', [{ id: m.id, statusKader: 'Aktif', version: 1 }], snap.mentee)
  const mm = (await call(ADMIN, `/api/kader/${m.id}`)).data.data
  check('2.09 Relasi mentee dipertahankan', p.id, mm.pemanduId)
  r = await call(ADMIN, `/api/kader/${m.id}`, 'PATCH', { version: mm.version, nama: 'TEST-2C-MENTEE-EDIT' }); check('2.10 Edit mentee (Pemandu Mutasi) -> 200', 200, r.status)
  const c = await create('KADER-BARU', { jenjang: 'AB1' })
  r = await call(ADMIN, `/api/kader/${c.id}`, 'PATCH', { version: 1, pemanduId: p.id }); check('2.11 Assign ke Pemandu Mutasi -> 400', 400, r.status)

  r = await call(ADMIN, `/api/arsip-mutasi/${p.id}/restore`, 'POST', { version: 2 }); check('2.12 Restore Pemandu -> 200', 200, r.status)
  r = await call(ADMIN, `/api/pemandu/${p.id}`); check('2.13 Pemandu kembali, mentee 1', [200, 1], [r.status, r.data?.data?.jumlahMentee])
  check('2.14 Profil utuh (version 1)', [1, 'TEST-2C PROFIL'], [r.data?.data?.profil?.version, r.data?.data?.profil?.kesibukan])

  r = await call(ADMIN, `/api/kader/${p.id}/mutasi`, 'POST', { version: 3 }); check('2.15 Mutasi Pemandu lagi -> 200', 200, r.status)
  const mm2 = (await call(ADMIN, `/api/kader/${m.id}`)).data.data
  r = await call(ADMIN, `/api/kader/${m.id}`, 'PATCH', { version: mm2.version, pemanduId: p2.id }); check('2.16 Alihkan mentee -> 200', 200, r.status)
  r = await call(ADMIN, `/api/arsip-mutasi/${p.id}/restore`, 'POST', { version: 4 }); check('2.17 Restore Pemandu (2) -> 200', 200, r.status)
  const mm3 = (await call(ADMIN, `/api/kader/${m.id}`)).data.data
  check('2.18 Mentee dialihkan tidak ditarik kembali', p2.id, mm3.pemanduId)
}

// ---------- 3. Pemegang akun aktif ----------
{
  const k = await create('PEMEGANG-AKUN')
  await DB.prepare("INSERT INTO users (id,kader_id,email,role,is_active) VALUES ('TEST-U-HOLDER',?,'holder@test.invalid','member',1)").bind(k.id).run()
  let r = await call(ADMIN, `/api/kader/${k.id}/mutasi`, 'POST', { version: 1 }); check('3.01 Mutasi pemegang akun aktif -> 409', 409, r.status)
  check('3.02 Pesan menyebut pemegang akun', true, /pemegang akun/.test(r.data?.message || ''))
  check('3.03 Tidak ada arsip/audit', [0, 0], [await arsipCount(k.id), await auditCount(k.id, 'MUTASI')])
  await DB.prepare("UPDATE users SET is_active=0 WHERE id='TEST-U-HOLDER'").run()
  r = await call(ADMIN, `/api/kader/${k.id}/mutasi`, 'POST', { version: 1 }); check('3.04 Akun nonaktif -> Mutasi 200', 200, r.status)
}

// ---------- 4. Konkurensi ----------
{
  const k = await create('KONKUREN')
  const res = await Promise.all([1, 2, 3].map(() => call(ADMIN, `/api/kader/${k.id}/mutasi`, 'POST', { version: 1 })))
  check('4.01 3 Mutasi bersamaan', [200, 409, 409], res.map((x) => x.status).sort())
  check('4.02 Arsip 1, audit 1', [1, 1], [await arsipCount(k.id), await auditCount(k.id, 'MUTASI')])
  const rr = await Promise.all([1, 2, 3].map(() => call(ADMIN, `/api/arsip-mutasi/${k.id}/restore`, 'POST', { version: 2 })))
  const st = rr.map((x) => x.status).sort()
  check('4.03 3 Restore bersamaan: satu 200, sisa 404/409, tanpa 500', true, st[0] === 200 && st.slice(1).every((s) => s === 404 || s === 409))
  check('4.04 Audit RESTORE 1, arsip 0', [1, 0], [await auditCount(k.id, 'RESTORE_MUTASI'), await arsipCount(k.id)])

  const k2 = await create('KONKUREN-PATCH')
  const [a, b] = await Promise.all([
    call(ADMIN, `/api/kader/${k2.id}/mutasi`, 'POST', { version: 1 }),
    call(ADMIN, `/api/kader/${k2.id}`, 'PATCH', { version: 1, nama: 'TEST-2C-KONKUREN-PATCH-EDIT' }),
  ])
  check('4.05 Mutasi vs PATCH: tepat satu 200', 1, [a.status, b.status].filter((s) => s === 200).length)
  check('4.06 Mutasi vs PATCH: version 2', 2, (await one('SELECT version FROM kader WHERE id=?', k2.id)).version)
}

{
  // Regresi temuan remote: concurrent restore -> 500
  const all = []
  for (let round = 0; round < 5; round++) {
    const k = await create(`STRESS-${round}`)
    const mu = await Promise.all(Array.from({ length: 10 }, () => call(ADMIN, `/api/kader/${k.id}/mutasi`, 'POST', { version: 1 })))
    const rs = await Promise.all(Array.from({ length: 10 }, () => call(ADMIN, `/api/arsip-mutasi/${k.id}/restore`, 'POST', { version: 2 })))
    all.push(...mu.map((x) => x.status), ...rs.map((x) => x.status))
    check(`4.08.${round} 10x Mutasi + 10x Restore: tepat satu 200 masing-masing`, [1, 1], [mu.filter((x) => x.status === 200).length, rs.filter((x) => x.status === 200).length])
  }
  check('4.09 Tidak ada 500 dari 100 request bersamaan', 0, all.filter((s) => s >= 500).length)
}
check('4.07 Konflik normal tidak memicu assertion rollback', 0, assertionRollbacks)

// ---------- 5. Filter & pagination ----------
{
  for (let i = 0; i < 3; i++) {
    const k = await create(`FILTER-${i}`, { komisariat: 'TEST-2C-KOM', jenjang: i === 0 ? 'AB1' : 'AB2', peran: { pemandu: i === 2, instruktur: false } })
    await call(ADMIN, `/api/kader/${k.id}/mutasi`, 'POST', { version: 1 })
  }
  const q = encodeURIComponent('TEST-2C-FILTER')
  const t = async (qs) => (await call(ADMIN, `/api/arsip-mutasi?${qs}`)).data
  check('5.01 Search', 3, (await t(`search=${q}`)).pagination.total)
  check('5.02 Search "%" bukan wildcard', 0, (await t(`search=${encodeURIComponent('%')}`)).pagination.total)
  check('5.03 Filter jenjang AB2', 2, (await t(`search=${q}&jenjang=AB2`)).pagination.total)
  check('5.04 Filter pemandu=true', 1, (await t(`search=${q}&pemandu=true`)).pagination.total)
  check('5.05 Filter komisariat', 3, (await t('komisariat=TEST-2C-KOM')).pagination.total)
  check('5.06 Pagination hal 1 / hal 2', [2, 1], [(await t(`search=${q}&limit=2&page=1`)).data.length, (await t(`search=${q}&limit=2&page=2`)).data.length])
  check('5.07 limit=101 -> 400', 400, (await call(ADMIN, '/api/arsip-mutasi?limit=101')).status)
  check('5.08 jenjang=AB4 -> 400', 400, (await call(ADMIN, '/api/arsip-mutasi?jenjang=AB4')).status)
}

// ---------- 6. RBAC ----------
{
  const id = (await one('SELECT kader_id FROM arsip_mutasi LIMIT 1')).kader_id
  const cases = [
    ['/api/arsip-mutasi', 'GET'],
    [`/api/arsip-mutasi/${id}`, 'GET'],
    [`/api/kader/${id}/mutasi`, 'POST', { version: 1 }],
    [`/api/arsip-mutasi/${id}/restore`, 'POST', { version: 2 }],
  ]
  let n = 1
  for (const [p, m, b] of cases) check(`6.0${n++} Member ${m} ${p.replace(id, ':id')} -> 403`, 403, (await call(MEMBER, p, m, b)).status)
  check('6.05 Tanpa user -> 401', 401, (await call(null, '/api/arsip-mutasi')).status)
  check('6.06 Member tetap baca kader (regresi)', 200, (await call(MEMBER, '/api/kader')).status)
  check('6.07 Member tetap baca pemandu (regresi)', 200, (await call(MEMBER, '/api/pemandu')).status)
}

// ---------- 7. Invariant database ----------
{
  const k = await create('INVARIANT')
  const tryErr = async (stmts) => {
    try { await DB.batch(stmts); return 'OK' } catch (e) {
      return String(e.message).match(/SIPEKA_INVARIANT|CHECK constraint failed: ok = 1|UNIQUE constraint failed/)?.[0] || e.message
    }
  }
  check('7.01 UPDATE langsung ke Mutasi tanpa arsip', 'SIPEKA_INVARIANT', await tryErr([DB.prepare("UPDATE kader SET status_kader='Mutasi' WHERE id=?").bind(k.id)]))
  const mid = (await one("SELECT a.kader_id FROM arsip_mutasi a JOIN kader k ON k.id=a.kader_id WHERE k.status_kader='Mutasi' LIMIT 1")).kader_id
  check('7.02 DELETE arsip selama Mutasi', 'SIPEKA_INVARIANT', await tryErr([DB.prepare('DELETE FROM arsip_mutasi WHERE kader_id=?').bind(mid)]))
  check('7.03 INSERT arsip untuk kader sudah Mutasi', 'SIPEKA_INVARIANT', await tryErr([DB.prepare("INSERT INTO arsip_mutasi (kader_id, operation_id, snapshot_json) VALUES (?, 'op-x', '{}')").bind(mid)]))
  check('7.04 Snapshot bukan JSON ditolak', true, (await tryErr([DB.prepare("INSERT INTO arsip_mutasi (kader_id, operation_id, snapshot_json) VALUES (?, 'op-y', 'bukan json')").bind(k.id)])) !== 'OK')
  check('7.05 Arsip ke kader tak ada (FK) ditolak', true, (await tryErr([DB.prepare("INSERT INTO arsip_mutasi (kader_id, operation_id, snapshot_json) VALUES ('NOPE', 'op-z', '{}')")])) !== 'OK')
  const before = await count('SELECT COUNT(*) n FROM audit_log')
  check('7.06 Assertion gagal -> error', 'CHECK constraint failed: ok = 1', await tryErr([
    DB.prepare("INSERT INTO audit_log (entity_type,entity_id,action) VALUES ('test','x','ROLLBACK-PROBE')"),
    DB.prepare('INSERT INTO _sipeka_assert (ok) VALUES (0)'),
  ]))
  check('7.07 Assertion gagal -> statement sebelumnya di-ROLLBACK', before, await count('SELECT COUNT(*) n FROM audit_log'))
  check('7.08 _sipeka_assert selalu kosong', 0, await count('SELECT COUNT(*) n FROM _sipeka_assert'))
  check('7.09 0-row statement TIDAK rollback (bukti C1)', 'OK', await tryErr([
    DB.prepare("INSERT INTO audit_log (entity_type,entity_id,action) VALUES ('test','x','PARTIAL-PROBE')"),
    DB.prepare("UPDATE kader SET nama='x' WHERE id='TIDAK-ADA'"),
  ]))
  check('7.10 ...baris pertama tetap commit', 1, await count("SELECT COUNT(*) n FROM audit_log WHERE action='PARTIAL-PROBE'"))
  await DB.prepare("DELETE FROM audit_log WHERE entity_type='test'").run()
}

// ---------- 8. Regresi 2A ----------
{
  const k = await create('REGRESI')
  check('8.01 PATCH status Mutasi -> 400', 400, (await call(ADMIN, `/api/kader/${k.id}`, 'PATCH', { version: 1, statusKader: 'Mutasi' })).status)
  check('8.02 POST AB1 Pemandu -> 400', 400, (await call(ADMIN, '/api/kader', 'POST', { nama: 'TEST-2C-X', jenjang: 'AB1', peran: { pemandu: true } })).status)
  check('8.03 PATCH biasa -> 200', 200, (await call(ADMIN, `/api/kader/${k.id}`, 'PATCH', { version: 1, kampus: 'TEST' })).status)
  check('8.04 Member POST kader -> 403', 403, (await call(MEMBER, '/api/kader', 'POST', { nama: 'TEST-2C-Y' })).status)
}

// ---------- 9. Query integritas ----------
{
  check('9.a Kader Mutasi tanpa arsip', 0, await count("SELECT COUNT(*) n FROM kader k WHERE status_kader='Mutasi' AND NOT EXISTS (SELECT 1 FROM arsip_mutasi a WHERE a.kader_id=k.id)"))
  check('9.b Arsip untuk kader non-Mutasi', 0, await count("SELECT COUNT(*) n FROM arsip_mutasi a LEFT JOIN kader k ON k.id=a.kader_id WHERE k.id IS NULL OR k.status_kader<>'Mutasi'"))
  check('9.c Kader Mutasi dengan akun aktif', 0, await count("SELECT COUNT(*) n FROM users u JOIN kader k ON k.id=u.kader_id WHERE k.status_kader='Mutasi' AND u.is_active=1"))
  check('9.d Saldo audit MUTASI-RESTORE cocok status', 0, await count(
    "SELECT COUNT(*) n FROM (SELECT k.status_kader st, SUM(a.action='MUTASI')-SUM(a.action='RESTORE_MUTASI') bal FROM kader k JOIN audit_log a ON a.entity_id=k.id GROUP BY k.id) WHERE bal <> (st='Mutasi')"))
  check('9.e PRAGMA foreign_key_check kosong', 0, (await DB.prepare('PRAGMA foreign_key_check').all()).results.length)
}

console.table(rows.map(({ Test, Expected, Actual, Result }) => ({ Test, Expected: Expected.slice(0, 40), Actual: Actual.slice(0, 40), Result })))
const pass = rows.filter((r) => r.Result === 'PASS').length
console.log(`\nRESULT: ${pass}/${rows.length} PASS`)
for (const r of rows.filter((x) => x.Result === 'FAIL')) console.log('FAIL:', r)
await dispose()
process.exit(pass === rows.length ? 0 : 1)
