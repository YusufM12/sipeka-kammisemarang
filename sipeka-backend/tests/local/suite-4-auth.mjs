// SIPEKA - Login SIPEKA (email + password) - local integration test
// Memanggil Worker utuh (src/index.js) agar cookie, Origin, dan sesi teruji end-to-end.
import { fileURLToPath } from 'node:url'
import { getPlatformProxy } from 'wrangler'
import worker from '../../src/index.js'

const STATE = process.argv[2]
const { env, dispose } = await getPlatformProxy({
  configPath: fileURLToPath(new URL('../../wrangler.jsonc', import.meta.url)),
  persist: { path: STATE + '/v3' },
})
const DB = env.DB
const ORIGIN = 'https://sipeka.test'

const rows = []
const check = (name, expected, actual) => {
  const ok = JSON.stringify(expected) === JSON.stringify(actual)
  rows.push({ Test: name, Expected: String(JSON.stringify(expected)), Actual: String(JSON.stringify(actual)), Result: ok ? 'PASS' : 'FAIL' })
}

// Klien kecil yang menyimpan cookie seperti browser.
function client() {
  let cookie = ''
  return {
    get cookie() { return cookie },
    set cookie(v) { cookie = v },
    async req(path, method = 'GET', body, { origin = ORIGIN } = {}) {
      const headers = {}
      if (cookie) headers.Cookie = cookie
      if (origin) headers.Origin = origin
      if (body !== undefined) headers['Content-Type'] = 'application/json'
      const res = await worker.fetch(new Request(ORIGIN + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env, {})
      const setCookie = res.headers.get('Set-Cookie')
      if (setCookie) {
        const [pair] = setCookie.split(';')
        cookie = /Max-Age=0/.test(setCookie) ? '' : pair
      }
      let data = null
      try { data = await res.json() } catch { data = null }
      return { status: res.status, data, setCookie }
    },
  }
}

const SA_EMAIL = 'sa@test.invalid'
const PASS = 'SuperAdmin-2026'

// Bootstrap: Super Admin belum punya password -> setel langsung (simulasi masa transisi).
{
  const { hashPassword } = await import('../../src/auth.js')
  await DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(await hashPassword(PASS, 15000), 'sipeka-superadmin-001').run()
}

// ---------- 1. Login ----------
const sa = client()
{
  let r = await sa.req('/api/me')
  check('1.01 Tanpa login -> 401', 401, r.status)
  r = await sa.req('/api/auth/login', 'POST', { email: SA_EMAIL, password: 'salah-password-1' })
  check('1.02 Password salah -> 401 pesan seragam', [401, 'Email atau password salah.'], [r.status, r.data?.message])
  r = await sa.req('/api/auth/login', 'POST', { email: 'tidak-ada@test.invalid', password: PASS })
  check('1.03 Email tidak terdaftar -> 401 pesan sama', [401, 'Email atau password salah.'], [r.status, r.data?.message])
  r = await sa.req('/api/auth/login', 'POST', { email: SA_EMAIL, password: PASS }, { origin: 'https://evil.test' })
  check('1.04 Login dari origin lain -> 403', 403, r.status)
  r = await sa.req('/api/auth/login', 'POST', { email: SA_EMAIL.toUpperCase(), password: PASS })
  check('1.05 Login berhasil (email case-insensitive) -> 200', 200, r.status)
  check('1.06 Cookie HttpOnly, Secure, SameSite=Strict', true, /HttpOnly/.test(r.setCookie) && /Secure/.test(r.setCookie) && /SameSite=Strict/.test(r.setCookie))
  const dbSession = await DB.prepare('SELECT id FROM sessions LIMIT 1').first()
  check('1.07 Token mentah tidak disimpan di DB', false, sa.cookie.includes(dbSession.id))
  r = await sa.req('/api/me')
  check('1.08 /api/me via sesi', [200, 'super_admin', 'session', false], [r.status, r.data?.role, r.data?.authMethod, r.data?.mustChangePassword])
  check('1.09 Gagal login direset setelah sukses', 0, (await DB.prepare("SELECT failed_login_count n FROM users WHERE id='sipeka-superadmin-001'").first()).n)
}

// ---------- 2. Buat akun dengan password sementara ----------
const member = client()
let MEMBER_ID
{
  let r = await sa.req('/api/users', 'POST', { namaAkun: 'Kaderisasi Fatahillah', email: 'kaderisasifatahillah@test.invalid', role: 'member', komisariat: 'Fatahillah UNNES', password: 'pendek' })
  check('2.01 Password lemah ditolak', 400, r.status)
  r = await sa.req('/api/users', 'POST', { namaAkun: 'Kaderisasi Fatahillah', email: 'kaderisasifatahillah@test.invalid', role: 'member', komisariat: 'Fatahillah UNNES', password: 'Sementara-123' })
  check('2.02 Buat akun (nama bebas + password) -> 201', [201, 'Kaderisasi Fatahillah', true, true], [r.status, r.data?.data?.namaAkun, r.data?.data?.hasPassword, r.data?.data?.mustChangePassword])
  MEMBER_ID = r.data?.data?.id
  check('2.03 Password tidak muncul di response/audit', false, JSON.stringify(r.data).includes('Sementara-123') || Boolean(await DB.prepare("SELECT 1 FROM audit_log WHERE after_json LIKE '%Sementara-123%'").first()))
  r = await sa.req('/api/users', 'POST', { namaAkun: 'kaderisasi fatahillah', email: 'lain@test.invalid', role: 'member', komisariat: 'X' })
  check('2.04 Nama akun duplikat (beda huruf) -> 409', 409, r.status)

  r = await member.req('/api/auth/login', 'POST', { email: 'kaderisasifatahillah@test.invalid', password: 'Sementara-123' })
  check('2.05 Login dengan password sementara -> 200 + wajib ganti', [200, true], [r.status, r.data?.data?.mustChangePassword])
  r = await member.req('/api/kader')
  check('2.06 Sebelum ganti password, fitur lain diblokir -> 403', 403, r.status)
  check('2.07 /api/me tetap bisa', 200, (await member.req('/api/me')).status)
  r = await member.req('/api/auth/password', 'POST', { passwordLama: 'salah', passwordBaru: 'BaruSekali-2026' })
  check('2.08 Ganti password, password lama salah -> 400', 400, r.status)
  r = await member.req('/api/auth/password', 'POST', { passwordLama: 'Sementara-123', passwordBaru: 'tanpaangka' })
  check('2.09 Password baru lemah -> 400', 400, r.status)
  r = await member.req('/api/auth/password', 'POST', { passwordLama: 'Sementara-123', passwordBaru: 'BaruSekali-2026' })
  check('2.10 Ganti password -> 200', 200, r.status)
  check('2.11 Setelah ganti, fitur terbuka', 200, (await member.req('/api/kader')).status)
  check('2.12 Member tetap tidak boleh kelola akun', 403, (await member.req('/api/users')).status)
}

// ---------- 3. Penguncian ----------
{
  const attacker = client()
  let last
  for (let i = 0; i < 5; i++) last = await attacker.req('/api/auth/login', 'POST', { email: 'kaderisasifatahillah@test.invalid', password: 'Tebakan-' + i + 'x' })
  check('3.01 5x gagal -> masih 401', 401, last.status)
  const r = await attacker.req('/api/auth/login', 'POST', { email: 'kaderisasifatahillah@test.invalid', password: 'BaruSekali-2026' })
  check('3.02 Terkunci: password benar pun ditolak -> 429', 429, r.status)
  const u = (await sa.req(`/api/users/${MEMBER_ID}`)).data.data
  check('3.03 Super Admin melihat status terkunci', true, Boolean(u.lockedUntil))
  check('3.04 Sesi yang sudah ada tidak terpengaruh penguncian', 200, (await member.req('/api/kader')).status)
}

// ---------- 4. Reset oleh Super Admin ----------
{
  let r = await sa.req(`/api/users/${MEMBER_ID}/password`, 'POST', { passwordBaru: 'Reset-Sementara-1' })
  check('4.01 Reset password -> 200, wajib ganti, kunci dibuka', [200, true, null], [r.status, r.data?.data?.mustChangePassword, r.data?.data?.lockedUntil])
  check('4.02 Sesi lama pengguna dihentikan', 401, (await member.req('/api/kader')).status)
  r = await member.req('/api/auth/login', 'POST', { email: 'kaderisasifatahillah@test.invalid', password: 'Reset-Sementara-1' })
  check('4.03 Login dengan password reset -> 200', 200, r.status)
  check('4.04 Reset password diri sendiri -> 403', 403, (await sa.req('/api/users/sipeka-superadmin-001/password', 'POST', { passwordBaru: 'Apapun-12345' })).status)
  check('4.05 Member tidak bisa reset -> 403', 403, (await member.req(`/api/users/sipeka-superadmin-001/password`, 'POST', { passwordBaru: 'Apapun-12345' })).status)
  check('4.06 Audit reset tanpa password', [1, false], [Number((await DB.prepare("SELECT COUNT(*) n FROM audit_log WHERE action='PASSWORD_RESET'").first()).n), Boolean(await DB.prepare("SELECT 1 FROM audit_log WHERE after_json LIKE '%Reset-Sementara%'").first())])
}

// ---------- 5. Nonaktif, logout, CSRF, sesi kedaluwarsa ----------
{
  const v = (await sa.req(`/api/users/${MEMBER_ID}`)).data.data.version
  await sa.req(`/api/users/${MEMBER_ID}`, 'PATCH', { version: v, isActive: false })
  check('5.01 Akun dinonaktifkan -> sesi langsung tidak berlaku', 401, (await member.req('/api/me')).status)
  check('5.02 Akun nonaktif tidak bisa login', 401, (await member.req('/api/auth/login', 'POST', { email: 'kaderisasifatahillah@test.invalid', password: 'Reset-Sementara-1' })).status)

  check('5.03 Tulis tanpa header Origin -> 403', 403, (await sa.req('/api/kader', 'POST', { nama: 'X' }, { origin: null })).status)
  check('5.04 Tulis dari origin lain (CSRF) -> 403', 403, (await sa.req('/api/kader', 'POST', { nama: 'X' }, { origin: 'https://evil.test' })).status)
  check('5.05 Baca tanpa Origin tetap boleh', 200, (await sa.req('/api/me', 'GET', undefined, { origin: null })).status)

  const second = client()
  await second.req('/api/auth/login', 'POST', { email: SA_EMAIL, password: PASS })
  await DB.prepare("UPDATE sessions SET expires_at = '2000-01-01T00:00:00.000Z' WHERE id = (SELECT id FROM sessions ORDER BY created_at DESC LIMIT 1)").run()
  check('5.06 Sesi kedaluwarsa -> 401', 401, (await second.req('/api/me')).status)

  const r = await sa.req('/api/auth/logout', 'POST')
  check('5.07 Logout -> cookie dihapus', [200, true], [r.status, /Max-Age=0/.test(r.setCookie)])
  check('5.08 Setelah logout -> 401', 401, (await sa.req('/api/me')).status)
  check('5.09 Cookie palsu -> 401', 401, (await worker.fetch(new Request(ORIGIN + '/api/me', { headers: { Cookie: 'sipeka_session=palsu' } }), env, {})).status)
  check('5.10 Header Access palsu tidak memberi akses', 401, (await worker.fetch(new Request(ORIGIN + '/api/me', { headers: { 'Cf-Access-Jwt-Assertion': 'eyJhbGciOiJub25lIn0.e30.' } }), env, {})).status)
}

// ---------- 6. Rehash otomatis saat iterasi dinaikkan ----------
{
  env.PASSWORD_ITERATIONS = '20000'
  const c = client()
  await c.req('/api/auth/login', 'POST', { email: SA_EMAIL, password: PASS })
  const h = (await DB.prepare("SELECT password_hash h FROM users WHERE id='sipeka-superadmin-001'").first()).h
  check('6.01 Hash diperbarui ke iterasi baru saat login', '20000', h.split('$')[1])
  check('6.02 Masih bisa login setelah rehash', 200, (await client().req('/api/auth/login', 'POST', { email: SA_EMAIL, password: PASS })).status)
  delete env.PASSWORD_ITERATIONS
}

console.table(rows.map(({ Test, Expected, Actual, Result }) => ({ Test: Test.slice(0, 60), Expected: Expected.slice(0, 24), Actual: Actual.slice(0, 24), Result })))
const pass = rows.filter((x) => x.Result === 'PASS').length
console.log(`\nRESULT: ${pass}/${rows.length} PASS`)
for (const x of rows.filter((y) => y.Result === 'FAIL')) console.log('FAIL:', x)
await dispose()
process.exit(pass === rows.length ? 0 : 1)
