import { apiGet, apiPatch, apiPost } from './client'

export const listKader = (query) => apiGet('/api/kader', query)

export const getKader = (id) => apiGet(`/api/kader/${encodeURIComponent(id)}`)

export const createKader = (data) => apiPost('/api/kader', data)

export const updateKader = (id, data) => apiPatch(`/api/kader/${encodeURIComponent(id)}`, data)

export const mutasiKader = (id, version) => apiPost(`/api/kader/${encodeURIComponent(id)}/mutasi`, { version })

export const getRiwayatMk = (id) => apiGet(`/api/kader/${encodeURIComponent(id)}/riwayat-mk`)

export const listPemanduOptions = (search = '') => apiGet('/api/pemandu', { search, limit: 100 })

export const getReferensi = () => apiGet('/api/referensi')

/** Jumlah kader (operasional) untuk filter tertentu, tanpa memuat datanya. */
export async function countKader(query = {}) {
  const result = await listKader({ ...query, limit: 1, page: 1 })

  return result.pagination?.total ?? 0
}
