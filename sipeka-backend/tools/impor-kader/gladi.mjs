/**
 * SIPEKA Tahap 4 — gladi bersih file SQL impor pada database LOKAL sementara
 * dengan skema produksi yang sama (0000 + akun dummy + migrations).
 *
 * Database lokal dibuat di folder temp dan DIHAPUS setelah selesai.
 * Tidak ada koneksi ke remote (konfigurasi khusus, satu binding lokal).
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const BACKEND = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

const WRANGLER = join(BACKEND, 'node_modules', 'wrangler', 'bin', 'wrangler.js')

/**
 * @param {string} sqlFile  file SQL impor
 * @param {{ keep?: boolean }} [opsi]  keep: jangan hapus DB (untuk test; pemanggil wajib membersihkan)
 * @returns {{ ok: boolean, langkah: Array<{nama, ok, detail?}>, cek: object, state?: string, config?: string }}
 */
export function gladiLokal(sqlFile, { keep = false } = {}) {
  const state = mkdtempSync(join(tmpdir(), 'sipeka-gladi-impor-'))

  const config = join(BACKEND, `.wrangler-gladi-impor-${process.pid}-${Date.now()}.json`)

  const compat = readFileSync(join(BACKEND, 'wrangler.jsonc'), 'utf8').match(/"compatibility_date":\s*"([^"]+)"/)[1]

  writeFileSync(
    config,
    JSON.stringify({
      name: 'sipeka-gladi-impor',
      main: 'src/index.js',
      compatibility_date: compat,
      d1_databases: [{ binding: 'DB', database_name: 'sipeka-prod', database_id: '00000000-0000-0000-0000-000000000000' }],
    }),
  )

  const run = (...a) =>
    spawnSync(process.execPath, [WRANGLER, ...a, '--config', config], { cwd: BACKEND, encoding: 'utf8', maxBuffer: 256 << 20 })

  const exec = (...a) => run('d1', 'execute', 'sipeka-prod', '--local', `--persist-to=${state}`, '-y', ...a)

  const query = (sql) => {
    const r = exec('--json', '--command', sql)

    return JSON.parse(r.stdout)[0].results
  }

  const langkah = []

  const step = (nama, r) => {
    const ok = r.status === 0

    langkah.push({ nama, ok, ...(!ok && { detail: (r.stderr || r.stdout).split('\n').filter((l) => /error|ERROR|SIPEKA|constraint/i.test(l)).slice(0, 3).join(' | ') }) })

    return ok
  }

  let cek = {}

  try {
    const ok =
      step('Skema dasar produksi', exec(`--file=${join(BACKEND, 'produksi', '0000-skema-dasar.sql')}`)) &&
      step('Akun Super Admin dummy', exec('--command', "INSERT INTO users (id, email, role, is_active) VALUES ('sipeka-superadmin-gladi', 'gladi@test.invalid', 'super_admin', 1)")) &&
      step('Migrations 0003+', run('d1', 'migrations', 'apply', 'sipeka-prod', '--local', `--persist-to=${state}`)) &&
      step('File SQL impor', exec(`--file=${sqlFile}`))

    if (ok) {
      const [c] = query(`SELECT
        (SELECT COUNT(*) FROM kader) AS kader,
        (SELECT COUNT(*) FROM kader WHERE status_kader = 'Mutasi') AS mutasi,
        (SELECT COUNT(*) FROM arsip_mutasi) AS arsip,
        (SELECT COUNT(*) FROM audit_log WHERE action = 'IMPORT_EXCEL') AS audit_impor,
        (SELECT COUNT(*) FROM audit_log WHERE action = 'MUTASI') AS audit_mutasi`)

      cek = c

      // Menjalankan file yang sama kedua kali harus DITOLAK dan data tidak berubah.
      const ulang = exec(`--file=${sqlFile}`)

      const [c2] = query('SELECT COUNT(*) AS kader FROM kader')

      langkah.push({ nama: 'Impor ganda ditolak', ok: ulang.status !== 0 && c2.kader === c.kader })
    }

    return { ok: langkah.every((l) => l.ok), langkah, cek, ...(keep && { state, config }) }
  } finally {
    if (!keep) {
      rmSync(config, { force: true })

      rmSync(state, { recursive: true, force: true })
    }
  }
}
