// SIPEKA Tahap 4 - alat impor Excel, diuji dengan EXCEL TIRUAN (nama palsu).
// Data kader asli tidak pernah dipakai dalam test.
//
// Excel tiruan memakai 17 header persis seperti file sumber, beserta kasus sulit:
// "AB 1" / "ab2", Pemandu & Instruktur di kolom Jenjang, status kosong & Mutasi,
// Input KAMMI.id V / v / TRUE / kosong, fakultas & angkatan hanya di K/L, B≠K,
// gender L/P/Ikhwan, angkatan tidak valid, nama dengan apostrof, baris kosong,
// dan duplikat identik (pemblokir).
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import ExcelJS from 'exceljs'
import { getPlatformProxy } from 'wrangler'

import { KOLOM, nilaiSel, normalisasiBaris } from '../../tools/impor-kader/normalisasi.mjs'
import { gladiLokal } from '../../tools/impor-kader/gladi.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const BACKEND = join(HERE, '..', '..')
const TMP = mkdtempSync(join(tmpdir(), 'sipeka-uji-impor-'))
const ORIGIN = 'https://sipeka.test'

const rows = []
const check = (name, expected, actual) => {
  const ok = JSON.stringify(expected) === JSON.stringify(actual)
  rows.push({ Test: name, Expected: String(JSON.stringify(expected)), Actual: String(JSON.stringify(actual)), Result: ok ? 'PASS' : 'FAIL' })
}

// [A Kampus, B Fakultas, C Angkatan, D Komisariat, E Gender, F Nama, G Status, H Pemandu, I Jenjang,
//  J Kadep, K Fakultas(P), L Angkatan(P), M LDK/Mentoring, N Kemauan, O KAMMI.id, P Tahun DM1, Q Bulan-Tahun DM1]
const DATA = [
  ['Univ Tiruan', 'Teknik', 2022, 'Kom Tiruan A', 'L', 'Fulan Satu', 'Aktif', 'Pemandu Tiruan X', 'AB 1', null, null, null, 'Mentoring/Liqo', 'Ya', 'V', 2022, 'Okt 2022'],
  ['Univ Tiruan', 'Hukum', '2021', 'Kom Tiruan A', 'Perempuan', 'Fulanah Dua', 'Kurang Aktif', 'Pemandu Tiruan X', 'ab2', null, null, null, 'LDK', 'tidak', 'v', '2021', null],
  ['Univ Tiruan', null, null, 'Kom Tiruan B', 'Ikhwan', "Abdullah O'Tiruan", 'Tidak Aktif', null, 'Pemandu', null, 'Ekonomi', 2019, 'Tidak Keduanya', null, true, 2019, new Date(Date.UTC(2019, 9, 1))],
  ['Univ Tiruan', 'Sains', 2020, 'Kom Tiruan B', 'P', 'Fulanah Empat', null, 'Pemandu Tiruan Y', 'Instruktur', 'Kadep Tiruan', 'Sains & Teknologi', 2018, null, null, null, 2020, null],
  ['Univ Tiruan', 'Teknik', 2018, 'Kom Tiruan A', 'L', 'Fulan Lima', 'Mutasi', null, 'AB 3', null, null, null, 'Mentoring/Liqo', 'Ya', 'V', 2018, null],
  ['Univ Tiruan', 'Teknik', 'dua ribu', 'Kom Tiruan A', 'X', 'Fulan Enam', 'Cuti', null, 'AB 9', null, null, null, 'Halaqah', 'Mungkin', 'entah', 'lama', null],
  [null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null], // baris kosong
  ['Univ Tiruan', 'Teknik', 2023, null, 'L', 'Fulan Tujuh', 'Aktif', null, null, null, null, null, null, null, null, 2023, null],
]
const DUPLIKAT = ['Univ Tiruan', 'Teknik', 2022, 'Kom Tiruan A', 'L', 'Fulan Satu', 'Aktif', null, 'AB 1', null, null, null, null, null, null, 2022, null]

async function buatExcel(file, data) {
  const wb = new ExcelJS.Workbook()
  wb.addWorksheet('Kondisi Kader')
  const ws = wb.addWorksheet('Dataset Kader')
  ws.addRow(Object.values(KOLOM))
  // Seperti file asli: judul "Input KAMMI.id" otomatis menjadi tautan (teks berformat).
  ws.getCell('O1').value = { text: { richText: [{ text: 'Input ' }, { font: { bold: true }, text: 'KAMMI.id' }] }, hyperlink: 'https://kammi.id' }
  for (const r of data) ws.addRow(r)
  // Sel data berupa tautan.
  ws.getCell('O2').value = { text: 'V', hyperlink: 'https://kammi.id' }
  for (let i = 0; i < 20; i++) ws.addRow([]) // baris struktural kosong seperti file asli
  await wb.xlsx.writeFile(file)
}

const runTool = (mode, file, out) =>
  spawnSync(process.execPath, [join(BACKEND, 'tools', 'impor-kader', 'impor-kader.mjs'), mode, file, '--out', out], { cwd: BACKEND, encoding: 'utf8', maxBuffer: 64 << 20 })

const NAMA_PALSU = DATA.map((r) => r[5]).filter(Boolean)
const bocor = (s) => NAMA_PALSU.filter((n) => s.includes(n))

let gladi = null
try {
  // ---------- 1. Unit: normalisasi ----------
  const sel = (r) => Object.fromEntries(Object.keys(KOLOM).map((h, i) => [h, r[i]]))
  const n = DATA.map((r, i) => normalisasiBaris(sel(r), i + 2, 2026))
  check('1.01 Baris tanpa nama diabaikan', null, n[6])
  check('1.02 "AB 1"/"ab2" -> AB1/AB2', ['AB1', 'AB2'], [n[0].kader.jenjang, n[1].kader.jenjang])
  check('1.03 Pemandu/Instruktur di Jenjang -> jenjang null + peranSumber', [null, 'Pemandu', null, 'Instruktur'], [n[2].kader.jenjang, n[2].tambahan.peranSumber, n[3].kader.jenjang, n[3].tambahan.peranSumber])
  check('1.04 Status kosong -> Belum Diverifikasi', 'Belum Diverifikasi', n[3].kader.statusKader)
  check('1.05 Status tak dikenal -> Belum Diverifikasi + statusSumber', ['Belum Diverifikasi', 'Cuti'], [n[5].kader.statusKader, n[5].tambahan.statusSumber])
  check('1.06 Gender L/Perempuan/Ikhwan/P', ['Laki-laki', 'Perempuan', 'Laki-laki', 'Perempuan'], n.filter(Boolean).slice(0, 4).map((x) => x.kader.jenisKelamin))
  check('1.07 Gender tak dikenal -> null', null, n[5].kader.jenisKelamin)
  check('1.08 Fakultas & angkatan dari K/L bila B/C kosong', ['Ekonomi', 2019], [n[2].kader.fakultas, n[2].kader.angkatan])
  check('1.09 B & K berbeda -> pakai B, ditandai', ['Sains', true], [n[3].kader.fakultas, n[3].masalah.some((m) => m.kode === 'FAKULTAS_BERBEDA')])
  check('1.10 C & L berbeda -> pakai C, ditandai', [2020, true], [n[3].kader.angkatan, n[3].masalah.some((m) => m.kode === 'ANGKATAN_BERBEDA')])
  check('1.11 Angkatan "2021" teks -> 2021', 2021, n[1].kader.angkatan)
  check('1.12 Angkatan tidak valid -> null + ditandai', [null, true], [n[5].kader.angkatan, n[5].masalah.some((m) => m.kode === 'ANGKATAN_TIDAK_VALID')])
  check('1.13 KAMMI.id V / v / TRUE / kosong', [true, true, true, null], [0, 1, 2, 3].map((i) => n[i].tambahan.inputKammiId))
  check('1.14 Pembinaan & kemauan baku', ['Mentoring/Liqo', 'LDK', 'Tidak Keduanya', 'Ya', 'Tidak'], [n[0].kader.statusPembinaan, n[1].kader.statusPembinaan, n[2].kader.statusPembinaan, n[0].kader.kemauanBerperan, n[1].kader.kemauanBerperan])
  check('1.15 Bulan-Tahun DM tanggal -> YYYY-MM', '2019-10', n[2].tambahan.bulanTahunDm1)
  check('1.16 Pemandu sumber & Kadep disimpan', ['Pemandu Tiruan X', 'Kadep Tiruan'], [n[0].tambahan.pemanduSumber, n[3].tambahan.kadepKastratMedpro])
  check('1.17 Komisariat kosong ditandai', true, n[7].masalah.some((m) => m.kode === 'KOMISARIAT_KOSONG'))
  const aneh = normalisasiBaris(sel(DATA[0]).constructor === Object ? { ...sel(DATA[0]), N: { bentukBaru: 1 } } : null, 99, 2026)
  check('1.18 Sel berformat tak dikenal -> pemblokir, tidak jadi "[object Object]"', [true, null], [aneh.masalah.some((m) => m.kode === 'SEL_TIDAK_TERBACA'), aneh.kader.kemauanBerperan])
  const kom = (k) => normalisasiBaris({ ...sel(DATA[0]), D: k }, 50, 2026)
  check('1.21 Varian komisariat disatukan ke nama baku', ['Soshum UNNES', 'Soshum UNNES', 'UNISSULA', 'UNISSULA', 'Ar-Ruhul Jadid UNDIP'], ['SOSHUM UNNES', 'Soshum  unnes', 'UNISULLA', 'UNISULA', 'AR-RUHUL JADID UNDIP'].map((k) => kom(k).kader.komisariat))
  check('1.22 Ejaan asli disimpan bila diubah', ['SOSHUM UNNES', undefined], [kom('SOSHUM UNNES').tambahan.komisariatSumber, kom('Soshum UNNES').tambahan.komisariatSumber])
  check('1.23 Komisariat di luar daftar baku ditandai', [true, false], [kom('Kom Tiruan Baru').masalah.some((m) => m.kode === 'KOMISARIAT_TIDAK_BAKU'), kom('POLINES').masalah.some((m) => m.kode === 'KOMISARIAT_TIDAK_BAKU')])
  const kmp = normalisasiBaris({ ...sel(DATA[0]), A: 'UNISULLA' }, 51, 2026)
  check('1.24 Kampus UNISULLA -> UNISSULA, ejaan asli disimpan; kampus lain tetap', ['UNISSULA', 'UNISULLA', 'Univ Tiruan'], [kmp.kader.kampus, kmp.tambahan.kampusSumber, n[0].kader.kampus])
  check('1.19 Tautan & teks berformat terbaca', ['V', 'Input KAMMI.id'], [nilaiSel({ text: 'V', hyperlink: 'x' }), nilaiSel({ text: { richText: [{ text: 'Input ' }, { text: 'KAMMI.id' }] }, hyperlink: 'x' })])
  check('1.20 Rumus terbaca sebagai hasilnya', [2022, null], [nilaiSel({ formula: 'A1', result: 2022 }), nilaiSel({ formula: 'A1' })])

  // ---------- 2. CLI periksa ----------
  const bersih = join(TMP, 'tiruan-bersih.xlsx')
  await buatExcel(bersih, DATA)
  const OUT1 = join(TMP, 'out1')
  let r = runTool('periksa', bersih, OUT1)
  check('2.01 periksa sukses', 0, r.status)
  check('2.02 Terminal tidak menampilkan nama kader', [], bocor(r.stdout + r.stderr))
  check('2.03 Rekap: 7 kader bernama (judul kolom O berupa tautan terbaca)', true, /Baris bernama \(kader\): 7/.test(r.stdout))
  const lap = readdirSync(OUT1).find((f) => f.startsWith('laporan-periksa-'))
  const wbLap = new ExcelJS.Workbook()
  await wbLap.xlsx.readFile(join(OUT1, lap))
  check('2.04 Laporan privat berisi sheet Pemblokir/Perlu Diperiksa/Info', ['Ringkasan', 'Pemblokir', 'Perlu Diperiksa', 'Info'], wbLap.worksheets.map((w) => w.name))
  check('2.05 Tidak ada file SQL pada mode periksa', false, readdirSync(OUT1).some((f) => f.endsWith('.sql')))

  // ---------- 3. Duplikat identik memblokir SQL ----------
  const dup = join(TMP, 'tiruan-duplikat.xlsx')
  await buatExcel(dup, [...DATA, DUPLIKAT])
  const OUT2 = join(TMP, 'out2')
  r = runTool('sql', dup, OUT2)
  check('3.01 Duplikat identik -> exit 1, tanpa SQL', [1, false], [r.status, readdirSync(OUT2).some((f) => f.endsWith('.sql'))])

  // ---------- 4. Header berubah -> berhenti ----------
  const geser = join(TMP, 'tiruan-geser.xlsx')
  {
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('Dataset Kader')
    const h = Object.values(KOLOM)
    ;[h[4], h[5]] = [h[5], h[4]]
    ws.addRow(h)
    await wb.xlsx.writeFile(geser)
  }
  r = runTool('periksa', geser, join(TMP, 'out3'))
  check('4.01 Susunan kolom berbeda -> berhenti', [1, true], [r.status, /Susunan kolom berbeda/.test(r.stderr)])

  // ---------- 5. CLI sql + gladi ----------
  const OUT4 = join(TMP, 'out4')
  r = runTool('sql', bersih, OUT4)
  check('5.01 sql sukses & SIAP', [0, true], [r.status, /SIAP\./.test(r.stdout)])
  check('5.02 Terminal tidak menampilkan nama kader', [], bocor(r.stdout + r.stderr))
  check('5.03 Gladi lokal melaporkan impor ganda ditolak', true, /OK\s+Impor ganda ditolak/.test(r.stdout))
  const sqlFile = join(OUT4, readdirSync(OUT4).find((f) => f.endsWith('.sql')))
  check('5.04 File peta ID dibuat', true, readdirSync(OUT4).some((f) => f.startsWith('peta-id-')))

  // ---------- 6. Hasil impor lewat aplikasi (Worker utuh) ----------
  gladi = gladiLokal(sqlFile, { keep: true })
  check('6.01 Gladi (keep) sukses', true, gladi.ok)
  const { env, dispose } = await getPlatformProxy({ configPath: gladi.config, persist: { path: join(gladi.state, 'v3') } })
  const worker = (await import('../../src/index.js')).default
  const { hashPassword } = await import('../../src/auth.js')
  await env.DB.prepare('UPDATE users SET password_hash = ?, nama_akun = ? WHERE id = ?').bind(await hashPassword('GladiUji-2026', 15000), 'SA Gladi', 'sipeka-superadmin-gladi').run()
  let cookie = ''
  const req = async (path, method = 'GET', body) => {
    const res = await worker.fetch(new Request(ORIGIN + path, { method, headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) }, body: body && JSON.stringify(body) }), env, {})
    const sc = res.headers.get('Set-Cookie')
    if (sc) cookie = sc.split(';')[0]
    return { status: res.status, data: await res.json().catch(() => null) }
  }
  await req('/api/auth/login', 'POST', { email: 'gladi@test.invalid', password: 'GladiUji-2026' })
  let x = await req('/api/kader?limit=100')
  check('6.02 Kader operasional terbaca API (7 - 1 Mutasi)', [200, 6], [x.status, x.data.pagination.total])
  const byNama = Object.fromEntries(x.data.data.map((k) => [k.nama, k]))
  check('6.03 Nama dengan apostrof utuh', true, Boolean(byNama["Abdullah O'Tiruan"]))
  check('6.04 Peran tidak diaktifkan untuk Pemandu/Instruktur sumber', [false, false, null], [byNama["Abdullah O'Tiruan"].peran.pemandu, byNama['Fulanah Empat'].peran.instruktur, byNama['Fulanah Empat'].jenjang])
  x = await req('/api/arsip-mutasi?limit=100')
  check('6.05 Mutasi masuk Arsip Mutasi', [200, 1, 'Fulan Lima'], [x.status, x.data.pagination.total, x.data.data[0]?.nama])
  const arsipId = x.data.data[0]?.kaderId ?? x.data.data[0]?.id
  const kv = (await env.DB.prepare('SELECT version FROM kader WHERE id = ?').bind(arsipId).first())?.version
  x = await req(`/api/arsip-mutasi/${arsipId}/restore`, 'POST', { version: kv })
  check('6.06 Kader Mutasi hasil impor dapat dipulihkan', 200, x.status)
  check('6.07 Setelah pulih: status Belum Diverifikasi, jenjang tetap', ['Belum Diverifikasi', 'AB3'], await (async () => { const k = (await req(`/api/kader/${arsipId}`)).data.data; return [k.statusKader, k.jenjang] })())
  x = await req('/api/monitoring/ringkasan')
  check('6.08 Monitoring: jenjang kosong terdeteksi untuk diverifikasi', true, x.data.data.perhatian.perKategori.JENJANG_KOSONG >= 3)
  const t = JSON.parse((await env.DB.prepare('SELECT data_tambahan_json j FROM kader WHERE nama = ?').bind('Fulan Satu').first()).j)
  check('6.09 data_tambahan_json: sumber, pemandu, batch', [2, 'Pemandu Tiruan X', true], [t.sumber.baris, t.pemanduSumber, Boolean(t.impor?.batch)])
  check('6.10 Audit IMPORT_EXCEL per kader', 7, (await env.DB.prepare("SELECT COUNT(*) n FROM audit_log WHERE action = 'IMPORT_EXCEL'").first()).n)
  await dispose()
} finally {
  if (gladi?.state) rmSync(gladi.state, { recursive: true, force: true })
  if (gladi?.config) rmSync(gladi.config, { force: true })
  rmSync(TMP, { recursive: true, force: true })
}

console.table(rows.map(({ Test, Expected, Actual, Result }) => ({ Test: Test.slice(0, 62), Expected: Expected.slice(0, 26), Actual: Actual.slice(0, 26), Result })))
const pass = rows.filter((x) => x.Result === 'PASS').length
console.log(`\nRESULT: ${pass}/${rows.length} PASS`)
for (const x of rows.filter((y) => y.Result === 'FAIL')) console.log('FAIL:', x)
process.exit(pass === rows.length ? 0 : 1)
