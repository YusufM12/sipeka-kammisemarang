import { apiGet, apiPatch } from './client'

export const getPemandu = (id) => apiGet(`/api/pemandu/${encodeURIComponent(id)}`)

export const listMentee = (id, query) => apiGet(`/api/pemandu/${encodeURIComponent(id)}/mentee`, query)

export const updateProfilPemandu = (id, data) => apiPatch(`/api/pemandu/${encodeURIComponent(id)}/profil`, data)

export const listKelompokKhos = (query) => apiGet('/api/khos', query)

export const listMateriMk = () => apiGet('/api/materi-mk', { aktif: 'true' })

/** Mengambil seluruh halaman sebuah endpoint berpaginasi (maks. 20 halaman x 100). */
export async function fetchAll(path, query = {}) {
  const items = []

  for (let page = 1; page <= 20; page++) {
    const result = await apiGet(path, { ...query, page, limit: 100 })

    items.push(...result.data)

    if (page >= (result.pagination?.totalPages || 1)) break
  }

  return items
}
