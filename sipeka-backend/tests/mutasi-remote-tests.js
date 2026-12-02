/**
 * SIPEKA - Tahap 2C Remote Integration Test (disesuaikan dengan mutasi.js final)
 * Sumber: drafts/mutasi-tests.js (ChatGPT). Perubahan: key snapshot camelCase, filter pemandu=true.
 *
 * Run only after code review and deployment.
 * Prefer an isolated staging database.
 *
 * Run in Browser Developer Console
 * from the authenticated SIPEKA API origin.
 *
 * This script creates persistent dummy records.
 * It does not automatically delete them.
 */

window.SipekaMutasiTests = (() => {
  const BASE = window.location.origin

  const RUN_ID = crypto.randomUUID().slice(0, 8)
  const PREFIX = `TEST-2C-${RUN_ID}`

  const results = []
  const createdIds = []

  async function api(path, method = 'GET', body) {
    const options = {
      method,
      credentials: 'same-origin',
      headers: {},
    }

    if (body !== undefined) {
      options.headers['Content-Type'] = 'application/json'

      options.body = JSON.stringify(body)
    }

    const response = await fetch(`${BASE}${path}`, options)

    let data

    try {
      data = await response.json()
    } catch {
      data = null
    }

    return {
      status: response.status,
      data,
    }
  }

  function check(name, expected, actual) {
    const passed = JSON.stringify(expected) === JSON.stringify(actual)

    results.push({
      Test: name,
      Expected: expected,
      Actual: actual,
      Result: passed ? 'PASS' : 'FAIL',
    })

    return passed
  }

  function assert(name, expected, actual) {
    if (!check(name, expected, actual)) {
      throw new Error(`Test failed: ${name}`)
    }
  }

  function unwrap(response) {
    return response.data?.data || response.data
  }

  async function createKader(suffix, extra = {}) {
    const response = await api('/api/kader', 'POST', {
      nama: `${PREFIX}-${suffix}`,
      statusKader: 'Aktif',
      jenjang: 'AB2',
      peran: {
        pemandu: false,
        instruktur: false,
      },
      ...extra,
    })

    const data = unwrap(response)

    if (data?.id) {
      createdIds.push(data.id)
    }

    assert(`Create ${suffix}`, 201, response.status)

    if (!data?.id || !Number.isInteger(data.version)) {
      throw new Error('Unexpected Kader response contract')
    }

    return data
  }

  async function getKader(id) {
    const response = await api(`/api/kader/${id}`)

    assert('Read Kader detail', 200, response.status)

    return unwrap(response)
  }

  async function mutate(id, version) {
    return api(`/api/kader/${id}/mutasi`, 'POST', { version })
  }

  async function restore(id, version) {
    return api(`/api/arsip-mutasi/${id}/restore`, 'POST', { version })
  }

  async function testOrdinaryKader() {
    const kader = await createKader('ORDINARY', {
      statusKader: 'Kurang Aktif',
    })

    const id = kader.id
    const version = kader.version

    let response

    response = await mutate(id, 0)
    check('Reject invalid version', 400, response.status)

    response = await mutate(id, version + 1)
    check('Reject stale version', 409, response.status)

    response = await api(`/api/kader/${id}/mutasi`, 'POST', { version, statusKader: 'Aktif' })

    check('Reject extra field', 400, response.status)

    response = await api(`/api/kader/${id}/mutasi`, 'GET')

    check('Reject incorrect method', 405, response.status)

    response = await mutate(id, version)

    assert('Mutasi success', 200, response.status)

    check('Mutasi increases version', version + 1, unwrap(response)?.version)

    response = await mutate(id, version + 1)

    check('Reject duplicate Mutasi', 409, response.status)

    response = await api(`/api/arsip-mutasi/${id}`)

    assert('Read archive', 200, response.status)

    const archive = unwrap(response)

    check('Snapshot preserves ID', id, archive?.snapshot?.kader?.id)

    check(
      'Snapshot preserves previous status',
      'Kurang Aktif',
      archive?.snapshot?.kader?.statusKader,
    )

    response = await api(`/api/kader?search=${encodeURIComponent(PREFIX + '-ORDINARY')}`)

    assert('Read operational list', 200, response.status)

    check(
      'Mutasi excluded from operational list',
      false,
      (response.data?.data || []).some((item) => item.id === id),
    )

    response = await restore(id, version)

    check('Reject stale restore', 409, response.status)

    response = await restore(id, version + 1)

    assert('Restore success', 200, response.status)

    check('Restore increases version', version + 2, unwrap(response)?.version)

    const restored = await getKader(id)

    check('Restore preserves ID', id, restored.id)

    check('Restore previous status', 'Kurang Aktif', restored.statusKader)

    response = await api(`/api/arsip-mutasi/${id}`)

    check('Active archive removed after restore', 404, response.status)

    response = await restore(id, version + 2)

    check('Reject duplicate restore', 404, response.status)
  }

  async function testPemandu() {
    const pemandu = await createKader('PEMANDU', {
      jenjang: 'AB3',
      peran: {
        pemandu: true,
        instruktur: false,
      },
    })

    const mentee = await createKader('MENTEE', {
      jenjang: 'AB1',
      pemanduId: pemandu.id,
    })

    let response

    response = await api(`/api/pemandu/${pemandu.id}/profil`, 'PATCH', {
      version: 0,
      kesibukan: 'TEST-2C PROFILE',
      catatan: 'Dummy profile for mutation testing',
    })

    assert('Create Pemandu profile', true, [200, 201].includes(response.status))

    response = await api(`/api/pemandu/${pemandu.id}`)

    assert('Pemandu visible before Mutasi', 200, response.status)

    const current = await getKader(pemandu.id)

    response = await mutate(pemandu.id, current.version)

    assert('Mutasi Pemandu', 200, response.status)

    const archiveVersion = unwrap(response).version

    response = await api(`/api/pemandu/${pemandu.id}`)

    check('Mutasi Pemandu excluded', 404, response.status)

    response = await api(`/api/arsip-mutasi/${pemandu.id}`)

    assert('Read Pemandu archive', 200, response.status)

    const snapshot = unwrap(response)?.snapshot

    check('Snapshot retains Pemandu flag', 1, snapshot?.kader?.isPemandu)

    check('Snapshot retains profile', 'TEST-2C PROFILE', snapshot?.profilPemandu?.kesibukan)

    check(
      'Snapshot contains mentee',
      true,
      (snapshot?.mentee || []).some((item) => item.id === mentee.id),
    )

    const currentMentee = await getKader(mentee.id)

    check('Mentee relation preserved', pemandu.id, currentMentee.pemanduId)

    // Cross-module regression:
    // unrelated edits should not fail solely because
    // the previous Pemandu is now archived.

    response = await api(`/api/kader/${mentee.id}`, 'PATCH', {
      version: currentMentee.version,
      nama: `${PREFIX}-MENTEE-EDITED`,
    })

    check('Edit mentee with archived Pemandu', 200, response.status)

    response = await restore(pemandu.id, archiveVersion)

    assert('Restore Pemandu', 200, response.status)

    response = await api(`/api/pemandu/${pemandu.id}`)

    check('Pemandu visible after restore', 200, response.status)

    const restored = await getKader(pemandu.id)

    check('Pemandu role preserved', true, restored.peran?.pemandu)

    const restoredMentee = await getKader(mentee.id)

    check('Mentee relation still preserved', pemandu.id, restoredMentee.pemanduId)
  }

  async function testConcurrency() {
    const kader = await createKader('CONCURRENCY')

    const mutations = await Promise.all([
      mutate(kader.id, kader.version),
      mutate(kader.id, kader.version),
    ])

    check('Concurrent Mutasi', [200, 409], mutations.map((item) => item.status).sort())

    const archive = await api(`/api/arsip-mutasi/${kader.id}`)

    assert('Archive exists after concurrent Mutasi', 200, archive.status)

    const version = unwrap(archive).version

    const restores = await Promise.all([restore(kader.id, version), restore(kader.id, version)])

    const statuses = restores.map((item) => item.status).sort()

    check(
      'Concurrent restore has one success',
      true,
      JSON.stringify(statuses) === JSON.stringify([200, 409]) ||
        JSON.stringify(statuses) === JSON.stringify([200, 404]),
    )
  }

  async function testFilters() {
    const ids = []

    for (let i = 0; i < 3; i++) {
      const kader = await createKader(`FILTER-${i}`, {
        komisariat: `${PREFIX}-KOMISARIAT`,
        jenjang: i === 0 ? 'AB1' : 'AB2',
        peran: {
          pemandu: i === 2,
          instruktur: false,
        },
      })

      const response = await mutate(kader.id, kader.version)

      assert(`Archive filter dummy ${i}`, 200, response.status)

      ids.push({
        id: kader.id,
        version: unwrap(response).version,
      })
    }

    const search = encodeURIComponent(`${PREFIX}-FILTER`)

    let response = await api(`/api/arsip-mutasi?search=${search}`)

    check('Search archive', 3, response.data?.pagination?.total)

    response = await api(`/api/arsip-mutasi?search=${search}&jenjang=AB2`)

    check('Filter jenjang', 2, response.data?.pagination?.total)

    response = await api(`/api/arsip-mutasi?search=${search}&pemandu=true`)

    check('Filter Pemandu', 1, response.data?.pagination?.total)

    const komisariat = encodeURIComponent(`${PREFIX}-KOMISARIAT`)

    response = await api(`/api/arsip-mutasi?komisariat=${komisariat}`)

    check('Filter komisariat', 3, response.data?.pagination?.total)

    response = await api(`/api/arsip-mutasi?search=${search}&limit=2&page=1`)

    check('Pagination page 1', 2, response.data?.data?.length)

    response = await api(`/api/arsip-mutasi?search=${search}&limit=2&page=2`)

    check('Pagination page 2', 1, response.data?.data?.length)

    for (const item of ids) {
      response = await restore(item.id, item.version)

      check(`Restore filter dummy ${item.id}`, 200, response.status)
    }
  }

  // Regresi temuan remote 2C: concurrent restore -> 500.
  // 3 putaran x (5 Mutasi + 5 Restore bersamaan).
  async function stress(rounds = 3, parallel = 5) {
    results.length = 0

    const statuses = []

    for (let round = 0; round < rounds; round++) {
      const kader = await createKader(`STRESS-${round}`)

      const mutations = await Promise.all(
        Array.from({ length: parallel }, () => mutate(kader.id, kader.version)),
      )

      const restores = await Promise.all(
        Array.from({ length: parallel }, () => restore(kader.id, kader.version + 1)),
      )

      statuses.push(...mutations.map((r) => r.status), ...restores.map((r) => r.status))

      check(
        `Stress ${round}: tepat satu Mutasi & satu Restore sukses`,
        [1, 1],
        [
          mutations.filter((r) => r.status === 200).length,
          restores.filter((r) => r.status === 200).length,
        ],
      )
    }

    check('Stress: tidak ada respons 5xx', 0, statuses.filter((s) => s >= 500).length)

    return report()
  }

  async function testMember(id, version) {
    const me = await api('/api/me')

    assert('Current role is Member', 'member', unwrap(me)?.role)

    const cases = [
      ['/api/arsip-mutasi', 'GET'],
      [`/api/arsip-mutasi/${id}`, 'GET'],
      [`/api/kader/${id}/mutasi`, 'POST', { version }],
      [`/api/arsip-mutasi/${id}/restore`, 'POST', { version }],
    ]

    for (const [path, method, body] of cases) {
      const response = await api(path, method, body)

      check(`Member ${method} ${path}`, 403, response.status)
    }

    return report()
  }

  function report() {
    console.table(results)

    const passed = results.filter((item) => item.Result === 'PASS').length

    console.log(`Result: ${passed}/${results.length} PASS`)

    console.log('Test prefix:', PREFIX)
    console.log('Created dummy IDs:', createdIds)

    return {
      passed,
      total: results.length,
      prefix: PREFIX,
      createdIds: [...createdIds],
      results: [...results],
    }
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

    const me = await api('/api/me')
    const role = unwrap(me)?.role

    if (!['super_admin', 'admin'].includes(role)) {
      throw new Error('Run this test as Super Admin or Admin.')
    }

    const suites = [testOrdinaryKader, testPemandu, testConcurrency, testFilters]

    for (const suite of suites) {
      try {
        await suite()
      } catch (error) {
        check(`${suite.name} execution`, 'Completed', error.message)

        console.error(error)
      }
    }

    return report()
  }

  return {
    run,
    stress,
    report,
    testMember,
    createdIds,
    prefix: PREFIX,
  }
})()

// Manual execution after deployment approval:
//
// await SipekaMutasiTests.run()
// await SipekaMutasiTests.stress()
//
// For Member RBAC testing:
//
// await SipekaMutasiTests.testMember(
//   'EXISTING_DUMMY_KADER_ID',
//   1
// )
