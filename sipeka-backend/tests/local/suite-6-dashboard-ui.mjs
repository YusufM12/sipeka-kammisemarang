// SIPEKA - Tahap 3 Dashboard & Monitoring frontend: kontrak UI <-> API
// Memastikan setiap field/parameter yang dibaca DashboardView, MonitoringView
// dan KomisariatScope tersedia, lewat Worker utuh dengan login sesi.
import { fileURLToPath } from 'node:url'
import { getPlatformProxy } from 'wrangler'
import worker from '../../src/index.js'

const STATE = process.argv[2]
const { env, dispose } = await getPlatformProxy({
  configPath: fileURLToPath(new URL('../../wrangler.jsonc', import.meta.url)),
  persist: { path: STATE + '/v3' },
})
const DB = env.DB
const ORIGIN = 'https://sipeka.test'
const KOM1 = 'Fatahillah UNNES'
const KOM2 = 'KAMMI UPGRIS'
const today = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10)
const addDays = (n) => new Date(Date.now() + 7 * 3600 * 1000 + n * 86400000).toISOString().slice(0, 10)

const rows = []
const check = (name, expected, actual) => {
  const ok = JSON.stringify(expected) === JSON.stringify(actual)
  rows.push({ Test: name, Expected: String(JSON.stringify(expected)), Actual: String(JSON.stringify(actual)), Result: ok ? 'PASS' : 'FAIL' })
}
const has = (obj, path) => path.split('.').every((k) => obj && typeof obj === 'object' && k in obj && ((obj = obj[k]), true))

function client() {
  let cookie = ''
  return {
    async req(path, method = 'GET', body) {
      const headers = { Origin: ORIGIN }
      if (cookie) headers.Cookie = cookie
      if (body !== undefined) headers['Content-Type'] = 'application/json'
      const res = await worker.fetch(new Request(ORIGIN + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env, {})
      const setCookie = res.headers.get('Set-Cookie')
      if (setCookie) cookie = /Max-Age=0/.test(setCookie) ? '' : setCookie.split(';')[0]
      let data = null
      try { data = await res.json() } catch { data = null }
      return { status: res.status, data }
    },
  }
}

// ---------- Setup ----------
{
  const { hashPassword } = await import('../../src/auth.js')
  await DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(await hashPassword('SuperAdmin-2026', 15000), 'sipeka-superadmin-001').run()
}
const sa = client()
await sa.req('/api/auth/login', 'POST', { email: 'sa@test.invalid', password: 'SuperAdmin-2026' })

async function member(namaAkun, komisariat) {
  const email = `${namaAkun.toLowerCase().replace(/\s+/g, '')}@test.invalid`
  await sa.req('/api/users', 'POST', { namaAkun, email, role: 'member', komisariat, password: 'Sementara-123' })
  const c = client()
  await c.req('/api/auth/login', 'POST', { email, password: 'Sementara-123' })
  await c.req('/api/auth/password', 'POST', { passwordLama: 'Sementara-123', passwordBaru: 'Member-Baru-2026' })
  await c.req('/api/auth/login', 'POST', { email, password: 'Member-Baru-2026' })
  return c
}
const m1 = await member('Kaderisasi Fatahillah', KOM1)

async function kader(nama, extra = {}) {
  const r = await sa.req('/api/kader', 'POST', { nama: 'TEST-DB-' + nama, statusKader: 'Aktif', jenjang: 'AB1', komisariat: KOM1, ...extra })
  if (r.status !== 201) throw new Error('kader ' + JSON.stringify(r))
  return r.data.data
}
const P = await kader('PEMANDU', { jenjang: 'AB3', peran: { pemandu: true, instruktur: false } })
await kader('A')
await kader('B', { statusKader: 'Kurang Aktif' })
await kader('C', { komisariat: KOM2, jenjang: 'AB2' })
await kader('D', { jenjang: null, statusKader: 'Belum Diverifikasi' })

// Pengajuan: satu terjadwal minggu depan, satu terjadwal lusa, satu menunggu.
async function pengajuan(nama, tanggal, setujui) {
  const r = await m1.req('/api/pengajuan-mk', 'POST', { namaKegiatan: nama, materi: 'Syahadatain', tanggal, pemateriUsulan: 'Ustadz Uji' })
  if (r.status !== 201) throw new Error('pengajuan ' + JSON.stringify(r))
  if (setujui) await sa.req(`/api/pengajuan-mk/${r.data.data.id}/proses`, 'POST', { version: r.data.data.version, keputusan: 'Disetujui' })
  return r.data.data
}
await pengajuan('MK Minggu Depan', addDays(7), true)
await pengajuan('MK Lusa', addDays(2), true)
await pengajuan('MK Menunggu', addDays(10), false)

// ---------- 1. Ringkasan (Dashboard & kartu Monitoring) ----------
{
  const r = await sa.req('/api/monitoring/ringkasan')
  const d = r.data.data
  const fields = [
    'kader.total', 'kader.aktif', 'kader.kurangAktif', 'kader.tidakAktif', 'kader.belumDiverifikasi', 'kader.pemandu', 'kader.instruktur',
    'kader.punyaPemandu', 'kader.tanpaPemandu', 'kader.ikutPembinaan', 'kader.persenPembinaan', 'kader.perJenjang', 'perhatian.total',
    'perhatian.perKategori', 'khos.kelompokAktif', 'khos.anggotaAktif', 'khos.pertemuanPeriode', 'khos.kelompokTanpaPertemuan',
    'pengajuanMk.menunggu', 'pengajuanMk.perluRevisi', 'pengajuanMk.disetujui', 'pengajuanMk.selesai', 'pemandu.bebanBerlebih',
  ]
  check('1.01 Semua field ringkasan yang dipakai UI ada', [], fields.filter((f) => !has(d, f)))
  check('1.02 batas ambang dikirim (30 hari, 1:15)', [30, 15, 12], [r.data.batas.hariTanpaPertemuan, r.data.batas.maksMenteePemandu, r.data.batas.maksAnggotaKelompok])
  check('1.03 Admin: semua komisariat', [5, null], [d.kader.total, r.data.komisariat])
  check('1.04 Jenjang kosong tampil sebagai "Belum diketahui"', 1, d.kader.perJenjang.find((j) => j.jenjang === 'Belum diketahui')?.jumlah)
  check('1.05 Pengajuan: 2 terjadwal, 1 menunggu', [2, 1], [d.pengajuanMk.disetujui, d.pengajuanMk.menunggu])
  check('1.06 Kategori perhatian sesuai label UI (7)', 7, Object.keys(d.perhatian.perKategori).length)
  check('1.07 Admin: info mutasi tersedia', true, d.mutasi !== null)
}
{
  let r = await sa.req(`/api/monitoring/ringkasan?komisariat=${encodeURIComponent(KOM2)}`)
  check('1.08 Admin filter komisariat', [KOM2, 1], [r.data.komisariat, r.data.data.kader.total])
  // Revisi Tahap 4: Member melihat semua komisariat; UI memakai komisariat akun sebagai pilihan awal.
  r = await m1.req(`/api/monitoring/ringkasan?komisariat=${encodeURIComponent(KOM1)}`)
  check('1.09 Member: pilihan awal komisariat akunnya', [200, KOM1, 4, null], [r.status, r.data.komisariat, r.data.data.kader.total, r.data.data.mutasi])
  r = await m1.req(`/api/monitoring/ringkasan?komisariat=${encodeURIComponent(KOM2)}`)
  check('1.10 Member boleh lihat komisariat lain', [200, KOM2, 1], [r.status, r.data.komisariat, r.data.data.kader.total])
  r = await m1.req('/api/monitoring/ringkasan')
  check('1.10b Member semua komisariat, Mutasi tetap tersembunyi', [200, null, 5, null], [r.status, r.data.komisariat, r.data.data.kader.total, r.data.data.mutasi])
}

// ---------- 2. Jadwal MK Klasikal terdekat (Dashboard) ----------
{
  const r = await m1.req(`/api/pengajuan-mk?status=Disetujui&dari=${today}&limit=100`)
  const sorted = [...r.data.data].sort((a, b) => a.tanggal.localeCompare(b.tanggal))
  check('2.01 Terjadwal dari hari ini, urut terdekat', [200, ['MK Lusa', 'MK Minggu Depan']], [r.status, sorted.map((p) => p.namaKegiatan)])
  check('2.02 Field kartu jadwal tersedia', true, sorted.every((p) => ['tanggal', 'namaKegiatan', 'materi', 'komisariat', 'waktu'].every((f) => f in p)))
}

// ---------- 3. Tab Monitoring ----------
{
  let r = await sa.req('/api/monitoring/perhatian?page=1&limit=25')
  check('3.01 Perhatian: pagination + alasan', [200, true, true], [r.status, 'totalPages' in r.data.pagination, r.data.data.every((k) => Array.isArray(k.alasan) && 'pemandu' in k)])
  r = await sa.req('/api/monitoring/perhatian?kategori=STATUS_KURANG_AKTIF&page=1&limit=25')
  check('3.02 Perhatian filter kategori', [200, ['TEST-DB-B']], [r.status, r.data.data.map((k) => k.nama)])
  r = await m1.req(`/api/monitoring/perhatian?komisariat=${encodeURIComponent(KOM1)}&page=1&limit=25`)
  check('3.03 Member filter komisariat: hanya komisariat itu', true, r.data.data.length > 0 && r.data.data.every((k) => k.komisariat === KOM1))
  r = await sa.req('/api/monitoring/kelompok')
  check('3.04 Kelompok: batas + data', [200, true], [r.status, 'hariTanpaPertemuan' in r.data.batas])
  r = await sa.req('/api/monitoring/pemandu')
  const p = r.data.data.find((x) => x.id === P.id)
  check('3.05 Beban Pemandu: field tabel', [200, true], [r.status, ['nama', 'komisariat', 'jenjang', 'instruktur', 'jumlahMentee', 'jumlahKelompokAktif', 'bebanBerlebih'].every((f) => f in p)])
  check('3.06 Beban Pemandu: ringkasan', true, ['jumlahPemandu', 'totalMentee', 'tanpaMentee'].every((f) => f in r.data.ringkasan))
  r = await sa.req('/api/monitoring/kandidat-level')
  check('3.07 Kandidat level: syarat & catatan', [200, true, true], [r.status, Array.isArray(r.data.syaratKuantitatif), typeof r.data.catatan === 'string'])
}

// ---------- 4. Referensi untuk pemilih komisariat Admin ----------
{
  const r = await sa.req('/api/referensi')
  check('4.01 Komisariat untuk filter Admin', true, [KOM1, KOM2].every((k) => r.data.data.komisariat.includes(k)))
}

console.table(rows.map(({ Test, Expected, Actual, Result }) => ({ Test: Test.slice(0, 60), Expected: Expected.slice(0, 24), Actual: Actual.slice(0, 24), Result })))
const pass = rows.filter((x) => x.Result === 'PASS').length
console.log(`\nRESULT: ${pass}/${rows.length} PASS`)
for (const x of rows.filter((y) => y.Result === 'FAIL')) console.log('FAIL:', x)
await dispose()
process.exit(pass === rows.length ? 0 : 1)
