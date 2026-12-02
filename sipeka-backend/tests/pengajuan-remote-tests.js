/**
 * SIPEKA - Tahap 2E Remote Integration Test (Pengajuan MK Klasikal)
 *
 * Jalankan di Browser Developer Console dari origin API
 * sebagai Super Admin, SETELAH migration 0004 + 0005
 * diterapkan dan Worker dideploy.
 *
 * Membuat kader dummy (TEST-2E-...) dan pengajuan dummy
 * (komisariat "TEST-2E-<run>"). Pengajuan tidak dapat
 * dihapus (desain); pengajuan dummy yang masih terbuka
 * dibatalkan di akhir test.
 *
 * Hak akses Member (visibilitas per komisariat) diuji di
 * lokal; di remote butuh login akun Member sungguhan.
 *
 * await SipekaPengajuanTests.run()
 */

window.SipekaPengajuanTests = (() => {
  const BASE = window.location.origin
  const RUN = crypto.randomUUID().slice(0, 6)
  const KOM = `TEST-2E-${RUN}`
  const results = []
  const created = []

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

  async function kader(suffix, extra = {}) {
    const r = await api('/api/kader', 'POST', { nama: `TEST-2E-${RUN}-${suffix}`, statusKader: 'Aktif', jenjang: 'AB2', ...extra })
    if (r.status !== 201) throw new Error(`Gagal membuat kader ${suffix}: ${r.status}`)
    return r.data.data
  }

  async function create(extra = {}) {
    const r = await api('/api/pengajuan-mk', 'POST', {
      komisariat: KOM,
      namaKegiatan: `TEST-2E-${RUN} MK Klasikal`,
      materi: 'Syahadatain',
      tanggal: '2026-11-20',
      waktu: '09:00',
      tempat: 'Sekretariat',
      ...extra,
    })
    if (r.status === 201) created.push(r.data.data.id)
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
    if (!['super_admin', 'admin'].includes(me?.role)) throw new Error('Jalankan sebagai Super Admin atau Admin.')

    const P = await kader('PEMANDU', { jenjang: 'AB3', peran: { pemandu: true, instruktur: false } })
    const NONP = await kader('BUKAN-PEMANDU')
    const A = await kader('PESERTA-A', { jenjang: 'AB1' })
    const B = await kader('PESERTA-B', { jenjang: 'AB1' })

    // ---- Create
    let r = await create({ pemateriKaderId: P.id, pesertaIds: [A.id, B.id] })
    check('01 Buat pengajuan -> 201', [201, 'Diajukan', 2], [r.status, r.data?.data?.status, r.data?.data?.peserta?.length])
    const p1 = r.data?.data
    check('02 Kode MK-YYYY-XXXXXX', true, /^MK-2026-[0-9A-F]{6}$/.test(p1?.kode || ''))
    check('03 Admin tanpa komisariat -> 400', 400, (await api('/api/pengajuan-mk', 'POST', { namaKegiatan: 'X', materi: 'X', tanggal: '2026-12-01' })).status)
    check('04 Pemateri bukan Pemandu -> 400', 400, (await create({ pemateriKaderId: NONP.id })).status)
    check('05 Tanggal invalid -> 400', 400, (await create({ tanggal: '2026-02-30' })).status)
    r = await create({ pemateriUsulan: 'TEST Pembicara Luar' })
    check('06 Usulan pemateri -> 201', [201, 'usulan'], [r.status, r.data?.data?.pemateri?.tipe])
    const p2 = r.data?.data

    // ---- Update & proses
    check('07 Version basi -> 409', 409, (await api(`/api/pengajuan-mk/${p1.id}`, 'PATCH', { version: 2, materi: 'X' })).status)
    r = await api(`/api/pengajuan-mk/${p1.id}`, 'PATCH', { version: 1, materi: "Ma'rifatullah" })
    check('08 Edit -> 200, version 2', [200, 2], [r.status, r.data?.data?.version])
    check('09 Perlu Revisi tanpa catatan -> 400', 400, (await api(`/api/pengajuan-mk/${p1.id}/proses`, 'POST', { version: 2, keputusan: 'Perlu Revisi' })).status)
    const par = await Promise.all(Array.from({ length: 5 }, () => api(`/api/pengajuan-mk/${p1.id}/proses`, 'POST', { version: 2, keputusan: 'Disetujui' })))
    check('10 5 proses paralel: tepat satu 200, tanpa 5xx', [1, 0], [par.filter((x) => x.status === 200).length, par.filter((x) => x.status >= 500).length])

    // ---- Selesai
    check('11 hadirIds bukan peserta -> 400', 400, (await api(`/api/pengajuan-mk/${p1.id}/selesai`, 'POST', { version: 3, hadirIds: [NONP.id] })).status)
    r = await api(`/api/pengajuan-mk/${p1.id}/selesai`, 'POST', { version: 3, hadirIds: [A.id] })
    check('12 Selesai -> 200, hadir 1, absen mencakup seluruh AB1', [200, 'Selesai', 1, true], [r.status, r.data?.data?.status, r.data?.data?.jumlahHadir, r.data?.data?.jumlahPeserta >= 2])
    check('13 Edit setelah Selesai -> 409', 409, (await api(`/api/pengajuan-mk/${p1.id}`, 'PATCH', { version: 4, materi: 'X' })).status)

    // ---- Ditolak & batal
    r = await api(`/api/pengajuan-mk/${p2.id}/proses`, 'POST', { version: 1, keputusan: 'Ditolak', catatan: 'TEST ditolak' })
    check('14 Ditolak -> 200', [200, 'Ditolak'], [r.status, r.data?.data?.status])
    const p3 = (await create({ pemateriKaderId: P.id })).data?.data
    check('15 Batal tanpa alasan -> 400', 400, (await api(`/api/pengajuan-mk/${p3.id}/batal`, 'POST', { version: 1 })).status)
    r = await api(`/api/pengajuan-mk/${p3.id}/batal`, 'POST', { version: 1, alasan: 'TEST batal' })
    check('16 Batal -> 200', [200, 'Dibatalkan'], [r.status, r.data?.data?.status])

    // ---- List
    r = await api(`/api/pengajuan-mk?komisariat=${encodeURIComponent(KOM)}`)
    check('17 Filter komisariat (3 pengajuan)', 3, r.data?.pagination?.total)
    check('18 Filter status=Selesai', 1, (await api(`/api/pengajuan-mk?komisariat=${encodeURIComponent(KOM)}&status=Selesai`)).data?.pagination?.total)
    check('19 GET /proses -> 405', 405, (await api(`/api/pengajuan-mk/${p1.id}/proses`)).status)

    // ---- Bersih-bersih
    for (const id of created) {
      const d = (await api(`/api/pengajuan-mk/${id}`)).data?.data
      if (d && ['Diajukan', 'Perlu Revisi', 'Disetujui'].includes(d.status)) {
        await api(`/api/pengajuan-mk/${id}/batal`, 'POST', { version: d.version, alasan: 'Pembersihan data uji' })
      }
    }

    console.table(results)
    const passed = results.filter((x) => x.Result === 'PASS').length
    console.log(`Result: ${passed}/${results.length} PASS`)
    console.log('Komisariat uji:', KOM, 'Pengajuan:', created)
    return { passed, total: results.length, komisariat: KOM }
  }

  return { run }
})()
