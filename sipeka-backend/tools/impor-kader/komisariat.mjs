/**
 * SIPEKA Tahap 4 — nama baku komisariat (keputusan Product Owner 2026-11-28):
 * format "nama biasa + singkatan kampus kapital"; UNISULLA/UNISULA -> UNISSULA.
 *
 * Varian penulisan (huruf besar/kecil, spasi, tanda baca) disatukan lewat kunci
 * huruf-angka. Nama di luar daftar dibiarkan apa adanya dan ditandai untuk
 * diperiksa (bisa jadi komisariat baru atau salah ketik).
 */
export const KOMISARIAT_BAKU = [
  'Ar-Ruhul Jadid UNDIP',
  'Fatahillah UNNES',
  'FIB UNDIP',
  'Kombes UNDIP',
  'Kudus',
  'Mikonegoro UNDIP',
  'POLINES',
  'Rosyiq UNDIP',
  'Soshum UNNES',
  'Tjokroaminoto UNDIP',
  'UIN Walisongo',
  'UNISSULA',
  'UPI',
]

const kunci = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '')

const ALIAS = {
  ...Object.fromEntries(KOMISARIAT_BAKU.map((k) => [kunci(k), k])),
  unisulla: 'UNISSULA',
  unisula: 'UNISSULA',
}

/** @returns {{ nilai: string|null, baku: boolean }} */
export function bakukanKomisariat(teksKomisariat) {
  if (!teksKomisariat) return { nilai: null, baku: true }

  const baku = ALIAS[kunci(teksKomisariat)]

  return baku ? { nilai: baku, baku: true } : { nilai: teksKomisariat, baku: false }
}

/**
 * Asal kampus: dibiarkan apa adanya (file sumber sudah seragam), kecuali ejaan
 * Universitas Islam Sultan Agung yang dibakukan menjadi UNISSULA, sama dengan
 * komisariat (keputusan Product Owner).
 */
export function bakukanKampus(teksKampus) {
  if (!teksKampus) return null

  return ['unisulla', 'unisula', 'unissula'].includes(kunci(teksKampus)) ? 'UNISSULA' : teksKampus
}
