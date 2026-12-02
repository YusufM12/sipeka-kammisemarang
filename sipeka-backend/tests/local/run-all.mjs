/**
 * SIPEKA - Local Integration Test Runner (Tahap 2H)
 *
 * Menjalankan seluruh suite pengujian backend terhadap
 * database D1 LOKAL yang terisolasi. Tidak menyentuh
 * database remote, tidak membutuhkan login Cloudflare
 * Access (handler dipanggil langsung dengan akun uji).
 *
 * Pemakaian (dari folder sipeka-backend):
 *
 *   npm test                      semua suite
 *   npm test -- 2e 2f             hanya suite tertentu
 *   npm test -- --keep            simpan state DB untuk inspeksi
 *
 * Setiap suite mendapat database baru:
 *   schema-baseline.sql (schema setelah migration 0001-0002)
 *   -> akun Super Admin bootstrap (dummy)
 *   -> migrations/0003 ... terbaru (otomatis, berurutan)
 */

import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))

const BACKEND = join(HERE, '..', '..')

const MIGRATIONS = join(BACKEND, 'migrations')

// Migration 0001 & 0002 sudah tercermin di schema-baseline.sql.
const BASELINE_UNTIL = '0002'

const SUITES = [
  { id: '2c', file: 'suite-2c-mutasi.mjs', name: '2C Arsip & Pemulihan Mutasi' },
  { id: '2d', file: 'suite-2d-users.mjs', name: '2D Manajemen Pengguna' },
  { id: '2e', file: 'suite-2e-pengajuan.mjs', name: '2E Pengajuan MK' },
  { id: '2f', file: 'suite-2f-khos.mjs', name: '2F MK Khos' },
  { id: '2g', file: 'suite-2g-monitoring.mjs', name: '2G Monitoring' },
  { id: '3-referensi', file: 'suite-3-referensi.mjs', name: '3 Referensi' },
  { id: '4-auth', file: 'suite-4-auth.mjs', name: 'Login SIPEKA (password & sesi)' },
  { id: '5-khos-ui', file: 'suite-5-khos-ui.mjs', name: '5 Kontrak UI MK Khos' },
  { id: '6-dashboard-ui', file: 'suite-6-dashboard-ui.mjs', name: '6 Kontrak UI Dashboard & Monitoring' },
  { id: '7-impor', file: 'suite-7-impor-excel.mjs', name: '7 Alat impor Excel (data tiruan)' },
  { id: '8-khos-awal', file: 'suite-8-khos-awal.mjs', name: '8 Kelompok MK Khos awal (data tiruan)' },
  { id: 'browser-mutasi', shim: '../mutasi-remote-tests.js', global: 'SipekaMutasiTests', name: 'Skrip browser: mutasi' },
  { id: 'browser-users', shim: '../users-remote-tests.js', global: 'SipekaUserTests', name: 'Skrip browser: users' },
  { id: 'browser-pengajuan', shim: '../pengajuan-remote-tests.js', global: 'SipekaPengajuanTests', name: 'Skrip browser: pengajuan' },
]

const args = process.argv.slice(2)

const keep = args.includes('--keep')

const filters = args.filter((arg) => !arg.startsWith('--'))

const selected = filters.length ? SUITES.filter((s) => filters.some((f) => s.id.startsWith(f))) : SUITES

// Dipanggil langsung lewat Node (tanpa shell) agar path
// berspasi di Windows tidak terpecah.
const WRANGLER = join(BACKEND, 'node_modules', 'wrangler', 'bin', 'wrangler.js')

function run(scriptArgs) {
  return spawnSync(process.execPath, scriptArgs, {
    cwd: BACKEND,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
}

function d1(state, extra) {
  const result = run([WRANGLER, 'd1', 'execute', 'DB', '--local', `--persist-to=${state}`, '-y', ...extra])

  if (result.status !== 0) {
    throw new Error(`wrangler d1 execute gagal (${extra.join(' ')}):\n${result.stdout}\n${result.stderr}`)
  }
}

function prepareState() {
  const state = mkdtempSync(join(tmpdir(), 'sipeka-test-'))

  d1(state, [`--file=${join(HERE, 'schema-baseline.sql')}`])

  d1(state, [
    '--command',
    "INSERT INTO users (id, email, role, is_active) VALUES ('sipeka-superadmin-001', 'sa@test.invalid', 'super_admin', 1)",
  ])

  const migrations = readdirSync(MIGRATIONS)
    .filter((file) => /^\d{4}_.*\.sql$/.test(file) && file.slice(0, 4) > BASELINE_UNTIL)
    .sort()

  for (const file of migrations) {
    d1(state, [`--file=${join(MIGRATIONS, file)}`])
  }

  return { state, migrations }
}

const summary = []

let failed = 0

console.log(`SIPEKA local integration tests: ${selected.length} suite\n`)

for (const suite of selected) {
  const started = Date.now()

  process.stdout.write(`- ${suite.name} ... `)

  let state

  try {
    const prepared = prepareState()

    state = prepared.state

    const result = suite.shim
      ? run([join(HERE, 'browser-shim.mjs'), state, join(HERE, suite.shim), suite.global])
      : run([join(HERE, suite.file), state])

    const output = `${result.stdout}\n${result.stderr}`

    const match = output.match(/RESULT:?\s+(\d+)\/(\d+)/)

    const passed = match ? Number(match[1]) : 0

    const total = match ? Number(match[2]) : 0

    const ok = result.status === 0 && match && passed === total

    if (!ok) failed += 1

    const seconds = ((Date.now() - started) / 1000).toFixed(0)

    console.log(`${ok ? 'PASS' : 'FAIL'} ${match ? `${passed}/${total}` : '(tidak ada hasil)'} (${seconds} dtk)`)

    if (!ok) {
      const details = output
        .split('\n')
        .filter((line) => /FAIL|Error|error/.test(line))
        .slice(0, 15)
        .join('\n')

      console.log(details || output.slice(-2000))
    }

    summary.push({ Suite: suite.name, Hasil: match ? `${passed}/${total}` : '-', Status: ok ? 'PASS' : 'FAIL' })
  } catch (error) {
    failed += 1

    console.log('ERROR')

    console.log(String(error.message).slice(0, 2000))

    summary.push({ Suite: suite.name, Hasil: '-', Status: 'ERROR' })
  } finally {
    if (state && !keep) rmSync(state, { recursive: true, force: true })

    if (state && keep) console.log(`  state disimpan di: ${state}`)
  }
}

console.log('')

console.table(summary)

console.log(failed === 0 ? '\nSEMUA SUITE LULUS' : `\n${failed} SUITE GAGAL`)

process.exit(failed === 0 ? 0 : 1)
