/**
 * SIPEKA Tahap 4 — normalisasi baris Excel "Dataset Kader" menjadi data kader D1.
 *
 * Fungsi murni (tanpa I/O) agar setiap aturan dapat diuji dengan data tiruan.
 * Aturan mengikuti keputusan Product Owner 2026-11-28 (lihat docs/CHANGELOG.md):
 * - Fakultas B & Angkatan C = data kader; K & L = data orang yang sama "sebagai
 *   Pemandu" -> B/C utama, K/L cadangan; keduanya terisi & berbeda -> diperiksa.
 * - "Pemandu"/"Instruktur" di kolom Jenjang -> jenjang kosong, peran TIDAK
 *   diaktifkan, nilai asli disimpan, diperiksa manual.
 * - Status kosong -> Belum Diverifikasi. Mutasi -> diarsipkan (lewat SQL).
 * - Komisariat dibakukan ke daftar komisariat.mjs (varian penulisan disatukan).
 * - Kolom Pemandu (teks nama) hanya disimpan; relasi & kelompok MK Khos dibentuk
 *   pada langkah 2 setelah Pemandu diverifikasi.
 * Validasi panjang/format meniru src/routes/kader.js agar data impor lolos aturan
 * yang sama dengan input lewat aplikasi.
 */

import { bakukanKampus, bakukanKomisariat } from './komisariat.mjs'

// Header yang diharapkan per kolom (hasil pemeriksaan file sumber).
export const KOLOM = {
  A: 'Asal Kampus',
  B: 'Fakultas',
  C: 'Angkatan',
  D: 'Komisariat',
  E: 'Gender',
  F: 'Nama',
  G: 'Status',
  H: 'Pemandu',
  I: 'Jenjang Kaderisasi',
  J: 'Kadep Kastrat dan Medpro',
  K: 'Fakultas',
  L: 'Angkatan',
  M: 'Ikut LDK/Mentoring',
  N: 'Kemauan berperan',
  O: 'Input KAMMI.id',
  P: 'Tahun DM 1',
  Q: 'Bulan - Tahun DM 1',
}

// Kode masalah: 'periksa' = perlu dicek manual; 'info' = dicatat saja.
export const MASALAH = {
  NAMA_TERLALU_PANJANG: { tingkat: 'blokir', label: 'Nama lebih dari 255 karakter' },
  TEKS_TERLALU_PANJANG: { tingkat: 'blokir', label: 'Isian lebih dari 255 karakter' },
  PERAN_DI_JENJANG: { tingkat: 'periksa', label: 'Kolom Jenjang berisi peran (Pemandu/Instruktur); jenjang dikosongkan' },
  JENJANG_TIDAK_DIKENAL: { tingkat: 'periksa', label: 'Nilai Jenjang tidak dikenal; jenjang dikosongkan' },
  JENJANG_KOSONG: { tingkat: 'info', label: 'Jenjang kosong' },
  STATUS_KOSONG: { tingkat: 'info', label: 'Status kosong -> Belum Diverifikasi' },
  STATUS_TIDAK_DIKENAL: { tingkat: 'periksa', label: 'Status tidak dikenal -> Belum Diverifikasi' },
  GENDER_TIDAK_DIKENAL: { tingkat: 'periksa', label: 'Gender tidak dikenal; dikosongkan' },
  ANGKATAN_TIDAK_VALID: { tingkat: 'periksa', label: 'Angkatan bukan tahun 4 digit yang wajar; dikosongkan' },
  FAKULTAS_BERBEDA: { tingkat: 'periksa', label: 'Fakultas (B) dan Fakultas sebagai Pemandu (K) berbeda; dipakai B' },
  ANGKATAN_BERBEDA: { tingkat: 'periksa', label: 'Angkatan (C) dan Angkatan sebagai Pemandu (L) berbeda; dipakai C' },
  KOMISARIAT_KOSONG: { tingkat: 'periksa', label: 'Komisariat kosong' },
  KOMISARIAT_TIDAK_BAKU: { tingkat: 'periksa', label: 'Komisariat tidak ada di daftar baku (komisariat baru / salah ketik?); disimpan apa adanya' },
  PEMBINAAN_TIDAK_DIKENAL: { tingkat: 'info', label: 'Nilai Ikut LDK/Mentoring tidak baku; disimpan apa adanya' },
  KEMAUAN_TIDAK_DIKENAL: { tingkat: 'info', label: 'Nilai Kemauan berperan tidak baku; disimpan apa adanya' },
  KAMMI_ID_TIDAK_DIKENAL: { tingkat: 'info', label: 'Nilai Input KAMMI.id tidak dikenal; disimpan sebagai teks' },
  TAHUN_DM_TIDAK_VALID: { tingkat: 'info', label: 'Tahun DM 1 bukan tahun 4 digit; disimpan sebagai teks' },
  KEMUNGKINAN_DUPLIKAT: { tingkat: 'periksa', label: 'Nama sama dengan baris lain (komisariat sama)' },
  DUPLIKAT_IDENTIK: { tingkat: 'blokir', label: 'Nama, kampus & angkatan identik dengan baris lain' },
  SEL_TIDAK_TERBACA: { tingkat: 'blokir', label: 'Format sel tidak dikenali alat impor (kolom disebut di Nilai asli)' },
}

const MAX_TEXT = 255

// ---------- helper nilai sel ----------

export const TIDAK_TERBACA = Symbol('sel tidak terbaca')

/**
 * Nilai sel exceljs -> nilai sederhana (string/number/boolean/Date/null).
 * Bentuk yang tidak dikenal -> TIDAK_TERBACA (dilaporkan sebagai pemblokir),
 * agar tidak pernah tersimpan sebagai "[object Object]".
 */
export function nilaiSel(v) {
  if (v === null || v === undefined) return null

  if (v instanceof Date || typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') return v

  if (typeof v === 'object') {
    if (Array.isArray(v.richText)) return v.richText.map((t) => t.text ?? '').join('') // teks berformat
    if ('formula' in v || 'sharedFormula' in v || 'result' in v) return v.result === undefined ? null : nilaiSel(v.result) // rumus
    if ('hyperlink' in v || 'text' in v) return nilaiSel(v.text ?? null) // tautan
    if ('error' in v) return null // #N/A dsb.
  }

  return TIDAK_TERBACA
}

/** Teks rapi: trim, spasi ganda -> satu, kosong -> null. */
export function teks(v) {
  if (v === null || v === undefined) return null

  if (v instanceof Date) return v.toISOString().slice(0, 10)

  const s = String(v).replace(/\s+/g, ' ').trim()

  return s || null
}

const kunci = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '')

// ---------- aturan per kolom ----------

export function normalGender(v) {
  const k = kunci(teks(v))

  if (!k) return { nilai: null }

  if (['l', 'lk', 'laki', 'lakilaki', 'ikhwan', 'pria', 'male'].includes(k)) return { nilai: 'Laki-laki' }

  if (['p', 'pr', 'perempuan', 'akhwat', 'wanita', 'female'].includes(k)) return { nilai: 'Perempuan' }

  return { nilai: null, masalah: 'GENDER_TIDAK_DIKENAL' }
}

export function normalStatus(v) {
  const k = kunci(teks(v))

  if (!k) return { nilai: 'Belum Diverifikasi', masalah: 'STATUS_KOSONG' }

  const peta = { aktif: 'Aktif', kurangaktif: 'Kurang Aktif', tidakaktif: 'Tidak Aktif', mutasi: 'Mutasi', belumdiverifikasi: 'Belum Diverifikasi' }

  if (peta[k]) return { nilai: peta[k] }

  return { nilai: 'Belum Diverifikasi', masalah: 'STATUS_TIDAK_DIKENAL' }
}

export function normalJenjang(v) {
  const t = teks(v)

  if (!t) return { nilai: null, masalah: 'JENJANG_KOSONG' }

  const m = t.match(/^ab\s*-?\s*([123])$/i)

  if (m) return { nilai: `AB${m[1]}` }

  if (/^(pemandu|instruktur)$/i.test(t)) return { nilai: null, masalah: 'PERAN_DI_JENJANG', peranSumber: t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() }

  return { nilai: null, masalah: 'JENJANG_TIDAK_DIKENAL' }
}

/** Tahun 4 digit 1900..(tahun ini + 1), sama dengan normalizeAngkatan API. */
export function normalTahun(v, tahunIni = new Date().getFullYear()) {
  if (v === null || v === undefined || v === '') return { nilai: null }

  let n = null

  if (typeof v === 'number' && Number.isInteger(v)) n = v
  else if (v instanceof Date) n = v.getFullYear()
  else if (typeof v === 'string' && /^\d{4}$/.test(v.trim())) n = Number(v.trim())

  if (n === null || n < 1900 || n > tahunIni + 1) return { nilai: null, tidakValid: true }

  return { nilai: n }
}

export function normalPembinaan(v) {
  const t = teks(v)

  if (!t) return { nilai: null }

  const k = kunci(t)

  if (['mentoringliqo', 'mentoring', 'liqo', 'liqomentoring'].includes(k)) return { nilai: 'Mentoring/Liqo' }

  if (k === 'ldk') return { nilai: 'LDK' }

  if (['tidakkeduanya', 'tidak'].includes(k)) return { nilai: 'Tidak Keduanya' }

  return { nilai: t, masalah: 'PEMBINAAN_TIDAK_DIKENAL' }
}

export function normalKemauan(v) {
  const t = teks(v)

  if (!t) return { nilai: null }

  const k = kunci(t)

  if (['ya', 'y', 'iya', 'bersedia'].includes(k)) return { nilai: 'Ya' }

  if (['tidak', 't', 'no', 'tidakbersedia'].includes(k)) return { nilai: 'Tidak' }

  return { nilai: t, masalah: 'KEMAUAN_TIDAK_DIKENAL' }
}

/** Input KAMMI.id: V/v/True -> true; kosong -> null (belum tentu "tidak"). */
export function normalKammiId(v) {
  if (v === null || v === undefined) return { nilai: null }

  if (v === true) return { nilai: true }

  if (v === false) return { nilai: false }

  const k = kunci(teks(v))

  if (!k) return { nilai: null }

  if (['v', 'true', 'ya', 'sudah', 'y'].includes(k)) return { nilai: true }

  if (['false', 'x', 'tidak', 'belum'].includes(k)) return { nilai: false }

  return { nilai: teks(v), masalah: 'KAMMI_ID_TIDAK_DIKENAL' }
}

export function normalBulanTahun(v) {
  if (v instanceof Date) return v.toISOString().slice(0, 7)

  return teks(v)
}

// ---------- satu baris ----------

/**
 * @param {Record<string, unknown>} sel  nilai per huruf kolom (A..Q)
 * @param {number} baris  nomor baris Excel (untuk laporan)
 * @returns {{ kader, tambahan, masalah: {kode, keterangan, nilai}[] } | null}  null = baris tanpa nama
 */
export function normalisasiBaris(sel, baris, tahunIni = new Date().getFullYear()) {
  const v = Object.fromEntries(Object.keys(KOLOM).map((h) => [h, nilaiSel(sel[h])]))

  const tidakTerbaca = Object.keys(v).filter((h) => v[h] === TIDAK_TERBACA)

  for (const h of tidakTerbaca) v[h] = null

  const nama = teks(v.F)

  if (!nama && !tidakTerbaca.includes('F')) return null

  const masalah = []

  const catat = (kode, nilai = null, keterangan = MASALAH[kode].label) => masalah.push({ kode, keterangan, nilai: nilai === null ? null : String(nilai) })

  for (const h of tidakTerbaca) catat('SEL_TIDAK_TERBACA', `kolom ${h} (${KOLOM[h]})`)

  if (nama && nama.length > MAX_TEXT) catat('NAMA_TERLALU_PANJANG', nama.length)

  // Fakultas & angkatan: B/C utama, K/L cadangan.
  const fakB = teks(v.B)
  const fakK = teks(v.K)
  if (fakB && fakK && kunci(fakB) !== kunci(fakK)) catat('FAKULTAS_BERBEDA', `${fakB} | ${fakK}`)

  const angC = normalTahun(v.C, tahunIni)
  const angL = normalTahun(v.L, tahunIni)
  if (angC.tidakValid) catat('ANGKATAN_TIDAK_VALID', v.C)
  if (angL.tidakValid && v.L !== null) catat('ANGKATAN_TIDAK_VALID', `L: ${v.L}`)
  if (angC.nilai && angL.nilai && angC.nilai !== angL.nilai) catat('ANGKATAN_BERBEDA', `${angC.nilai} | ${angL.nilai}`)

  const gender = normalGender(v.E)
  if (gender.masalah) catat(gender.masalah, v.E)

  const status = normalStatus(v.G)
  if (status.masalah) catat(status.masalah, v.G)

  const jenjang = normalJenjang(v.I)
  if (jenjang.masalah) catat(jenjang.masalah, v.I)

  const komisariatSumber = teks(v.D)
  const kom = bakukanKomisariat(komisariatSumber)
  const komisariat = kom.nilai
  if (!komisariat) catat('KOMISARIAT_KOSONG')
  else if (!kom.baku) catat('KOMISARIAT_TIDAK_BAKU', komisariatSumber)

  const pembinaan = normalPembinaan(v.M)
  if (pembinaan.masalah) catat(pembinaan.masalah, v.M)

  const kemauan = normalKemauan(v.N)
  if (kemauan.masalah) catat(kemauan.masalah, v.N)

  const kammiId = normalKammiId(v.O)
  if (kammiId.masalah) catat(kammiId.masalah, v.O)

  const tahunDm = normalTahun(v.P, tahunIni)
  if (tahunDm.tidakValid) catat('TAHUN_DM_TIDAK_VALID', v.P)

  const kader = {
    nama: nama ?? '(nama tidak terbaca)',
    jenisKelamin: gender.nilai,
    kampus: bakukanKampus(teks(v.A)),
    fakultas: fakB || fakK,
    jurusan: null,
    angkatan: angC.nilai ?? angL.nilai,
    komisariat,
    statusKader: status.nilai,
    jenjang: jenjang.nilai,
    level: null,
    statusPembinaan: pembinaan.nilai,
    kemauanBerperan: kemauan.nilai,
  }

  for (const [k, val] of Object.entries(kader)) {
    if (k !== 'nama' && typeof val === 'string' && val.length > MAX_TEXT) catat('TEKS_TERLALU_PANJANG', k)
  }

  // Disimpan di data_tambahan_json: informasi sumber & kolom tanpa field khusus.
  const tambahan = {
    sumber: { sheet: 'Dataset Kader', baris },
    pemanduSumber: teks(v.H),
    ...(komisariatSumber && komisariatSumber !== komisariat && { komisariatSumber }),
    ...(teks(v.A) && teks(v.A) !== bakukanKampus(teks(v.A)) && { kampusSumber: teks(v.A) }),
    ...(jenjang.peranSumber && { peranSumber: jenjang.peranSumber }),
    ...(jenjang.masalah === 'JENJANG_TIDAK_DIKENAL' && { jenjangSumber: teks(v.I) }),
    ...(status.masalah === 'STATUS_TIDAK_DIKENAL' && { statusSumber: teks(v.G) }),
    ...(gender.masalah && { genderSumber: teks(v.E) }),
    sebagaiPemandu: { fakultas: fakK, angkatan: angL.nilai ?? teks(v.L) },
    kadepKastratMedpro: teks(v.J),
    inputKammiId: kammiId.nilai,
    tahunDm1: tahunDm.nilai ?? teks(v.P),
    bulanTahunDm1: normalBulanTahun(v.Q),
  }

  return { baris, kader, tambahan, masalah }
}

/** Tandai kemungkinan duplikat antar baris (mengubah array `masalah` setiap hasil). */
export function tandaiDuplikat(hasil) {
  const perNama = new Map()

  for (const h of hasil) {
    const k = `${kunci(h.kader.nama)}|${kunci(h.kader.komisariat)}`

    if (!perNama.has(k)) perNama.set(k, [])

    perNama.get(k).push(h)
  }

  for (const grup of perNama.values()) {
    if (grup.length < 2) continue

    for (const h of grup) {
      const lain = grup.filter((x) => x !== h)

      const identik = lain.filter((x) => kunci(x.kader.kampus) === kunci(h.kader.kampus) && x.kader.angkatan === h.kader.angkatan)

      const kode = identik.length ? 'DUPLIKAT_IDENTIK' : 'KEMUNGKINAN_DUPLIKAT'

      h.masalah.push({ kode, keterangan: MASALAH[kode].label, nilai: `baris ${(identik.length ? identik : lain).map((x) => x.baris).join(', ')}` })
    }
  }

  return hasil
}
