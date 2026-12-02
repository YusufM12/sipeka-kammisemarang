import { apiGet, apiPatch, apiPost } from './client'

const enc = encodeURIComponent

export { fetchAll, listMateriMk } from './pemandu'

export const getKhos = (id) => apiGet(`/api/khos/${enc(id)}`)

export const createKhos = (data) => apiPost('/api/khos', data)

export const updateKhos = (id, data) => apiPatch(`/api/khos/${enc(id)}`, data)

/** { version, tambah: [kaderId], keluar: [kaderId], alasanKeluar } */
export const ubahAnggotaKhos = (id, data) => apiPost(`/api/khos/${enc(id)}/anggota`, data)

/** { version, alasan, tanggalSelesai? } */
export const selesaiKhos = (id, data) => apiPost(`/api/khos/${enc(id)}/selesai`, data)

/** { tanggal, materiId | materiLainnya, metode, catatan, absensi: { kaderId: status } } */
export const createPertemuan = (kelompokId, data) => apiPost(`/api/khos/${enc(kelompokId)}/pertemuan`, data)

export const updatePertemuan = (id, data) => apiPatch(`/api/khos-pertemuan/${enc(id)}`, data)

/** { kaderId, tanggal, catatan } */
export const createPerkembangan = (kelompokId, data) => apiPost(`/api/khos/${enc(kelompokId)}/perkembangan`, data)

export const updatePerkembangan = (id, data) => apiPatch(`/api/khos-perkembangan/${enc(id)}`, data)

export const STATUS_ABSENSI = ['Hadir', 'Izin', 'Sakit', 'Alpa']

export const METODE_PERTEMUAN = ['Offline', 'Online']

/** Sama dengan MONITORING_CONFIG (2G). */
export const BATAS_HARI_TANPA_PERTEMUAN = 30

export const MAKS_ANGGOTA_KELOMPOK = 12

/**
 * Alasan kelompok AKTIF perlu tindak lanjut (kriteria Monitoring 2G):
 * tanpa pertemuan 30 hari (dihitung dari pertemuan terakhir, atau
 * tanggal mulai bila belum ada), anggota > 12, Pemandu tidak
 * operasional, tanpa anggota.
 */
export function alasanTindakLanjut(k, today) {
  if (k.status !== 'Aktif') return []

  const alasan = []

  const hari = hariSejak(k.pertemuanTerakhir || k.tanggalMulai, today)

  if (hari !== null && hari > BATAS_HARI_TANPA_PERTEMUAN) {
    alasan.push(k.pertemuanTerakhir ? `Tanpa pertemuan ${hari} hari` : `Belum ada pertemuan sejak mulai (${hari} hari)`)
  }

  if (k.jumlahAnggota > MAKS_ANGGOTA_KELOMPOK) alasan.push(`Anggota ${k.jumlahAnggota} (maks. ${MAKS_ANGGOTA_KELOMPOK})`)

  if (k.jumlahAnggota === 0) alasan.push('Belum ada anggota')

  if (!k.pemandu?.operasional) alasan.push('Pemandu tidak operasional')

  return alasan
}

export function formatJenjang(jenjang) {
  return jenjang ? jenjang.replace(/^AB(\d)$/, 'AB $1') : '-'
}

export function formatTanggal(value, month = 'long') {
  if (!value) return '-'

  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month, year: 'numeric' }).format(new Date(`${value.slice(0, 10)}T00:00:00`))
}

export function hariSejak(tanggal, today) {
  if (!tanggal) return null

  return Math.round((new Date(`${today}T00:00:00Z`) - new Date(`${tanggal.slice(0, 10)}T00:00:00Z`)) / 86400000)
}
