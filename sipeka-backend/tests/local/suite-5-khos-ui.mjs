// SIPEKA - Tahap 3 MK Khos frontend: kontrak payload UI <-> API
// Mengirim PERSIS payload yang dikirim komponen Vue (KhosFormModal,
// AnggotaModal, PertemuanModal, KhosDetailView) lewat Worker utuh
// (src/index.js) dengan login sesi + Origin, seperti browser.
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

const rows = []
const check = (name, expected, actual) => {
  const ok = JSON.stringify(expected) === JSON.stringify(actual)
  rows.push({ Test: name, Expected: String(JSON.stringify(expected)), Actual: String(JSON.stringify(actual)), Result: ok ? 'PASS' : 'FAIL' })
}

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

// ---------- Setup: Super Admin + 2 Member (komisariat berbeda) ----------
const SA_PASS = 'SuperAdmin-2026'
{
  const { hashPassword } = await import('../../src/auth.js')
  await DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(await hashPassword(SA_PASS, 15000), 'sipeka-superadmin-001').run()
}
const sa = client()
await sa.req('/api/auth/login', 'POST', { email: 'sa@test.invalid', password: SA_PASS })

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
const m2 = await member('Kaderisasi UPGRIS', KOM2)

async function kader(nama, extra = {}) {
  const r = await sa.req('/api/kader', 'POST', { nama: 'TEST-UI-' + nama, statusKader: 'Aktif', jenjang: 'AB1', komisariat: KOM1, ...extra })
  if (r.status !== 201) throw new Error('kader ' + JSON.stringify(r))
  return r.data.data
}
const P = await kader('PEMANDU', { jenjang: 'AB3', peran: { pemandu: true, instruktur: false } })
const P2 = await kader('PEMANDU-2', { jenjang: 'AB2', peran: { pemandu: true, instruktur: false } })
const A = await kader('A'), B = await kader('B'), C = await kader('C')

const materi = (await m1.req('/api/materi-mk?aktif=true')).data.data
const M0 = materi[0]

// ---------- 1. Halaman daftar & pemilih ----------
{
  let r = await m1.req('/api/pemandu?page=1&limit=100')
  check('1.01 Daftar Pemandu untuk form (fetchAll)', [200, true], [r.status, r.data.data.some((p) => p.id === P.id && 'jumlahMentee' in p)])
  r = await m1.req(`/api/kader?search=TEST-UI&komisariat=${encodeURIComponent(KOM1)}&jenjang=AB1&limit=50`)
  check('1.02 Pemilih anggota: pencarian kader', [200, 3, true], [r.status, r.data.data.length, r.data.data.every((k) => 'pemanduId' in k)])
  r = await m1.req('/api/referensi')
  check('1.03 Referensi komisariat tersedia', true, r.data.data.komisariat.includes(KOM1))
}

// ---------- 2. Buat kelompok (KhosFormModal, Admin) ----------
let G
{
  const payload = { nama: 'Khos UI 1', komisariat: KOM1, jenjang: null, pemanduId: P.id, tanggalMulai: today, catatan: null, anggotaIds: [A.id, B.id] }
  let r = await m1.req('/api/khos', 'POST', payload)
  check('2.01 Member tidak dapat membuat kelompok', 403, r.status)
  r = await sa.req('/api/khos', 'POST', payload)
  G = r.data.data
  check('2.02 Buat kelompok (jenjang & catatan null)', [201, 2, null], [r.status, G.anggota.filter((a) => a.aktif).length, G.jenjang])
  check('2.03 Anggota otomatis ber-Pemandu kelompok', P.id, (await DB.prepare('SELECT pemandu_id p FROM kader WHERE id=?').bind(A.id).first()).p)
  r = await sa.req('/api/khos', 'POST', { ...payload, nama: 'Khos UI Bentrok', anggotaIds: [A.id] })
  check('2.04 Kader di kelompok aktif lain -> 409', 409, r.status)
  r = await m2.req('/api/khos?page=1&limit=100')
  const item = r.data.data.find((k) => k.id === G.id)
  check('2.05 Member lain komisariat boleh membaca daftar', [200, 2, null, true], [r.status, item.jumlahAnggota, item.pertemuanTerakhir, item.pemandu.operasional])
}

// ---------- 3. Edit kelompok: ganti Pemandu ----------
{
  const r = await sa.req(`/api/khos/${G.id}`, 'PATCH', { version: G.version, nama: 'Khos UI 1', komisariat: KOM1, jenjang: 'AB1', pemanduId: P2.id, tanggalMulai: today, catatan: 'Catatan uji' })
  check('3.01 Edit + ganti Pemandu', [200, P2.id, 'AB1'], [r.status, r.data.data.pemandu.kaderId, r.data.data.jenjang])
  check('3.02 Anggota ikut pindah Pemandu', [P2.id, P2.id], [
    (await DB.prepare('SELECT pemandu_id p FROM kader WHERE id=?').bind(A.id).first()).p,
    (await DB.prepare('SELECT pemandu_id p FROM kader WHERE id=?').bind(B.id).first()).p,
  ])
  const stale = await sa.req(`/api/khos/${G.id}`, 'PATCH', { version: G.version, nama: 'X', komisariat: KOM1, jenjang: null, pemanduId: P2.id, tanggalMulai: today, catatan: null })
  check('3.03 Versi lama -> 409 (UI memuat ulang)', 409, stale.status)
  G = r.data.data
}

// ---------- 4. Kelola anggota (AnggotaModal) ----------
{
  let r = await sa.req(`/api/khos/${G.id}/anggota`, 'POST', { version: G.version, tambah: [C.id], keluar: [] })
  check('4.01 Tambah anggota tanpa alasanKeluar', [200, 3], [r.status, r.data.data.anggota.filter((a) => a.aktif).length])
  G = r.data.data
  r = await sa.req(`/api/khos/${G.id}/anggota`, 'POST', { version: G.version, tambah: [], keluar: [A.id] })
  check('4.02 Keluarkan tanpa alasan -> 400', 400, r.status)
  r = await sa.req(`/api/khos/${G.id}/anggota`, 'POST', { version: G.version, tambah: [], keluar: [A.id], alasanKeluar: 'Pindah kelompok' })
  G = r.data.data
  const keluar = G.anggota.find((a) => a.kaderId === A.id)
  check('4.03 Keluarkan anggota (riwayat tetap ada)', [200, false, 'Pindah kelompok'], [r.status, keluar.aktif, keluar.alasanKeluar])
}

// ---------- 5. Pertemuan (PertemuanModal) ----------
let PT
{
  const payload = { tanggal: today, materiId: M0.id, metode: 'Offline', catatan: null, absensi: { [B.id]: 'Hadir', [C.id]: 'Izin' } }
  let r = await m2.req(`/api/khos/${G.id}/pertemuan`, 'POST', payload)
  check('5.01 Member komisariat lain mencatat pertemuan (lintas komisariat) -> 201', 201, r.status)
  r = await m1.req(`/api/khos/${G.id}/pertemuan`, 'POST', { ...payload, absensi: { [B.id]: 'Hadir' } })
  check('5.02 Absensi tidak lengkap -> 400', 400, r.status)
  r = await m1.req(`/api/khos/${G.id}/pertemuan`, 'POST', payload)
  PT = r.data.data.pertemuan[0]
  check('5.03 Member komisariat mencatat pertemuan', [201, 1, 1, M0.id], [r.status, PT.rekap.hadir, PT.rekap.izin, PT.materi.id])
  check('5.04 pertemuanTerakhir terisi', today, r.data.data.pertemuanTerakhir)
  r = await m1.req(`/api/khos/${G.id}/pertemuan`, 'POST', { tanggal: today, materiLainnya: 'Fiqih Dakwah', metode: 'Online', catatan: 'Lainnya', absensi: { [B.id]: 'Hadir', [C.id]: 'Hadir' } })
  check('5.05 Pertemuan dengan materi lainnya', [201, true, 'Fiqih Dakwah'], [r.status, r.data.data.pertemuan.some((p) => p.materi.lainnya), r.data.data.pertemuan.find((p) => p.materi.lainnya)?.materi.nama])
  r = await m1.req(`/api/khos-pertemuan/${PT.id}`, 'PATCH', { version: PT.version, tanggal: today, materiLainnya: 'Tafsir Tematik', metode: 'Online', catatan: null, absensi: { [B.id]: 'Sakit', [C.id]: 'Alpa' } })
  const ub = r.data.data.pertemuan.find((p) => p.id === PT.id)
  check('5.06 Ubah pertemuan: materi daftar -> lainnya, absensi', [200, null, 'Tafsir Tematik', 1, 1], [r.status, ub.materi.id, ub.materi.nama, ub.rekap.sakit, ub.rekap.alpa])
  r = await m1.req(`/api/khos-pertemuan/${PT.id}`, 'PATCH', { version: ub.version, tanggal: today, materiId: M0.id, metode: 'Offline', catatan: null, absensi: { [B.id]: 'Hadir', [C.id]: 'Hadir' } })
  check('5.07 Ubah kembali ke materi daftar', [200, M0.id], [r.status, r.data.data.pertemuan.find((p) => p.id === PT.id).materi.id])
  const besok = new Date(Date.now() + 31 * 3600 * 1000).toISOString().slice(0, 10)
  r = await m1.req(`/api/khos/${G.id}/pertemuan`, 'POST', { ...payload, tanggal: besok })
  check('5.08 Tanggal masa depan ditolak', 400, r.status)
  G = r.status === 400 ? (await sa.req(`/api/khos/${G.id}`)).data.data : G
}

// ---------- 6. Perkembangan (tab Perkembangan) ----------
{
  let r = await m1.req(`/api/khos/${G.id}/perkembangan`, 'POST', { kaderId: B.id, tanggal: today, catatan: 'Mulai aktif bertanya.' })
  check('6.01 Catat perkembangan', [201, 1], [r.status, r.data.data.perkembangan.length])
  const e = r.data.data.perkembangan[0]
  r = await m1.req(`/api/khos-perkembangan/${e.id}`, 'PATCH', { version: e.version, tanggal: today, catatan: 'Mulai aktif bertanya dan memimpin diskusi.' })
  check('6.02 Ubah perkembangan', [200, 'Mulai aktif bertanya dan memimpin diskusi.'], [r.status, r.data.data.perkembangan[0].catatan])
  r = await m2.req(`/api/khos/${G.id}`)
  check('6.03 Member komisariat lain: perkembangan terlihat', [200, 1], [r.status, r.data.data.perkembangan?.length])
  r = await m1.req(`/api/khos/${G.id}`)
  check('6.04 Member komisariat kelompok: perkembangan terlihat', 1, r.data.data.perkembangan.length)
}

// ---------- 7. Selesaikan kelompok ----------
{
  G = (await sa.req(`/api/khos/${G.id}`)).data.data
  let r = await m1.req(`/api/khos/${G.id}/selesai`, 'POST', { version: G.version, alasan: 'x', tanggalSelesai: today })
  check('7.01 Member tidak dapat menyelesaikan', 403, r.status)
  r = await sa.req(`/api/khos/${G.id}/selesai`, 'POST', { version: G.version, alasan: 'Seluruh anggota naik jenjang', tanggalSelesai: today })
  check('7.02 Selesaikan kelompok', [200, 'Selesai', today], [r.status, r.data.data.status, r.data.data.tanggalSelesai])
  r = await m1.req(`/api/khos/${G.id}/pertemuan`, 'POST', { tanggal: today, materiId: M0.id, metode: 'Offline', catatan: null, absensi: {} })
  check('7.03 Kelompok selesai terkunci', 409, r.status)
  r = await m1.req(`/api/kader/${B.id}/riwayat-mk`)
  const h = r.data.data.khos[0]
  check('7.04 Riwayat MK Khos di profil kader', [200, 'Khos UI 1', 3, 3], [r.status, h?.nama, h?.kehadiran.totalPertemuan, h?.kehadiran.hadir])
}

// ---------- 8. Payload UI baru: multi komisariat & data yang sudah berjalan ----------
{
  const PZ = await kader('PEMANDU-Z', { jenjang: 'AB2', peran: { pemandu: true, instruktur: false } })
  const Z1 = await kader('Z1', { komisariat: KOM2 })
  // KhosFormModal mengirim array komisariat; tanggal mulai lampau.
  let r = await sa.req('/api/khos', 'POST', { nama: 'Khos UI Gabungan', komisariat: [KOM1, KOM2], jenjang: null, pemanduId: PZ.id, tanggalMulai: '2025-09-01', catatan: null, anggotaIds: [] })
  let G8 = r.data.data
  check('8.01 Form: komisariat array, tanggal mulai lampau, tanpa anggota', [201, [KOM1, KOM2], 0], [r.status, G8?.komisariatList, G8?.jumlahAnggota])
  // AnggotaModal mengirim tanggalMasuk.
  r = await sa.req(`/api/khos/${G8.id}/anggota`, 'POST', { version: G8.version, tambah: [Z1.id], keluar: [], tanggalMasuk: '2025-09-10' })
  check('8.02 Kelola Anggota: tanggal masuk lampau', [200, '2025-09-10'], [r.status, r.data.data?.anggota[0]?.tanggalMasuk])
  // PertemuanModal: pertemuan lampau oleh Member.
  r = await m1.req(`/api/khos/${G8.id}/pertemuan`, 'POST', { tanggal: '2025-09-20', materiId: M0.id, metode: 'Offline', catatan: null, absensi: { [Z1.id]: 'Hadir' } })
  check('8.03 Member mencatat pertemuan lampau', [201, '2025-09-20'], [r.status, r.data.data?.pertemuanTerakhir])
  G8 = r.data.data
  r = await sa.req(`/api/khos/${G8.id}`, 'PATCH', { version: G8.version, nama: G8.nama, komisariat: [KOM2], jenjang: null, pemanduId: PZ.id, tanggalMulai: G8.tanggalMulai, catatan: null })
  check('8.04 Edit Kelompok: ganti daftar komisariat', [200, KOM2], [r.status, r.data.data?.komisariat])
  r = await m2.req(`/api/khos?komisariat=${encodeURIComponent(KOM2)}&limit=100`)
  check('8.05 Daftar MK Khos terfilter komisariat', true, r.data.data.some((g) => g.id === G8.id))
}

console.table(rows.map(({ Test, Expected, Actual, Result }) => ({ Test: Test.slice(0, 60), Expected: Expected.slice(0, 24), Actual: Actual.slice(0, 24), Result })))
const pass = rows.filter((x) => x.Result === 'PASS').length
console.log(`\nRESULT: ${pass}/${rows.length} PASS`)
for (const x of rows.filter((y) => y.Result === 'FAIL')) console.log('FAIL:', x)
await dispose()
process.exit(pass === rows.length ? 0 : 1)
