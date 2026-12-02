// SIPEKA Tahap 4 langkah 2 - alat kelompok MK Khos awal, diuji dengan DATA TIRUAN.
// Rantai lengkap: Excel tiruan -> impor (gladi lokal) -> aktifkan Pemandu ->
// khos:usulan -> isi usulan -> khos:sql -> jalankan -> periksa lewat API.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import ExcelJS from 'exceljs'
import { getPlatformProxy } from 'wrangler'

import { gladiLokal } from '../../tools/impor-kader/gladi.mjs'
import { KOLOM } from '../../tools/impor-kader/normalisasi.mjs'
import { normalNama, skorNama } from '../../tools/khos-awal/cocok.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const BACKEND = join(HERE, '..', '..')
const WRANGLER = join(BACKEND, 'node_modules', 'wrangler', 'bin', 'wrangler.js')
const TMP = mkdtempSync(join(tmpdir(), 'sipeka-uji-khos-awal-'))
const OUT = join(TMP, 'out')
const ORIGIN = 'https://sipeka.test'

const rows = []
const check = (name, expected, actual) => {
  const ok = JSON.stringify(expected) === JSON.stringify(actual)
  rows.push({ Test: name, Expected: String(JSON.stringify(expected)), Actual: String(JSON.stringify(actual)), Result: ok ? 'PASS' : 'FAIL' })
}

// [A Kampus, B Fak, C Angk, D Komisariat, E Gender, F Nama, G Status, H Pemandu, I Jenjang, J..Q]
const r = (nama, status, pemandu, jenjang, kom = 'Soshum UNNES') => ['UNNES', 'Teknik', 2021, kom, 'L', nama, status, pemandu, jenjang, null, null, null, null, null, null, 2021, null]
const DATA = [
  r('Pemandu Tiruan X', 'Aktif', 'Pemandu Tiruan X', 'AB 3', 'Fatahillah UNNES'), // Pemandu tercatat sebagai mentee dirinya sendiri
  r('Pemandu Y Lengkap', 'Aktif', null, 'AB 2'), // peran Pemandu belum aktif
  r('Mentee Satu', 'Aktif', 'Pemandu Tiruan X', 'AB 1'),
  r('Mentee Dua', 'Kurang Aktif', 'akh pemandu tiruan x', 'AB 1', 'Rosyiq UNDIP'), // varian + lintas komisariat
  r('Mentee Tiga', 'Mutasi', 'Pemandu Tiruan X', 'AB 1'), // Mutasi -> dilewati
  r('Mentee Empat', 'Aktif', 'Pemandu Y', 'AB 1'), // nama tidak lengkap
  r('Mentee Lima', 'Aktif', 'Hantu Tak Terdata', 'AB 1'), // tidak ditemukan
  r('Pemandu Zaid', 'Aktif', null, 'Pemandu'), // "Pemandu" di kolom Jenjang -> diimpor tanpa jenjang
  r('Mentee Enam', 'Aktif', 'Pemandu Zaid', 'AB 1'),
]
const NAMA_PALSU = ['Pemandu Zaid', 'Mentee Enam', 'Pemandu Tiruan X', 'Pemandu Y Lengkap', 'Mentee Satu', 'Mentee Dua', 'Mentee Tiga', 'Mentee Empat', 'Mentee Lima', 'Hantu Tak Terdata']
const bocor = (s) => NAMA_PALSU.filter((n) => s.toLowerCase().includes(n.toLowerCase()))

const node = (args) => spawnSync(process.execPath, args, { cwd: BACKEND, encoding: 'utf8', maxBuffer: 64 << 20 })

let gladi = null
try {
  // ---------- 1. Unit pencocokan ----------
  check('1.01 Sapaan dibuang & huruf disamakan', 'pemandu tiruan x', normalNama("Akh. PEMANDU  Tiruan-X"))
  check('1.02 Skor: persis / tidak lengkap / ejaan mirip / tidak mirip', [1, 0.85, 0.75, 0], [skorNama('Fulan Abdullah', 'fulan abdullah').skor, skorNama('Fulan', 'Fulan Abdullah').skor, skorNama('Fulan Abdulah', 'Fulan Abdullah').skor, skorNama('Zaid', 'Fulan Abdullah').skor])

  // ---------- 2. Siapkan DB tiruan lewat alat impor ----------
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Dataset Kader')
  ws.addRow(Object.values(KOLOM))
  DATA.forEach((d) => ws.addRow(d))
  const xlsx = join(TMP, 'tiruan.xlsx')
  await wb.xlsx.writeFile(xlsx)
  let x = node([join(BACKEND, 'tools', 'impor-kader', 'impor-kader.mjs'), 'sql', xlsx, '--out', OUT])
  check('2.01 Impor tiruan SIAP', [0, true], [x.status, /SIAP\./.test(x.stdout)])
  const sqlImpor = join(OUT, readdirSync(OUT).find((f) => f.startsWith('impor-kader-')))
  const peta = join(OUT, readdirSync(OUT).find((f) => f.startsWith('peta-id-')))
  gladi = gladiLokal(sqlImpor, { keep: true })
  const lokal = ['--lokal', gladi.state, '--config', gladi.config, '--out', OUT]
  const d1 = (sql) => JSON.parse(node([WRANGLER, 'd1', 'execute', 'DB', '--local', `--persist-to=${gladi.state}`, '--config', gladi.config, '--json', '--command', sql]).stdout)[0].results
  d1("UPDATE kader SET is_pemandu = 1 WHERE nama = 'Pemandu Tiruan X'")

  // ---------- 3. Usulan ----------
  x = node([join(BACKEND, 'tools', 'khos-awal', 'khos-awal.mjs'), 'usulan', '--peta', peta, ...lokal])
  check('3.01 khos:usulan sukses', 0, x.status)
  check('3.02 Terminal tanpa nama', [], bocor(x.stdout + x.stderr))
  const angka = (label) => Number((x.stdout.match(new RegExp(`${label}\\s*:\\s*(\\d+)`)) || [])[1])
  check('3.03 4 nama sumber (varian "akh ..." digabung)', 4, angka('Nama Pemandu \\(sumber\\) berbeda'))
  check('3.04 Rekap: 1 otomatis, 1 jenjang/peran belum lengkap, 1 mirip, 1 tidak ditemukan', [1, 1, 1, 1], [angka('Terisi otomatis \\(cocok persis, Pemandu aktif\\)'), angka('Cocok persis, jenjang/peran BELUM lengkap'), angka('Ada kandidat mirip, perlu dipilih'), angka('Tidak ditemukan')])
  const fileUsulan = join(OUT, readdirSync(OUT).find((f) => f.startsWith('usulan-kelompok-')))
  const wu = new ExcelJS.Workbook()
  await wu.xlsx.readFile(fileUsulan)
  const su = wu.getWorksheet('Usulan')
  const head = {}
  su.getRow(1).eachCell((c, i) => (head[c.value] = i))
  const baris = {}
  for (let i = 2; i <= su.rowCount; i++) baris[su.getRow(i).getCell(head.Kunci).value] = su.getRow(i)
  const rx = baris['pemandu tiruan x']
  const ry = baris['pemandu y']
  const idX = d1("SELECT id FROM kader WHERE nama = 'Pemandu Tiruan X'")[0].id
  const idY = d1("SELECT id FROM kader WHERE nama = 'Pemandu Y Lengkap'")[0].id
  check('3.05 X terisi otomatis (ID benar, Buat = Ya, komisariat Pemandu)', [idX, 'Ya', 'Fatahillah UNNES'], [rx.getCell(head['ID Pemandu dipilih']).value, rx.getCell(head['Buat?']).value, rx.getCell(head['Komisariat pengelola']).value])
  check('3.06 Y tidak diisi otomatis; kandidat ditandai peran belum aktif', [null, true], [ry.getCell(head['ID Pemandu dipilih']).value ?? null, /BELUM aktif/.test(ry.getCell(head['Kandidat 1']).value)])
  const rz = baris['pemandu zaid']
  check('3.06b Pemandu tanpa jenjang (dari kolom Jenjang Excel) jadi kandidat bertanda', [null, true, true], [rz.getCell(head['ID Pemandu dipilih']).value ?? null, /jenjang BELUM diisi/.test(rz.getCell(head['Kandidat 1']).value), /jenjang kader ini masih kosong/.test(rz.getCell(head['Catatan alat']).value)])
  check('3.07 Sheet Anggota: Mutasi & Pemandu sendiri ditandai', true, (() => { const wa = wu.getWorksheet('Anggota'); let mut = false; wa.eachRow((rw) => { if (rw.getCell(7).value === 'Mutasi') mut = true }); return mut })())

  // ---------- 4. SQL: pilihan Pemandu belum aktif ditolak ----------
  ry.getCell(head['ID Pemandu dipilih']).value = idY
  ry.getCell(head['Buat?']).value = 'Ya'
  ry.getCell(head['Komisariat pengelola']).value = 'Soshum UNNES'
  await wu.xlsx.writeFile(fileUsulan)
  x = node([join(BACKEND, 'tools', 'khos-awal', 'khos-awal.mjs'), 'sql', '--peta', peta, '--usulan', fileUsulan, ...lokal])
  check('4.01 Pemandu belum aktif -> ditolak, tanpa SQL', [1, true, false], [x.status, /belum Pemandu operasional/.test(x.stderr), readdirSync(OUT).some((f) => f.startsWith('khos-awal-'))])
  check('4.02 Pesan galat tanpa nama', [], bocor(x.stdout + x.stderr))

  // ---------- 5. SQL valid ----------
  ry.getCell(head['Buat?']).value = 'Tidak'
  await wu.xlsx.writeFile(fileUsulan)
  x = node([join(BACKEND, 'tools', 'khos-awal', 'khos-awal.mjs'), 'sql', '--peta', peta, '--usulan', fileUsulan, ...lokal])
  check('5.01 khos:sql sukses: 1 kelompok, 2 anggota', [0, true], [x.status, /1 kelompok, 2 anggota/.test(x.stdout)])
  const sqlKhos = join(OUT, readdirSync(OUT).find((f) => f.startsWith('khos-awal-')))
  let e = node([WRANGLER, 'd1', 'execute', 'DB', '--local', `--persist-to=${gladi.state}`, '--config', gladi.config, '-y', `--file=${sqlKhos}`])
  check('5.02 SQL kelompok dijalankan', 0, e.status)
  e = node([WRANGLER, 'd1', 'execute', 'DB', '--local', `--persist-to=${gladi.state}`, '--config', gladi.config, '-y', `--file=${sqlKhos}`])
  check('5.03 Dijalankan kedua kali -> ditolak, tetap 1 kelompok', [true, 1], [e.status !== 0, d1('SELECT COUNT(*) n FROM khos_kelompok')[0].n])

  // ---------- 6. Hasil terbaca aplikasi ----------
  const { env, dispose } = await getPlatformProxy({ configPath: gladi.config, persist: { path: join(gladi.state, 'v3') } })
  const worker = (await import('../../src/index.js')).default
  const { hashPassword } = await import('../../src/auth.js')
  await env.DB.prepare('UPDATE users SET password_hash = ?, nama_akun = ? WHERE id = ?').bind(await hashPassword('GladiUji-2026', 15000), 'SA Gladi', 'sipeka-superadmin-gladi').run()
  let cookie = ''
  const req = async (path) => {
    const res = await worker.fetch(new Request(ORIGIN + path, { method: path === '/api/auth/login' ? 'POST' : 'GET', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) }, body: path === '/api/auth/login' ? JSON.stringify({ email: 'gladi@test.invalid', password: 'GladiUji-2026' }) : undefined }), env, {})
    const sc = res.headers.get('Set-Cookie')
    if (sc) cookie = sc.split(';')[0]
    return res.json()
  }
  await req('/api/auth/login')
  const list = await req('/api/khos?limit=100')
  const g = await req(`/api/khos/${list.data[0].id}`)
  const anggota = g.data.anggota.filter((a) => a.aktif).map((a) => a.nama).sort()
  check('6.01 Kelompok: Pemandu X, komisariat pengelola, anggota lintas komisariat', ['MK Khos Pemandu Tiruan X', 'Fatahillah UNNES', ['Mentee Dua', 'Mentee Satu']], [g.data.nama, g.data.komisariat, anggota])
  check('6.02 Anggota ber-Pemandu X', [idX, idX], d1("SELECT pemandu_id p FROM kader WHERE nama IN ('Mentee Satu','Mentee Dua') ORDER BY nama").map((k) => k.p))
  check('6.03 Mutasi & Pemandu sendiri tidak masuk', [null, null], d1("SELECT pemandu_id p FROM kader WHERE nama IN ('Mentee Tiga','Pemandu Tiruan X') ORDER BY nama").map((k) => k.p))
  check('6.04 Audit CREATE kelompok', 1, d1("SELECT COUNT(*) n FROM audit_log WHERE entity_type='khos_kelompok' AND action='CREATE'")[0].n)
  const mon = await req('/api/monitoring/pemandu')
  check('6.05 Monitoring beban Pemandu: X memegang 2 mentee, 1 kelompok', [2, 1], (() => { const p = mon.data.find((m) => m.id === idX); return [p?.jumlahMentee, p?.jumlahKelompokAktif] })())
  await dispose()
} finally {
  if (gladi?.state) rmSync(gladi.state, { recursive: true, force: true })
  if (gladi?.config) rmSync(gladi.config, { force: true })
  rmSync(TMP, { recursive: true, force: true })
}

console.table(rows.map(({ Test, Expected, Actual, Result }) => ({ Test: Test.slice(0, 64), Expected: Expected.slice(0, 26), Actual: Actual.slice(0, 26), Result })))
const pass = rows.filter((x) => x.Result === 'PASS').length
console.log(`\nRESULT: ${pass}/${rows.length} PASS`)
for (const x of rows.filter((y) => y.Result === 'FAIL')) console.log('FAIL:', x)
process.exit(pass === rows.length ? 0 : 1)
