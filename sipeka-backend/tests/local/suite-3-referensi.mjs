// SIPEKA 3 - Referensi (pilihan form & filter) - local integration test
import { fileURLToPath } from 'node:url'
import { getPlatformProxy } from 'wrangler'
import { handleKaderRoutes } from '../../src/routes/kader.js'
import { handleUserRoutes } from '../../src/routes/users.js'
import { handleReferensiRoutes } from '../../src/routes/referensi.js'

const STATE = process.argv[2]
const { env, dispose } = await getPlatformProxy({
  configPath: fileURLToPath(new URL('../../wrangler.jsonc', import.meta.url)),
  persist: { path: STATE + '/v3' },
})
const SA = { id: 'sipeka-superadmin-001', role: 'super_admin', is_active: 1, komisariat: null }

const rows = []
const check = (name, expected, actual) => {
  const ok = JSON.stringify(expected) === JSON.stringify(actual)
  rows.push({ Test: name, Expected: String(JSON.stringify(expected)), Actual: String(JSON.stringify(actual)), Result: ok ? 'PASS' : 'FAIL' })
}
async function call(user, path, method = 'GET', body) {
  const init = { method, headers: {} }
  if (body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(body) }
  for (const h of [handleUserRoutes, handleReferensiRoutes, handleKaderRoutes]) {
    const res = await h(new Request('https://sipeka.test' + path, init), env, user)
    if (res) return { status: res.status, data: await res.json() }
  }
  return { status: 404, data: null }
}

await call(SA, '/api/kader', 'POST', { nama: 'TEST-3-A', kampus: 'UNNES', komisariat: 'Fatahillah UNNES', level: 'Muda', statusPembinaan: 'Mentoring/Liqo' })
await call(SA, '/api/kader', 'POST', { nama: 'TEST-3-B', kampus: ' UNNES ', komisariat: 'KAMMI UPGRIS' })
const mut = (await call(SA, '/api/kader', 'POST', { nama: 'TEST-3-MUT', kampus: 'KAMPUS-MUTASI', komisariat: 'KOM-MUTASI' })).data.data
await call(SA, `/api/kader/${mut.id}/mutasi`, 'POST', { version: 1 }).catch(() => {})
await call(SA, '/api/users', 'POST', { namaAkun: 'kaderisasi-walisongo', email: 'w@test.invalid', role: 'member', komisariat: 'KAMMI Walisongo' })

const r = await call({ id: 'x', role: 'member', is_active: 1, komisariat: 'KAMMI UPGRIS' }, '/api/referensi')
const d = r.data.data
check('01 Member boleh membaca referensi', 200, r.status)
check('02 Kampus distinct & di-trim', ['UNNES'], d.kampus.filter((k) => k !== 'KAMPUS-MUTASI'))
check('03 Komisariat gabungan kader + akun', ['Fatahillah UNNES', 'KAMMI UPGRIS', 'KAMMI Walisongo'], d.komisariat.filter((k) => k !== 'KOM-MUTASI'))
check('04 Level & status pembinaan', [['Muda'], ['Mentoring/Liqo']], [d.level, d.statusPembinaan])
check('05 Enum status kader tanpa Mutasi', false, d.statusKader.includes('Mutasi'))
check('06 Tanpa user -> 401', 401, (await call(null, '/api/referensi')).status)
check('07 POST -> 405', 405, (await call(SA, '/api/referensi', 'POST', {})).status)

console.table(rows)
const pass = rows.filter((x) => x.Result === 'PASS').length
console.log(`\nRESULT: ${pass}/${rows.length} PASS`)
for (const x of rows.filter((y) => y.Result === 'FAIL')) console.log('FAIL:', x)
await dispose()
process.exit(pass === rows.length ? 0 : 1)
