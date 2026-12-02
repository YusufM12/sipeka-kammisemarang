/**
 * SIPEKA - API client terpusat.
 *
 * Frontend dan API berada di origin yang sama (satu Worker),
 * sehingga cookie sesi login SIPEKA ikut terkirim otomatis
 * dan tidak perlu CORS.
 */

export class ApiError extends Error {
  constructor(status, message, data = null) {
    super(message)

    this.name = 'ApiError'

    this.status = status

    this.data = data
  }

  get isConflict() {
    return this.status === 409
  }

  get isNotFound() {
    return this.status === 404
  }

  get isForbidden() {
    return this.status === 403
  }

  get isSessionExpired() {
    return this.status === 401
  }
}

const DEFAULT_MESSAGES = {
  400: 'Data yang dikirim tidak valid.',
  401: 'Sesi login berakhir. Silakan login kembali.',
  403: 'Anda tidak memiliki izin untuk tindakan ini.',
  404: 'Data tidak ditemukan.',
  405: 'Tindakan tidak tersedia.',
  409: 'Data telah diubah oleh pengguna lain. Muat ulang lalu coba lagi.',
  413: 'Data yang dikirim terlalu besar.',
  415: 'Format data tidak didukung.',
  429: 'Terlalu banyak percobaan. Coba lagi nanti.',
  500: 'Terjadi kesalahan pada server. Coba lagi beberapa saat.',
  503: 'Layanan sedang tidak tersedia.',
}

function buildUrl(path, query) {
  if (!query) return path

  const params = new URLSearchParams()

  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue

    params.set(key, String(value))
  }

  const qs = params.toString()

  return qs ? `${path}?${qs}` : path
}

/**
 * @param {string} path  contoh: '/api/kader'
 * @param {{ method?: string, body?: unknown, query?: Record<string, unknown> }} options
 */
export async function api(path, { method = 'GET', body, query } = {}) {
  const init = {
    method,
    credentials: 'same-origin',
    // Sesi Access yang kedaluwarsa menghasilkan redirect ke halaman
    // login; jangan diikuti diam-diam, tetapi laporkan sebagai 401.
    redirect: 'manual',
    headers: { Accept: 'application/json' },
  }

  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json'

    init.body = JSON.stringify(body)
  }

  let response

  try {
    response = await fetch(buildUrl(path, query), init)
  } catch {
    throw new ApiError(0, 'Tidak dapat terhubung ke server. Periksa koneksi internet.')
  }

  if (response.type === 'opaqueredirect' || response.status === 0) {
    throw new ApiError(401, DEFAULT_MESSAGES[401], { sessionExpired: true })
  }

  const data = await response.json().catch(() => null)

  if (!response.ok) {
    // Sesi berakhir di tengah pemakaian -> kembali ke halaman login.
    if (response.status === 401 && !['/api/me', '/api/auth/login', '/api/auth/logout'].includes(path)) {
      const redirect = encodeURIComponent(window.location.pathname + window.location.search)

      window.location.assign(`/login?redirect=${redirect}&sesi=berakhir`)
    }

    throw new ApiError(response.status, data?.message || DEFAULT_MESSAGES[response.status] || 'Permintaan gagal.', data)
  }

  return data
}

export const apiGet = (path, query) => api(path, { query })

export const apiPost = (path, body) => api(path, { method: 'POST', body })

export const apiPatch = (path, body) => api(path, { method: 'PATCH', body })
