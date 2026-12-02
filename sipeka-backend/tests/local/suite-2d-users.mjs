// SIPEKA 2D (email-only accounts) - local integration test
import { fileURLToPath } from 'node:url'
import { getPlatformProxy } from 'wrangler'
import { handleKaderRoutes } from '../../src/routes/kader.js'
import { handleMutasiRoutes } from '../../src/routes/mutasi.js'
import { handleUserRoutes } from '../../src/routes/users.js'

const STATE = process.argv[2]
const { env, dispose } = await getPlatformProxy({
  configPath: fileURLToPath(new URL('../../wrangler.jsonc', import.meta.url)),
  persist: { path: STATE + '/v3' },
})
const DB = env.DB
const ORIGIN = 'https://sipeka.test'
const SA = { id: 'sipeka-superadmin-001', role: 'super_admin', is_active: 1 }

const rows = []
const check = (name, expected, actual) => {
  const ok = JSON.stringify(expected) === JSON.stringify(actual)
  rows.push({ Test: name, Expected: JSON.stringify(expected), Actual: JSON.stringify(actual), Result: ok ? 'PASS' : 'FAIL' })
}
async function call(user, path, method = 'GET', body, headers = {}) {
  const init = { method, headers: { ...headers } }
  if (body !== undefined) { init.headers['Content-Type'] ??= 'application/json'; init.body = JSON.stringify(body) }
  const req = () => new Request(ORIGIN + path, init)
  const res = (await handleMutasiRoutes(req(), env, user)) || (await handleUserRoutes(req(), env, user)) || (await handleKaderRoutes(req(), env, user))
  return res ? { status: res.status, data: await res.json() } : { status: 404, data: null }
}
const one = async (sql, ...b) => DB.prepare(sql).bind(...b).first()
const count = async (sql, ...b) => Number((await one(sql, ...b))?.n)
const tryErr = async (sql, ...b) => { try { await DB.prepare(sql).bind(...b).run(); return 'OK' } catch (e) { return /SIPEKA_INVARIANT/.test(e.message) ? 'SIPEKA_INVARIANT' : e.message } }
const userAudit = (id, action) => count("SELECT COUNT(*) n FROM audit_log WHERE entity_type='user' AND entity_id=? AND action=?", id, action)
const createUser = (body, actor = SA) => call(actor, '/api/users', 'POST', body)

// 0. Migration
{
  const sa = (await call(SA, `/api/users/${SA.id}`)).data.data
  check('0.01 Bootstrap namaAkun/version/role', ['super-admin', 1, 'super_admin', true], [sa.namaAkun, sa.version, sa.role, sa.isActive])
  check('0.02 Trigger pemegang tidak ada', 0, await count("SELECT COUNT(*) n FROM sqlite_master WHERE name IN ('trg_users_holder_valid_insert','trg_users_holder_valid_update','trg_kader_mutasi_requires_no_active_holder','trg_kader_jenjang_member_holder')"))
  check('0.03 Response tidak memuat kaderId/pemegang', [false, false], ['kaderId' in sa, 'pemegang' in sa])
}

// 1. Create & validasi
let KETUMDA, MEMBER
{
  let r = await createUser({ namaAkun: 'ketumda', jabatan: 'Ketua Umum Daerah', email: 'Ketumda@Test.Invalid', role: 'admin' })
  check('1.01 Buat ketumda (admin) -> 201', 201, r.status)
  KETUMDA = r.data.data
  check('1.02 Email lowercase', 'ketumda@test.invalid', KETUMDA.email)
  check('1.03 Audit CREATE = 1', 1, await userAudit(KETUMDA.id, 'CREATE'))
  check('1.04a Member tanpa komisariat -> 400', 400, (await createUser({ namaAkun: 'kaderisasi-fatahillah', email: 'fatahillah@test.invalid', role: 'member' })).status)
  r = await createUser({ namaAkun: 'kaderisasi-fatahillah', email: 'fatahillah@test.invalid', role: 'member', komisariat: 'Fatahillah UNNES' })
  check('1.04 Jabatan opsional, komisariat tersimpan -> 201', [201, null, 'Fatahillah UNNES'], [r.status, r.data.data?.jabatan, r.data.data?.komisariat])
  MEMBER = r.data.data
  check('1.05 kaderId ditolak -> 400', 400, (await createUser({ namaAkun: 'abc', email: 'k@test.invalid', role: 'member', kaderId: 'x' })).status)
  check('1.06 Nama akun invalid -> 400', 400, (await createUser({ namaAkun: 'Ketua Umum!', email: 'a@test.invalid', role: 'admin' })).status)
  check('1.07 Email invalid -> 400', 400, (await createUser({ namaAkun: 'abc', email: 'bukan-email', role: 'admin' })).status)
  check('1.08 Role viewer -> 400', 400, (await createUser({ namaAkun: 'abc', email: 'c@test.invalid', role: 'viewer' })).status)
  check('1.09 Field id -> 400', 400, (await createUser({ id: 'x', namaAkun: 'abc', email: 'd@test.invalid', role: 'admin' })).status)
  r = await createUser({ namaAkun: 'KETUMDA', email: 'e@test.invalid', role: 'admin' })
  check('1.10 Nama akun duplikat -> 409', [409, true], [r.status, /Nama akun/.test(r.data.message)])
  r = await createUser({ namaAkun: 'lain', email: 'KETUMDA@test.invalid', role: 'admin' })
  check('1.11 Email duplikat (beda huruf) -> 409', [409, true], [r.status, /Email/.test(r.data.message)])
  check('1.12 Tidak ada audit untuk create gagal', 0, await count("SELECT COUNT(*) n FROM audit_log WHERE entity_type='user' AND json_extract(after_json,'$.namaAkun') IN ('lain','abc')"))
  check('1.13 Content-Type salah -> 415', 415, (await call(SA, '/api/users', 'POST', { namaAkun: 'zz' }, { 'Content-Type': 'text/plain' })).status)
  check('1.14 Origin asing -> 403', 403, (await call(SA, '/api/users', 'POST', { namaAkun: 'zz', email: 'zz@test.invalid', role: 'admin' }, { Origin: 'https://evil.test' })).status)
  check('1.15 DELETE -> 405', 405, (await call(SA, `/api/users/${KETUMDA.id}`, 'DELETE')).status)
  check('1.16 ID tidak ada -> 404', 404, (await call(SA, '/api/users/tidak-ada')).status)
}

// 2. Update
{
  const id = MEMBER.id
  check('2.01 Version basi -> 409', 409, (await call(SA, `/api/users/${id}`, 'PATCH', { version: 2, jabatan: 'X' })).status)
  check('2.02 Tanpa perubahan -> 400', 400, (await call(SA, `/api/users/${id}`, 'PATCH', { version: 1 })).status)
  check('2.03 Ubah namaAkun -> 400', 400, (await call(SA, `/api/users/${id}`, 'PATCH', { version: 1, namaAkun: 'baru' })).status)
  check('2.04 kaderId -> 400', 400, (await call(SA, `/api/users/${id}`, 'PATCH', { version: 1, kaderId: 'x' })).status)
  let r = await call(SA, `/api/users/${id}`, 'PATCH', { version: 1, email: 'fatahillah.baru@test.invalid', jabatan: 'Kadept Kaderisasi' })
  check('2.05 Ganti email + jabatan -> 200, version 2', [200, 2, 'fatahillah.baru@test.invalid'], [r.status, r.data.data?.version, r.data.data?.email])
  const a = await one("SELECT before_json, after_json FROM audit_log WHERE entity_type='user' AND entity_id=? AND action='UPDATE'", id)
  check('2.06 Audit mencatat email lama & baru', ['fatahillah@test.invalid', 'fatahillah.baru@test.invalid'], [JSON.parse(a.before_json).email, JSON.parse(a.after_json).email])
  r = await call(SA, `/api/users/${id}`, 'PATCH', { version: 2, role: 'admin' }); check('2.07 Naikkan role -> 200', [200, 'admin'], [r.status, r.data.data?.role])
  r = await call(SA, `/api/users/${id}`, 'PATCH', { version: 3, komisariat: null, role: 'member' }); check('2.07a Member tanpa komisariat (PATCH) -> 400', 400, r.status)
  r = await call(SA, `/api/users/${id}`, 'PATCH', { version: 3, role: 'member', isActive: false }); check('2.08 Turunkan + nonaktif -> 200', [200, false], [r.status, r.data.data?.isActive])
  r = await call(SA, `/api/users/${id}`, 'PATCH', { version: 4, isActive: true }); check('2.09 Aktifkan kembali -> 200', 200, r.status)
  r = await call(SA, `/api/users/${id}`, 'PATCH', { version: 5, email: 'KETUMDA@TEST.INVALID' }); check('2.10 Email bentrok -> 409', 409, r.status)
  const res = await Promise.all(Array.from({ length: 5 }, (_, i) => call(SA, `/api/users/${id}`, 'PATCH', { version: 5, jabatan: 'Paralel ' + i })))
  check('2.11 5 PATCH paralel: tepat satu 200', [1, 4], [res.filter((x) => x.status === 200).length, res.filter((x) => x.status === 409).length])
  check('2.12 Audit UPDATE = 5 (tanpa ganda)', 5, await userAudit(id, 'UPDATE'))
}

// 3. Proteksi diri, Super Admin terakhir, eskalasi
{
  const me = (await call(SA, `/api/users/${SA.id}`)).data.data
  check('3.01 Ubah role sendiri -> 403', 403, (await call(SA, `/api/users/${SA.id}`, 'PATCH', { version: me.version, role: 'admin' })).status)
  check('3.02 Nonaktifkan diri -> 403', 403, (await call(SA, `/api/users/${SA.id}`, 'PATCH', { version: me.version, isActive: false })).status)
  check('3.03 Ubah email sendiri -> 403', 403, (await call(SA, `/api/users/${SA.id}`, 'PATCH', { version: me.version, email: 'x@test.invalid' })).status)
  check('3.04 Ubah jabatan sendiri -> 200', 200, (await call(SA, `/api/users/${SA.id}`, 'PATCH', { version: me.version, jabatan: 'Super Admin SIPEKA' })).status)
  check('3.05 Trigger: nonaktifkan SA terakhir', 'SIPEKA_INVARIANT', await tryErr('UPDATE users SET is_active=0 WHERE id=?', SA.id))
  check('3.06 Trigger: turunkan SA terakhir', 'SIPEKA_INVARIANT', await tryErr("UPDATE users SET role='admin' WHERE id=?", SA.id))
  check('3.07 Trigger: hapus akun', 'SIPEKA_INVARIANT', await tryErr('DELETE FROM users WHERE id=?', KETUMDA.id))
  const SA2u = (await createUser({ namaAkun: 'super-admin-2', email: 'sa2@test.invalid', role: 'super_admin' })).data.data
  const SA2 = { id: SA2u.id, role: 'super_admin', is_active: 1 }
  const v = (await call(SA, `/api/users/${SA.id}`)).data.data.version
  check('3.08 SA2 nonaktifkan SA bootstrap -> 200', 200, (await call(SA2, `/api/users/${SA.id}`, 'PATCH', { version: v, isActive: false })).status)
  check('3.09 Trigger: SA2 kini terakhir', 'SIPEKA_INVARIANT', await tryErr('UPDATE users SET is_active=0 WHERE id=?', SA2.id))
  check('3.10 SA2 aktifkan kembali bootstrap -> 200', 200, (await call(SA2, `/api/users/${SA.id}`, 'PATCH', { version: v + 1, isActive: true })).status)
  const ADMIN = { id: KETUMDA.id, role: 'admin', is_active: 1 }
  const MEM = { id: MEMBER.id, role: 'member', is_active: 1 }
  check('3.11 Admin GET users -> 403', 403, (await call(ADMIN, '/api/users')).status)
  check('3.12 Admin naikkan diri -> 403', 403, (await call(ADMIN, `/api/users/${KETUMDA.id}`, 'PATCH', { version: 1, role: 'super_admin' })).status)
  check('3.13 Member POST users -> 403', 403, (await call(MEM, '/api/users', 'POST', { namaAkun: 'zz', email: 'zz@test.invalid', role: 'super_admin' })).status)
  check('3.14 Tanpa user -> 401', 401, (await call(null, '/api/users')).status)
  check('3.15 Role admin tidak tereskalasi', 'admin', (await one('SELECT role FROM users WHERE id=?', KETUMDA.id)).role)
}

// 4. Kader/Mutasi tidak terpengaruh akun
{
  const k = (await call(SA, '/api/kader', 'POST', { nama: 'TEST-2D-KADER', statusKader: 'Aktif', jenjang: 'AB2' })).data.data
  check('4.01 Turunkan jenjang kader bebas -> 200', 200, (await call(SA, `/api/kader/${k.id}`, 'PATCH', { version: 1, jenjang: 'AB1' })).status)
  check('4.02 Mutasi kader -> 200', 200, (await call(SA, `/api/kader/${k.id}/mutasi`, 'POST', { version: 2 })).status)
}

// 5. List
{
  const t = async (qs) => (await call(SA, `/api/users?${qs}`)).data
  const all = await t('')
  check('5.01 List total', 4, all.pagination.total)
  check('5.02 super_admin di urutan teratas', 'super_admin', all.data[0].role)
  check('5.03 Filter role=admin', true, (await t('role=admin')).data.every((u) => u.role === 'admin'))
  check('5.04 Filter active=true', 4, (await t('active=true')).pagination.total)
  check('5.05 Search email', 1, (await t('search=fatahillah.baru')).pagination.total)
  check('5.06 Pagination limit=2', 2, (await t('limit=2')).data.length)
  check('5.07 Filter role invalid -> 400', 400, (await call(SA, '/api/users?role=viewer')).status)
}

// 6. Integritas
{
  check('6.a Super Admin aktif >= 1', true, (await count("SELECT COUNT(*) n FROM users WHERE role='super_admin' AND is_active=1")) >= 1)
  check('6.b Email duplikat case-insensitive', 0, await count('SELECT COUNT(*) n FROM (SELECT lower(email) FROM users GROUP BY lower(email) HAVING COUNT(*)>1)'))
  check('6.c Akun ber-kader_id', 0, await count('SELECT COUNT(*) n FROM users WHERE kader_id IS NOT NULL'))
  check('6.d Akun API tanpa audit CREATE', 0, await count("SELECT COUNT(*) n FROM users u WHERE u.id<>'sipeka-superadmin-001' AND NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.entity_type='user' AND a.entity_id=u.id AND a.action='CREATE')"))
  check('6.e PRAGMA foreign_key_check', 0, (await DB.prepare('PRAGMA foreign_key_check').all()).results.length)
}

console.table(rows.map(({ Test, Expected, Actual, Result }) => ({ Test: Test.slice(0, 55), Expected: Expected.slice(0, 26), Actual: Actual.slice(0, 26), Result })))
const pass = rows.filter((r) => r.Result === 'PASS').length
console.log(`\nRESULT: ${pass}/${rows.length} PASS`)
for (const r of rows.filter((x) => x.Result === 'FAIL')) console.log('FAIL:', r)
await dispose()
process.exit(pass === rows.length ? 0 : 1)
