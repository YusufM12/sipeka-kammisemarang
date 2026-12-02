import { apiGet, apiPatch, apiPost } from './client'

const base = '/api/pengajuan-mk'

const enc = encodeURIComponent

export const listPengajuan = (query) => apiGet(base, query)

export const getPengajuan = (id) => apiGet(`${base}/${enc(id)}`)

export const createPengajuan = (data) => apiPost(base, data)

export const updatePengajuan = (id, data) => apiPatch(`${base}/${enc(id)}`, data)

export const prosesPengajuan = (id, data) => apiPost(`${base}/${enc(id)}/proses`, data)

export const batalPengajuan = (id, data) => apiPost(`${base}/${enc(id)}/batal`, data)

export const selesaiPengajuan = (id, data) => apiPost(`${base}/${enc(id)}/selesai`, data)

export const STATUS_PENGAJUAN = {
  Diajukan: { label: 'Menunggu', cls: 'bg-amber-50 text-amber-700' },
  'Perlu Revisi': { label: 'Perlu Revisi', cls: 'bg-orange-50 text-orange-700' },
  Disetujui: { label: 'Disetujui / Terjadwal', cls: 'bg-green-50 text-green-700' },
  Ditolak: { label: 'Ditolak', cls: 'bg-red-50 text-red-700' },
  Dibatalkan: { label: 'Dibatalkan', cls: 'bg-gray-100 text-gray-500' },
  Selesai: { label: 'Selesai', cls: 'bg-[#075b34] text-white' },
}

export function todayWib() {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10)
}
