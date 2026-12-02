// SIPEKA - Gladi bersih setup DATABASE PRODUKSI BARU (lokal, data dummy).
// Meniru persis langkah remote: skema dasar -> migrations apply -> akun
// Super Admin (skrip tools/buat-super-admin.mjs, input dummy) -> login.
//
//   node tests/local/uji-setup-produksi.mjs
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const BACKEND = join(HERE, '..', '..')
const WRANGLER = join(BACKEND, 'node_modules', 'wrangler', 'bin', 'wrangler.js')
const STATE = mkdtempSync(join(tmpdir(), 'sipeka-prod-'))
const PRIVATE = mkdtempSync(join(tmpdir(), 'sipeka-private-'))
const CONFIG = join(BACKEND, `.wrangler-uji-prod-${process.pid}.jsonc`)

// Konfigurasi sementara KHUSUS LOKAL: satu database bernama sipeka-prod
// (id palsu), tanpa binding lain, sehingga tidak pernah menyentuh remote.
const base = readFileSync(join(BACKEND, 'wrangler.jsonc'), 'utf8')
const compat = base.match(/"compatibility_date":\s*"([^"]+)"/)[1]
writeFileSync(
  CONFIG,
  JSON.stringify({
    name: 'sipeka-uji-produksi',
    main: 'src/index.js',
    compatibility_date: compat,
    d1_databases: [{ binding: 'DB', database_name: 'sipeka-prod', database_id: '00000000-0000-0000-0000-000000000000' }],
  }),
)

const rows = []
const check = (name, expected, actual) => {
  const ok = JSON.stringify(expected) === JSON.stringify(actual)
  rows.push({ Test: name, Expected: String(JSON.stringify(expected)), Actual: String(JSON.stringify(actual)), Result: ok ? 'PASS' : 'FAIL' })
}
const run = (args, input) => spawnSync(process.execPath, args, { cwd: BACKEND, encoding: 'utf8', input, maxBuffer: 64 << 20 })
const wr = (...a) => run([WRANGLER, ...a, '--config', CONFIG])
const exec = (...a) => wr('d1', 'execute', 'sipeka-prod', '--local', `--persist-to=${STATE}`, '-y', ...a)
const query = (sql) => {
  const r = exec('--json', '--command', sql)
  try {
    return JSON.parse(r.stdout)[0].results
  } catch {
    throw new Error(`Query gagal (${sql}):
${r.stdout}
${r.stderr}`)
  }
}

try {
  // 1. Skema dasar
  let r = exec(`--file=${join(BACKEND, 'produksi', '0000-skema-dasar.sql')}`)
  check('1.01 Skema dasar pada DB kosong', 0, r.status)
  check('1.02 Tidak ada data kader/pengguna', [0, 0], [query('SELECT COUNT(*) n FROM kader')[0].n, query('SELECT COUNT(*) n FROM users')[0].n])

  // 2. Skrip Super Admin (input dummy) -> dua file di folder privat
  r = run([join(BACKEND, 'tools', 'buat-super-admin.mjs'), '--out', PRIVATE], 'Super Admin Uji\nsuperadmin@test.invalid\nRahasiaUji-2026\nRahasiaUji-2026\n')
  const files = readdirSync(PRIVATE).sort()
  const f1 = files.find((f) => f.includes('langkah1'))
  const f2 = files.find((f) => f.includes('langkah2'))
  check('2.01 Skrip membuat 2 file SQL di folder privat', [0, true, true], [r.status, Boolean(f1), Boolean(f2)])
  check('2.02 File & terminal tidak berisi password asli', [false, false, false], [readFileSync(join(PRIVATE, f1), 'utf8').includes('RahasiaUji-2026'), readFileSync(join(PRIVATE, f2), 'utf8').includes('RahasiaUji-2026'), r.stdout.includes('RahasiaUji-2026')])
  check('2.03 Skrip menolak password lemah', 1, run([join(BACKEND, 'tools', 'buat-super-admin.mjs'), '--out', PRIVATE], 'X Uji\nx@test.invalid\npendek\npendek\n').status)
  r = exec(`--file=${join(PRIVATE, f1)}`)
  check('2.04 Langkah 1 (akun) diterapkan', [0, 1], [r.status, query('SELECT COUNT(*) n FROM users')[0].n])
  exec(`--file=${join(PRIVATE, f1)}`)
  check('2.05 Langkah 1 diulang: tetap 1 akun', 1, query('SELECT COUNT(*) n FROM users')[0].n)

  // 3. Migrations: hanya 0003+
  r = wr('d1', 'migrations', 'apply', 'sipeka-prod', '--local', `--persist-to=${STATE}`)
  const expected = readdirSync(join(BACKEND, 'migrations')).filter((f) => /^\d{4}_/.test(f) && f.slice(0, 4) > '0002').sort()
  check('3.01 migrations apply sukses', 0, r.status)
  check('3.02 Tercatat = 0001..terbaru', ['0001_role_member.sql', '0002_profil_pemandu_version.sql', ...expected], query('SELECT name FROM d1_migrations ORDER BY id').map((x) => x.name))
  check('3.03 Materi MK bawaan (0006) ada', 6, query('SELECT COUNT(*) n FROM materi_mk')[0].n)
  check('3.04 Tabel sesi (0007) ada', 1, query("SELECT COUNT(*) n FROM sqlite_master WHERE name='sessions'")[0].n)

  // Langkah 2: password
  r = exec(`--file=${join(PRIVATE, f2)}`)
  check('3.05 Langkah 2 (password) diterapkan', [0, 1, 'Super Admin Uji'], [r.status, query('SELECT COUNT(*) n FROM users WHERE password_hash IS NOT NULL')[0].n, query('SELECT nama_akun FROM users')[0].nama_akun])
  const hash1 = query('SELECT password_hash h FROM users')[0].h
  r = exec(`--file=${join(PRIVATE, f2)}`)
  check('3.06 Langkah 2 diulang -> ditolak, hash tidak berubah', [true, hash1], [r.status !== 0, query('SELECT password_hash h FROM users')[0].h])

  // 4. Login lewat Worker utuh pada DB produksi
  const { getPlatformProxy } = await import('wrangler')
  const worker = (await import('../../src/index.js')).default
  const { env, dispose } = await getPlatformProxy({ configPath: CONFIG, persist: { path: join(STATE, 'v3') } })
  const ORIGIN = 'https://sipeka.test'
  const req = (path, method = 'GET', body, cookie) =>
    worker.fetch(new Request(ORIGIN + path, { method, headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) }, body: body && JSON.stringify(body) }), env, {})
  let res = await req('/api/auth/login', 'POST', { email: 'superadmin@test.invalid', password: 'RahasiaUji-2026' })
  const cookie = (res.headers.get('Set-Cookie') || '').split(';')[0]
  check('4.01 Login Super Admin di DB baru', 200, res.status)
  res = await req('/api/me', 'GET', undefined, cookie)
  const me = await res.json()
  check('4.02 /api/me: super_admin, tidak wajib ganti password', ['super_admin', false], [me.role, me.mustChangePassword])
  res = await req('/api/kader?limit=1', 'GET', undefined, cookie)
  check('4.03 Database kader kosong & siap', [200, 0], [res.status, (await res.json()).pagination.total])
  await dispose()

  // 5. Pengaman: skema dasar tidak bisa dijalankan pada DB yang sudah berisi
  r = exec(`--file=${join(BACKEND, 'produksi', '0000-skema-dasar.sql')}`)
  check('5.01 Skema dasar pada DB berisi -> gagal', true, r.status !== 0)
  check('5.02 Data tetap utuh', 1, query('SELECT COUNT(*) n FROM users')[0].n)
} finally {
  rmSync(CONFIG, { force: true })
  rmSync(STATE, { recursive: true, force: true })
  rmSync(PRIVATE, { recursive: true, force: true })
}

console.table(rows.map(({ Test, Expected, Actual, Result }) => ({ Test: Test.slice(0, 60), Expected: Expected.slice(0, 30), Actual: Actual.slice(0, 30), Result })))
const pass = rows.filter((x) => x.Result === 'PASS').length
console.log(`\nRESULT: ${pass}/${rows.length} PASS`)
for (const x of rows.filter((y) => y.Result === 'FAIL')) console.log('FAIL:', x)
process.exit(pass === rows.length ? 0 : 1)
