#!/usr/bin/env node
/**
 * SIPEKA Tahap 4 langkah 2 — kelompok MK Khos awal dari kolom "Pemandu" Excel.
 *
 *   npm run khos:usulan -- --peta "E:\SIPEKA-Private\impor\peta-id-....xlsx"
 *       Membaca database produksi (HANYA BACA), mencocokkan nama Pemandu, menulis
 *       usulan-kelompok-*.xlsx ke folder privat untuk Anda periksa & isi.
 *
 *   npm run khos:sql -- --peta "<peta-id.xlsx>" --usulan "<usulan-kelompok.xlsx>"
 *       Membaca usulan yang sudah Anda konfirmasi (kolom "Buat?" = Ya), membaca
 *       ulang database (HANYA BACA), menulis khos-awal-*.sql ke folder privat.
 *
 * Terminal hanya menampilkan angka & nomor usulan (tanpa nama).
 * Opsi: --out <folder>   (uji lokal: --lokal <persist-dir> --config <wrangler config>)
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import ExcelJS from 'exceljs'

import { nilaiSel, teks } from '../impor-kader/normalisasi.mjs'
import { buatSqlKelompok } from './buat-sql.mjs'
import { normalNama, susunUsulan } from './cocok.mjs'

const BACKEND = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const WRANGLER = join(BACKEND, 'node_modules', 'wrangler', 'bin', 'wrangler.js')

const args = process.argv.slice(2)
const opt = (name, fallback = null) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}

const MODE = args[0]
const PETA = opt('--peta')
const USULAN = opt('--usulan')
const OUT = opt('--out', 'E:\\SIPEKA-Private\\impor')
const LOKAL = opt('--lokal')
const CONFIG = opt('--config')

const hariIni = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10)
const tag = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
const MAKS_ANGGOTA = 12

function gagal(pesan) {
  console.error(`\nGagal: ${pesan}`)
  process.exit(1)
}

// ---------- database (HANYA BACA) ----------

const SQL_KADER = `
  SELECT k.id, k.nama, k.komisariat, k.jenjang, k.status_kader AS statusKader,
    (k.id IN (SELECT id FROM pemandu_aktif)) AS pemanduAktif,
    (SELECT a.kelompok_id FROM khos_anggota a JOIN khos_kelompok g ON g.id = a.kelompok_id
      WHERE a.kader_id = k.id AND a.tanggal_keluar IS NULL AND g.status = 'Aktif') AS kelompokAktif
  FROM kader k`

function ambilKader() {
  if (!/^\s*SELECT/i.test(SQL_KADER)) throw new Error('Hanya query SELECT yang diizinkan.')
  const lokasi = LOKAL ? ['--local', `--persist-to=${LOKAL}`, '--config', CONFIG] : ['--remote']
  const r = spawnSync(process.execPath, [WRANGLER, 'd1', 'execute', 'DB', ...lokasi, '--json', '--command', SQL_KADER.replace(/\s+/g, ' ')], { cwd: BACKEND, encoding: 'utf8', maxBuffer: 256 << 20 })
  try {
    return JSON.parse(r.stdout)[0].results.map((k) => ({ ...k, pemanduAktif: Number(k.pemanduAktif) === 1 }))
  } catch {
    gagal(`Tidak dapat membaca database (${LOKAL ? 'lokal' : 'remote'}). Pastikan sudah login wrangler dan terhubung internet.\n${(r.stderr || '').split('\n').filter((l) => /error/i.test(l)).slice(0, 3).join('\n')}`)
  }
}

// ---------- file ----------

async function bacaSheet(file, sheetName) {
  if (!file || !existsSync(file)) gagal(`File tidak ditemukan: ${file}`)
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.readFile(file)
  const ws = wb.getWorksheet(sheetName)
  if (!ws) gagal(`Sheet "${sheetName}" tidak ada di ${file}.`)
  const header = []
  ws.getRow(1).eachCell((c, col) => (header[col] = teks(nilaiSel(c.value))))
  const rows = []
  for (let n = 2; n <= ws.rowCount; n++) {
    const row = ws.getRow(n)
    const o = {}
    header.forEach((h, col) => h && (o[h] = nilaiSel(row.getCell(col).value)))
    if (Object.values(o).some((v) => v !== null && v !== '')) rows.push(o)
  }
  return rows
}

async function bacaPeta() {
  const rows = await bacaSheet(PETA, 'Peta ID')
  return rows.map((r) => ({ id: teks(r['ID SIPEKA']), pemanduSumber: teks(r['Pemandu (sumber)']) })).filter((r) => r.id)
}

const fmtKandidat = (k) => `${k.nama} · ${k.komisariat || '-'} · ${k.jenjang || 'jenjang BELUM diisi'} · ${k.pemanduAktif ? 'Pemandu aktif' : 'peran Pemandu BELUM aktif'} · ${k.alasan} · ID ${k.id}`

async function tulisUsulan(file, usulan) {
  const wb = new ExcelJS.Workbook()

  const pt = wb.addWorksheet('Petunjuk')
  pt.getColumn(1).width = 110
  ;[
    'USULAN KELOMPOK MK KHOS AWAL — berisi data pribadi, simpan privat.',
    '',
    'Di sheet "Usulan", untuk setiap nama Pemandu (sumber):',
    '1. Isi / periksa kolom "ID Pemandu dipilih" (salin ID dari kolom kandidat). Hanya Pemandu AKTIF yang diterima.',
    '   Bila kandidat yang benar bertanda "jenjang BELUM diisi" / "peran Pemandu BELUM aktif": lengkapi di aplikasi (Edit Kader: jenjang AB2/AB3 + peran Pemandu), lalu jalankan ulang khos:usulan.',
    '2. Isi "Buat?" = Ya untuk kelompok yang akan dibuat (Tidak / kosong = dilewati).',
    '3. Periksa nama kelompok, komisariat pengelola, dan tanggal mulai (YYYY-MM-DD).',
    'Jangan ubah kolom "Kunci" dan "No". Beberapa ejaan yang menunjuk Pemandu yang sama otomatis digabung menjadi satu kelompok.',
    `Anggota > ${MAKS_ANGGOTA} tetap dibuat, tetapi akan tampil "perlu tindak lanjut" di Monitoring.`,
    'Anggota yang dilewati: Mutasi, sudah di kelompok aktif, atau Pemandu itu sendiri (lihat sheet "Anggota").',
  ].forEach((t) => pt.addRow([t]))
  pt.getRow(1).font = { bold: true }

  const ws = wb.addWorksheet('Usulan')
  ws.columns = [
    { header: 'No', key: 'no', width: 5 },
    { header: 'Kunci', key: 'kunci', width: 18 },
    { header: 'Nama Pemandu (sumber)', key: 'sumber', width: 26 },
    { header: 'Mentee', key: 'jumlahMentee', width: 8 },
    { header: 'Bisa masuk', key: 'jumlahBisaMasuk', width: 10 },
    { header: 'ID Pemandu dipilih', key: 'pilihanId', width: 38 },
    { header: 'Buat?', key: 'buat', width: 7 },
    { header: 'Nama kelompok', key: 'namaKelompok', width: 30 },
    { header: 'Komisariat pengelola', key: 'komisariat', width: 22 },
    { header: 'Tanggal mulai', key: 'tanggalMulai', width: 13 },
    { header: 'Catatan alat', key: 'catatan', width: 60 },
    { header: 'Kandidat 1', key: 'k1', width: 70 },
    { header: 'Kandidat 2', key: 'k2', width: 70 },
    { header: 'Kandidat 3', key: 'k3', width: 70 },
    { header: 'Kandidat 4', key: 'k4', width: 70 },
    { header: 'Kandidat 5', key: 'k5', width: 70 },
  ]
  usulan.forEach((u, i) => {
    const row = ws.addRow({
      ...u,
      no: i + 1,
      kunci: normalNama(u.sumber),
      sumber: u.varian.join(' / '),
      ...Object.fromEntries(u.kandidat.map((k, j) => [`k${j + 1}`, fmtKandidat(k)])),
    })
    row.getCell('buat').dataValidation = { type: 'list', allowBlank: true, formulae: ['"Ya,Tidak"'] }
    for (const c of ['pilihanId', 'buat', 'namaKelompok', 'komisariat', 'tanggalMulai']) row.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF7D6' } }
  })
  ws.getRow(1).font = { bold: true }
  ws.views = [{ state: 'frozen', ySplit: 1, xSplit: 3 }]

  const wa = wb.addWorksheet('Anggota')
  wa.columns = [
    { header: 'No usulan', key: 'no', width: 10 },
    { header: 'Nama Pemandu (sumber)', key: 'sumber', width: 26 },
    { header: 'ID kader', key: 'id', width: 38 },
    { header: 'Nama', key: 'nama', width: 30 },
    { header: 'Komisariat', key: 'komisariat', width: 22 },
    { header: 'Status', key: 'statusKader', width: 18 },
    { header: 'Dilewati karena', key: 'lewati', width: 26 },
  ]
  usulan.forEach((u, i) => u.mentee.forEach((m) => wa.addRow({ no: i + 1, sumber: u.sumber, ...m })))
  wa.getRow(1).font = { bold: true }
  wa.views = [{ state: 'frozen', ySplit: 1 }]

  await wb.xlsx.writeFile(file)
}

// ---------- main ----------

if (!['usulan', 'sql'].includes(MODE) || !PETA || (MODE === 'sql' && !USULAN)) {
  console.log('Pemakaian:\n  npm run khos:usulan -- --peta "<peta-id.xlsx>"\n  npm run khos:sql -- --peta "<peta-id.xlsx>" --usulan "<usulan-kelompok.xlsx>"')
  process.exit(MODE ? 1 : 0)
}

mkdirSync(OUT, { recursive: true })

console.log(`SIPEKA — kelompok MK Khos awal (${MODE}). Membaca database ${LOKAL ? 'lokal (uji)' : 'produksi (hanya baca)'}…`)

const peta = await bacaPeta()
const kader = ambilKader()
const usulan = susunUsulan(peta, kader, { tanggal: hariIni })

if (MODE === 'usulan') {
  const file = join(OUT, `usulan-kelompok-${tag}.xlsx`)
  await tulisUsulan(file, usulan)

  const n = (f) => usulan.filter(f).length
  console.log(`\nNama Pemandu (sumber) berbeda : ${usulan.length}`)
  console.log(`  Terisi otomatis (cocok persis, Pemandu aktif) : ${n((u) => u.pilihanId)}`)
  console.log(`  Cocok persis, jenjang/peran BELUM lengkap     : ${n((u) => !u.pilihanId && u.kandidat.some((k) => k.skor === 1 && !k.pemanduAktif))}`)
  console.log(`  Ada kandidat mirip, perlu dipilih             : ${n((u) => !u.pilihanId && u.kandidat.length && !u.kandidat.some((k) => k.skor === 1))}`)
  console.log(`  Nama sama persis > 1 kader                    : ${n((u) => u.kandidat.filter((k) => k.skor === 1).length > 1)}`)
  console.log(`  Tidak ditemukan                               : ${n((u) => !u.kandidat.length)}`)
  console.log(`Mentee: ${usulan.reduce((s, u) => s + u.jumlahMentee, 0)}, bisa dimasukkan: ${usulan.reduce((s, u) => s + u.jumlahBisaMasuk, 0)}`)
  console.log(`\nUsulan (PRIVAT): ${file}`)
  console.log('Buka sheet "Petunjuk", isi sheet "Usulan", lalu jalankan khos:sql.')
  process.exit(0)
}

// ---------- sql ----------

const isian = await bacaSheet(USULAN, 'Usulan')
const byKunci = new Map(isian.map((r) => [teks(r.Kunci), r]))

const terisi = usulan.map((u) => {
  const r = byKunci.get(normalNama(u.sumber)) || {}
  return {
    ...u,
    no: r.No ?? '?',
    pilihanId: teks(r['ID Pemandu dipilih']),
    buat: teks(r['Buat?']),
    namaKelompok: teks(r['Nama kelompok']),
    komisariat: teks(r['Komisariat pengelola']),
    tanggalMulai: r['Tanggal mulai'] instanceof Date ? r['Tanggal mulai'].toISOString().slice(0, 10) : teks(r['Tanggal mulai']),
  }
})

const { sql, kelompok, galat } = buatSqlKelompok(terisi, kader, { hariIni })

if (galat.length) gagal(`${galat.length} isian perlu diperbaiki di file usulan:\n${galat.map((g) => `  - ${g}`).join('\n')}`)

const file = join(OUT, `khos-awal-${tag}.sql`)
writeFileSync(file, sql, { encoding: 'utf8', flag: 'wx' })

const anggota = kelompok.reduce((s, g) => s + g.mentee.length, 0)
console.log(`\n${kelompok.length} kelompok, ${anggota} anggota. Kelompok > ${MAKS_ANGGOTA} anggota: ${kelompok.filter((g) => g.mentee.length > MAKS_ANGGOTA).length}.`)
console.log(`SQL (PRIVAT): ${file}`)
console.log('Langkah berikut: backup, lalu: npx wrangler d1 execute DB --remote --file="<file SQL di atas>"')
