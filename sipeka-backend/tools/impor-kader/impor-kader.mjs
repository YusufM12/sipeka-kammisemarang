#!/usr/bin/env node
/**
 * SIPEKA Tahap 4 — alat impor Excel "Dataset Kader" ke database produksi.
 *
 * Dijalankan pemilik di laptopnya. Data kader TIDAK dikirim ke mana pun;
 * terminal hanya menampilkan ANGKA REKAP (tanpa nama). Rincian per baris
 * ditulis ke folder privat (default E:\SIPEKA-Private\impor).
 *
 *   npm run impor:periksa -- "E:\SIPEKA-Private\Database Kader ... .xlsx"
 *       Memeriksa & menormalisasi. Menulis laporan-periksa-*.xlsx.
 *
 *   npm run impor:sql -- "E:\SIPEKA-Private\Database Kader ... .xlsx"
 *       Seperti periksa, lalu (bila tidak ada masalah pemblokir) menulis
 *       impor-kader-*.sql + peta-id-*.xlsx, dan menggladikannya pada database
 *       lokal sementara sebelum dinyatakan siap.
 *
 * Opsi: --out <folder>   --sheet "Dataset Kader"
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

import ExcelJS from 'exceljs'

import { buatSql } from './buat-sql.mjs'
import { gladiLokal } from './gladi.mjs'
import { KOLOM, MASALAH, nilaiSel, normalisasiBaris, tandaiDuplikat, teks } from './normalisasi.mjs'

const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const posisi = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'))

const MODE = posisi[0]
const FILE = posisi[1]
const OUT = opt('--out', 'E:\\SIPEKA-Private\\impor')
const SHEET = opt('--sheet', 'Dataset Kader')

const kunciHeader = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '')

function gagal(pesan) {
  console.error(`\nGagal: ${pesan}`)
  process.exit(1)
}

// ---------- baca ----------

async function bacaExcel(file) {
  const wb = new ExcelJS.Workbook()

  await wb.xlsx.readFile(file)

  const ws = wb.getWorksheet(SHEET)

  if (!ws) gagal(`Sheet "${SHEET}" tidak ditemukan. Sheet tersedia: ${wb.worksheets.map((w) => w.name).join(', ')}`)

  // Baris header = baris pertama yang memuat sel "Nama" di kolom A..Q.
  // (Posisi persis setiap kolom diperiksa sesudahnya.)
  let headerRow = null

  ws.eachRow({ includeEmpty: false }, (row, n) => {
    if (headerRow === null && Object.keys(KOLOM).some((h) => kunciHeader(teks(nilaiSel(row.getCell(h).value))) === 'nama')) headerRow = n
  })

  if (headerRow === null) gagal('Baris header (berisi kolom "Nama") tidak ditemukan.')

  const header = ws.getRow(headerRow)

  const salah = Object.entries(KOLOM).filter(([h, nama]) => kunciHeader(teks(nilaiSel(header.getCell(h).value))) !== kunciHeader(nama))

  if (salah.length) {
    gagal(
      `Susunan kolom berbeda dari yang diperiksa sebelumnya:\n${salah.map(([h, nama]) => `  ${h}: diharapkan "${nama}", ditemukan "${teks(nilaiSel(header.getCell(h).value)) ?? ''}"`).join('\n')}\nAlat dihentikan agar tidak salah memetakan data.`,
    )
  }

  const hasil = []

  let struktural = 0

  for (let n = headerRow + 1; n <= ws.rowCount; n++) {
    struktural++

    const row = ws.getRow(n)

    const sel = Object.fromEntries(Object.keys(KOLOM).map((h) => [h, row.getCell(h).value]))

    const h = normalisasiBaris(sel, n)

    if (h) hasil.push(h)
  }

  return { hasil: tandaiDuplikat(hasil), struktural, headerRow }
}

// ---------- laporan ----------

const hitung = (arr, f) => arr.reduce((m, x) => ((m[f(x) ?? '(kosong)'] = (m[f(x) ?? '(kosong)'] || 0) + 1), m), {})

function cetakRekap({ hasil, struktural }) {
  const semua = hasil.flatMap((h) => h.masalah)

  console.log(`\nBaris di bawah header: ${struktural}   |   Baris bernama (kader): ${hasil.length}`)

  const tabel = (judul, obj) => {
    console.log(`\n${judul}`)
    console.table(Object.fromEntries(Object.entries(obj).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, { jumlah: v }])))
  }

  tabel('Status (setelah normalisasi)', hitung(hasil, (h) => h.kader.statusKader))
  tabel('Jenjang (setelah normalisasi)', hitung(hasil, (h) => h.kader.jenjang))
  tabel('Jenis kelamin', hitung(hasil, (h) => h.kader.jenisKelamin))
  tabel('Komisariat (setelah dibakukan)', hitung(hasil, (h) => h.kader.komisariat))
  tabel('Asal Kampus (apa adanya)', hitung(hasil, (h) => h.kader.kampus))
  tabel('Ikut LDK/Mentoring', hitung(hasil, (h) => h.kader.statusPembinaan))

  const denganPemandu = hasil.filter((h) => h.tambahan.pemanduSumber)

  console.log(`\nKolom Pemandu terisi: ${denganPemandu.length} kader, ${new Set(denganPemandu.map((h) => h.tambahan.pemanduSumber.toLowerCase())).size} nama Pemandu berbeda (dipakai pada langkah 2).`)

  const perKode = hitung(semua, (m) => m.kode)

  console.log('\nTemuan')
  console.table(
    Object.fromEntries(
      Object.entries(perKode).map(([k, v]) => [k, { tingkat: MASALAH[k].tingkat, jumlah: v, keterangan: MASALAH[k].label }]),
    ),
  )

  return semua.filter((m) => MASALAH[m.kode].tingkat === 'blokir').length
}

async function tulisLaporan(file, { hasil, struktural }, tag) {
  const wb = new ExcelJS.Workbook()

  const rk = wb.addWorksheet('Ringkasan')
  rk.columns = [{ header: 'Keterangan', key: 'k', width: 60 }, { header: 'Nilai', key: 'v', width: 20 }]
  rk.addRows([
    { k: 'File sumber', v: basename(FILE) },
    { k: 'Baris di bawah header', v: struktural },
    { k: 'Baris bernama (kader)', v: hasil.length },
    { k: 'Dibuat', v: tag },
  ])

  const tambahSheet = (nama, filter) => {
    const ws = wb.addWorksheet(nama)
    ws.columns = [
      { header: 'Baris Excel', key: 'baris', width: 11 },
      { header: 'Nama', key: 'nama', width: 32 },
      { header: 'Komisariat', key: 'komisariat', width: 26 },
      { header: 'Kode', key: 'kode', width: 26 },
      { header: 'Keterangan', key: 'ket', width: 60 },
      { header: 'Nilai asli', key: 'nilai', width: 30 },
    ]
    for (const h of hasil) {
      for (const m of h.masalah.filter((x) => filter(MASALAH[x.kode].tingkat))) {
        ws.addRow({ baris: h.baris, nama: h.kader.nama, komisariat: h.kader.komisariat, kode: m.kode, ket: m.keterangan, nilai: m.nilai })
      }
    }
    ws.getRow(1).font = { bold: true }
    ws.views = [{ state: 'frozen', ySplit: 1 }]
  }

  tambahSheet('Pemblokir', (t) => t === 'blokir')
  tambahSheet('Perlu Diperiksa', (t) => t === 'periksa')
  tambahSheet('Info', (t) => t === 'info')

  await wb.xlsx.writeFile(file)
}

async function tulisPeta(file, peta) {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Peta ID')
  ws.columns = [
    { header: 'Baris Excel', key: 'baris', width: 11 },
    { header: 'ID SIPEKA', key: 'id', width: 38 },
    { header: 'Nama', key: 'nama', width: 32 },
    { header: 'Komisariat', key: 'komisariat', width: 26 },
    { header: 'Jenjang', key: 'jenjang', width: 9 },
    { header: 'Status', key: 'statusKader', width: 18 },
    { header: 'Pemandu (sumber)', key: 'pemanduSumber', width: 30 },
    { header: 'Peran di kolom Jenjang', key: 'peranSumber', width: 22 },
  ]
  ws.addRows(peta)
  ws.getRow(1).font = { bold: true }
  ws.views = [{ state: 'frozen', ySplit: 1 }]
  await wb.xlsx.writeFile(file)
}

// ---------- main ----------

if (!['periksa', 'sql'].includes(MODE) || !FILE) {
  console.log('Pemakaian:\n  npm run impor:periksa -- "<file.xlsx>"\n  npm run impor:sql -- "<file.xlsx>"\nOpsi: --out <folder>  --sheet "<nama sheet>"')
  process.exit(MODE ? 1 : 0)
}

if (!existsSync(FILE)) gagal(`File tidak ditemukan: ${FILE}`)

mkdirSync(OUT, { recursive: true })

const tag = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')

console.log(`SIPEKA — impor kader (${MODE}). Terminal hanya menampilkan rekap; rincian di folder privat.`)

const data = await bacaExcel(FILE)

const blokir = cetakRekap(data)

const laporan = join(OUT, `laporan-periksa-${tag}.xlsx`)

await tulisLaporan(laporan, data, tag)

console.log(`\nLaporan rinci (PRIVAT): ${laporan}`)

if (MODE === 'periksa') process.exit(0)

if (blokir) gagal(`${blokir} temuan pemblokir (lihat sheet "Pemblokir"). Perbaiki di Excel, lalu jalankan ulang.`)

const { sql, peta, batch, ringkasan } = buatSql(data.hasil, { namaFile: basename(FILE) })

const sqlFile = join(OUT, `impor-kader-${tag}.sql`)

writeFileSync(sqlFile, sql, { encoding: 'utf8', flag: 'wx' })

const petaFile = join(OUT, `peta-id-${tag}.xlsx`)

await tulisPeta(petaFile, peta)

console.log(`\nBatch ${batch}: ${ringkasan.total} kader (${ringkasan.operasional} operasional, ${ringkasan.mutasi} Mutasi -> Arsip Mutasi).`)
console.log('Gladi bersih pada database lokal sementara (skema produksi)…')

const g = gladiLokal(sqlFile)

for (const l of g.langkah) console.log(`  ${l.ok ? 'OK   ' : 'GAGAL'} ${l.nama}${l.detail ? ` — ${l.detail}` : ''}`)

if (!g.ok) gagal('Gladi bersih gagal. File SQL JANGAN dijalankan ke remote.')

const sesuai = g.cek.kader === ringkasan.total && g.cek.mutasi === ringkasan.mutasi && g.cek.arsip === ringkasan.mutasi && g.cek.audit_impor === ringkasan.total

console.log(`  ${sesuai ? 'OK   ' : 'GAGAL'} Jumlah di database gladi: ${g.cek.kader} kader, ${g.cek.mutasi} Mutasi, ${g.cek.arsip} arsip, ${g.cek.audit_impor} audit impor`)

if (!sesuai) gagal('Jumlah hasil gladi tidak sesuai. File SQL JANGAN dijalankan ke remote.')

console.log(`\nSIAP. File (PRIVAT, berisi data pribadi):\n  SQL : ${sqlFile}\n  Peta: ${petaFile}`)
console.log('Langkah berikut: backup, lalu jalankan SQL ke sipeka-prod (lihat produksi/README.md bagian B).')
