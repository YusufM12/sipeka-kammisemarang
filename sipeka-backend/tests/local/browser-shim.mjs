// Runs a browser test script locally by shimming window + fetch onto the real route handlers.
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { getPlatformProxy } from 'wrangler'
import { handleKaderRoutes } from '../../src/routes/kader.js'
import { handlePemanduRoutes } from '../../src/routes/pemandu.js'
import { handleMutasiRoutes } from '../../src/routes/mutasi.js'
import { handleUserRoutes } from '../../src/routes/users.js'
import { handlePengajuanRoutes } from '../../src/routes/pengajuan.js'
import { handleKhosRoutes } from '../../src/routes/khos.js'

const [, , STATE, SCRIPT, GLOBAL] = process.argv
const { env, dispose } = await getPlatformProxy({
  configPath: fileURLToPath(new URL('../../wrangler.jsonc', import.meta.url)),
  persist: { path: STATE + '/v3' },
})
const ORIGIN = 'https://sipeka.test'
const SA = await env.DB.prepare("SELECT id, nama_akun, jabatan, komisariat, kader_id, email, role, is_active FROM users WHERE id='sipeka-superadmin-001'").first()

globalThis.window = { location: { origin: ORIGIN }, SIPEKA_UJI_LOKAL: true }
globalThis.fetch = async (url, init = {}) => {
  const req = () => new Request(url, init)
  const path = new URL(url).pathname
  let res
  if (path === '/api/me') {
    res = Response.json({ id: SA.id, namaAkun: SA.nama_akun, jabatan: SA.jabatan, komisariat: SA.komisariat, email: SA.email, role: SA.role })
  } else {
    res =
      (await handleMutasiRoutes(req(), env, SA)) ||
      (await handleUserRoutes(req(), env, SA)) ||
      (await handlePengajuanRoutes(req(), env, SA)) ||
      (await handleKhosRoutes(req(), env, SA)) ||
      (await handleKaderRoutes(req(), env, SA)) ||
      (await handlePemanduRoutes(req(), env, SA)) ||
      Response.json({ error: 'Not Found' }, { status: 404 })
  }
  return res
}
console.table = (rows) => { for (const r of rows) if (r.Result !== 'PASS') console.log('FAIL ROW:', r) }

;(0, eval)(readFileSync(SCRIPT, 'utf8'))
const out = await window[GLOBAL].run()
console.log('RESULT', out.passed + '/' + out.total)
await dispose()
process.exit(out.passed === out.total ? 0 : 1)
