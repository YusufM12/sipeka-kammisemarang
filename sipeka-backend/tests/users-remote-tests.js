/**
 * SIPEKA - Tahap 2D Remote Integration Test (Manajemen Pengguna)
 * Model: akun = email kelembagaan + role (tidak terhubung ke kader).
 * Akun Member wajib memiliki komisariat (Tahap 2E).
 *
 * Jalankan di Browser Developer Console dari origin API
 * yang sudah login sebagai Super Admin, SETELAH migration
 * 0004 diterapkan dan Worker dideploy.
 *
 * Catatan data:
 * - Membuat akun dummy (nama akun test-2d-..., email
 *   @test.invalid sehingga tidak mungkin dipakai login).
 * - Akun tidak dapat dihapus (desain). Semua akun dummy
 *   DINONAKTIFKAN di akhir test.
 * - Akun Super Admin Anda tidak diubah. Uji proteksi diri
 *   ditolak sebelum ada penulisan.
 *
 * await SipekaUserTests.run()
 */

window.SipekaUserTests = (() => {
  const BASE = window.location.origin
  const RUN = crypto.randomUUID().slice(0, 6)
  const P = `test-2d-${RUN}`
  const results = []
  const createdUsers = []

  async function api(path, method = 'GET', body) {
    const options = { method, credentials: 'same-origin', headers: {} }
    if (body !== undefined) {
      options.headers['Content-Type'] = 'application/json'
      options.body = JSON.stringify(body)
    }
    const response = await fetch(`${BASE}${path}`, options)
    let data = null
    try { data = await response.json() } catch {}
    return { status: response.status, data }
  }

  function check(name, expected, actual) {
    const passed = JSON.stringify(expected) === JSON.stringify(actual)
    results.push({ Test: name, Expected: JSON.stringify(expected), Actual: JSON.stringify(actual), Result: passed ? 'PASS' : 'FAIL' })
    return passed
  }

  async function createUser(suffix, body) {
    const r = await api('/api/users', 'POST', { namaAkun: `${P}-${suffix}`, email: `${P}-${suffix}@test.invalid`, ...body })
    if (r.status === 201) createdUsers.push(r.data.data.id)
    return r
  }

  async function run() {
    // Pengaman (Tahap 4): sejak peralihan, aplikasi online memakai database
    // PRODUKSI berisi data kader asli. Skrip ini membuat data uji yang tidak
    // dapat dihapus, sehingga hanya boleh dijalankan oleh runner lokal
    // (tests/local/browser-shim.mjs), yang menyetel penanda di bawah.
    if (window.SIPEKA_UJI_LOKAL !== true) {
      throw new Error('Ditolak: skrip uji ini membuat data uji permanen dan tidak boleh dijalankan pada SIPEKA online (database produksi). Gunakan "npm test".')
    }
    results.length = 0

    const me = (await api('/api/me')).data
    if (me?.role !== 'super_admin') throw new Error('Jalankan sebagai Super Admin.')
    check('00 /api/me memuat namaAkun, jabatan, komisariat', true, 'namaAkun' in me && 'jabatan' in me && 'komisariat' in me)

    // ---- Create & validasi
    let r = await createUser('ketumda', { role: 'admin', jabatan: 'TEST Ketua Umum Daerah' })
    check('01 Buat akun admin -> 201', 201, r.status)
    const admin = r.data?.data
    check('02 Format: namaAkun, version 1, aktif', [`${P}-ketumda`, 1, true], [admin?.namaAkun, admin?.version, admin?.isActive])
    check('03a Member tanpa komisariat -> 400', 400, (await api('/api/users', 'POST', { namaAkun: `${P}-nokom`, email: `${P}-nokom@test.invalid`, role: 'member' })).status)
    r = await createUser('kaderisasi', { role: 'member', komisariat: `TEST-2D-${RUN}` })
    check('03 Buat akun member (komisariat, tanpa jabatan) -> 201', [201, null, `TEST-2D-${RUN}`], [r.status, r.data?.data?.jabatan, r.data?.data?.komisariat])
    const member = r.data?.data
    check('04 Nama akun duplikat -> 409', 409, (await api('/api/users', 'POST', { namaAkun: `${P}-ketumda`, email: `${P}-dup@test.invalid`, role: 'admin' })).status)
    check('05 Email duplikat beda huruf -> 409', 409, (await api('/api/users', 'POST', { namaAkun: `${P}-dup2`, email: `${P}-KETUMDA@TEST.INVALID`, role: 'admin' })).status)
    check('06 Role viewer -> 400', 400, (await api('/api/users', 'POST', { namaAkun: `${P}-v`, email: `${P}-v@test.invalid`, role: 'viewer' })).status)
    check('07 Nama akun invalid -> 400', 400, (await api('/api/users', 'POST', { namaAkun: 'Bukan Valid!', email: `${P}-n@test.invalid`, role: 'admin' })).status)
    check('08 Field kaderId ditolak -> 400', 400, (await api('/api/users', 'POST', { namaAkun: `${P}-k`, email: `${P}-k@test.invalid`, role: 'member', kaderId: 'x' })).status)
    check('09 DELETE -> 405', 405, (await api(`/api/users/${admin.id}`, 'DELETE')).status)

    // ---- Update
    r = await api(`/api/users/${member.id}`, 'PATCH', { version: 1, email: `${P}-kaderisasi-2027@test.invalid`, jabatan: 'TEST Kadept' })
    check('10 Ganti email + jabatan -> 200, version 2', [200, 2], [r.status, r.data?.data?.version])
    check('11 Version basi -> 409', 409, (await api(`/api/users/${member.id}`, 'PATCH', { version: 1, jabatan: 'X' })).status)
    check('12 Ubah namaAkun -> 400', 400, (await api(`/api/users/${member.id}`, 'PATCH', { version: 2, namaAkun: 'x' })).status)
    const par = await Promise.all(Array.from({ length: 5 }, (_, i) => api(`/api/users/${member.id}`, 'PATCH', { version: 2, jabatan: `Paralel ${i}` })))
    check('13 5 PATCH paralel: tepat satu 200, tanpa 5xx', [1, 0], [par.filter((x) => x.status === 200).length, par.filter((x) => x.status >= 500).length])

    // ---- Proteksi diri (tidak menulis apa pun)
    const self = (await api(`/api/users/${me.id}`)).data.data
    check('14 Ubah role sendiri -> 403', 403, (await api(`/api/users/${me.id}`, 'PATCH', { version: self.version, role: 'admin' })).status)
    check('15 Nonaktifkan diri -> 403', 403, (await api(`/api/users/${me.id}`, 'PATCH', { version: self.version, isActive: false })).status)
    check('16 Ubah email sendiri -> 403', 403, (await api(`/api/users/${me.id}`, 'PATCH', { version: self.version, email: 'x@test.invalid' })).status)
    check('17 Akun Anda tidak berubah', [self.version, 'super_admin', true], await api(`/api/users/${me.id}`).then((x) => [x.data.data.version, x.data.data.role, x.data.data.isActive]))

    // ---- List
    check('18 Search akun dummy', 2, (await api(`/api/users?search=${encodeURIComponent(P)}`)).data?.pagination?.total)
    check('19 Filter role=member', true, (await api('/api/users?role=member')).data.data.every((u) => u.role === 'member'))
    check('20 Filter role invalid -> 400', 400, (await api('/api/users?role=viewer')).status)

    // ---- Bersih-bersih: nonaktifkan akun dummy
    for (const id of createdUsers) {
      const u = (await api(`/api/users/${id}`)).data.data
      check(`99 Nonaktifkan dummy ${u.namaAkun}`, 200, (await api(`/api/users/${id}`, 'PATCH', { version: u.version, isActive: false })).status)
    }

    console.table(results)
    const passed = results.filter((x) => x.Result === 'PASS').length
    console.log(`Result: ${passed}/${results.length} PASS`)
    console.log('Prefix:', P, 'Akun dummy (nonaktif):', createdUsers)
    return { passed, total: results.length, prefix: P }
  }

  return { run }
})()
