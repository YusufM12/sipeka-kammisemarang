// SIPEKA 2G - Monitoring - local integration test
import { fileURLToPath } from 'node:url'
import { getPlatformProxy } from 'wrangler'
import { handleKaderRoutes } from '../../src/routes/kader.js'
import { handlePemanduRoutes } from '../../src/routes/pemandu.js'
import { handleMutasiRoutes } from '../../src/routes/mutasi.js'
import { handleUserRoutes } from '../../src/routes/users.js'
import { handlePengajuanRoutes } from '../../src/routes/pengajuan.js'
import { handleKhosRoutes } from '../../src/routes/khos.js'
import { handleMonitoringRoutes } from '../../src/routes/monitoring.js'

const STATE = process.argv[2]
const { env, dispose } = await getPlatformProxy({
  configPath: fileURLToPath(new URL('../../wrangler.jsonc', import.meta.url)),
  persist: { path: STATE + '/v3' },
})
const DB = env.DB
const ORIGIN = 'https://sipeka.test'
const SA = { id: 'sipeka-superadmin-001', role: 'super_admin', is_active: 1, komisariat: null }
const KOM1 = 'Fatahillah UNNES'
const KOM2 = 'KAMMI UPGRIS'

const rows = []
const check = (name, expected, actual) => {
  const ok = JSON.stringify(expected) === JSON.stringify(actual)
  rows.push({ Test: name, Expected: String(JSON.stringify(expected)), Actual: String(JSON.stringify(actual)), Result: ok ? 'PASS' : 'FAIL' })
}
async function call(user, path, method = 'GET', body) {
  const init = { method, headers: {} }
  if (body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(body) }
  const req = () => new Request(ORIGIN + path, init)
  for (const h of [handleMutasiRoutes, handleUserRoutes, handlePengajuanRoutes, handleKhosRoutes, handleMonitoringRoutes, handleKaderRoutes, handlePemanduRoutes]) {
    const res = await h(req(), env, user)
    if (res) return { status: res.status, data: await res.json() }
  }
  return { status: 404, data: null }
}
const must = async (p, label) => { const r = await p; if (r.status >= 300) throw new Error(label + ' ' + JSON.stringify(r)); return r.data.data }
const day = (n) => new Date(Date.now() + 7 * 3600 * 1000 - n * 86400000).toISOString().slice(0, 10)
const kv = async (id) => (await call(SA, `/api/kader/${id}`)).data.data.version

async function mkUser(namaAkun, role, komisariat) {
  const u = await must(call(SA, '/api/users', 'POST', { namaAkun, email: `${namaAkun}@test.invalid`, role, komisariat }), 'user')
  return { id: u.id, role: u.role, is_active: 1, komisariat: u.komisariat }
}
const ADM = await mkUser('ketumda', 'admin', null)
const M1 = await mkUser('kaderisasi-fatahillah', 'member', KOM1)
const M2 = await mkUser('kaderisasi-upgris', 'member', KOM2)
await DB.prepare("INSERT INTO users (id,email,role,is_active) VALUES ('legacy-member','legacy@test.invalid','member',1)").run()
const M0 = { id: 'legacy-member', role: 'member', is_active: 1, komisariat: null }

const kader = (nama, extra = {}) => must(call(SA, '/api/kader', 'POST', { nama: 'TEST-2G-' + nama, statusKader: 'Aktif', jenjang: 'AB1', komisariat: KOM1, statusPembinaan: 'Mentoring/Liqo', ...extra }), 'kader ' + nama)
const pem = (nama, extra = {}) => kader(nama, { jenjang: 'AB3', peran: { pemandu: true, instruktur: false }, ...extra })

// ---------- Setup ----------
const P = await pem('P'), P2 = await pem('P2'), P3 = await pem('P3', { komisariat: KOM2 }), P4 = await pem('P4'), P5 = await pem('P5')
const Kkurang = await kader('KURANG', { statusKader: 'Kurang Aktif' })
const Ktidak = await kader('TIDAK', { statusKader: 'Tidak Aktif' })
const Kbelum = await kader('BELUM', { statusKader: 'Belum Diverifikasi', jenjang: null })
const big = []; for (let i = 0; i < 13; i++) big.push(await kader('BIG-' + i))
const small = []; for (let i = 0; i < 3; i++) small.push(await kader('SMALL-' + i))
const A = await kader('ALPA'), B = await kader('B'), L1 = await kader('L1', { level: 'Muda' }), L2 = await kader('L2', { level: 'Madya' })
const C2 = await kader('C2', { komisariat: KOM2 })
const Q = await kader('Q')
const Mut = await kader('MUTASI', { statusKader: 'Kurang Aktif' })

const Gbig = await must(call(ADM, '/api/khos', 'POST', { nama: 'G Big', komisariat: KOM1, pemanduId: P.id, tanggalMulai: day(20), anggotaIds: big.map((k) => k.id) }), 'Gbig')
const Gsmall = await must(call(ADM, '/api/khos', 'POST', { nama: 'G Small', komisariat: KOM1, pemanduId: P.id, tanggalMulai: day(10), anggotaIds: small.map((k) => k.id) }), 'Gsmall')
const Gok = await must(call(ADM, '/api/khos', 'POST', { nama: 'G Ok', komisariat: KOM1, pemanduId: P2.id, tanggalMulai: day(30), anggotaIds: [A.id, B.id, L1.id, L2.id] }), 'Gok')
const Gstale = await must(call(ADM, '/api/khos', 'POST', { nama: 'G Stale', komisariat: KOM2, pemanduId: P3.id, tanggalMulai: day(60), anggotaIds: [C2.id] }), 'Gstale')
const Gnonop = await must(call(ADM, '/api/khos', 'POST', { nama: 'G Nonop', komisariat: KOM1, pemanduId: P5.id, tanggalMulai: day(5) }), 'Gnonop')
const materi = (await call(SA, '/api/materi-mk')).data.data[0].id
const pertemuan = (g, tanggal, absensi) => must(call(ADM, `/api/khos/${g}/pertemuan`, 'POST', { tanggal, materiId: materi, metode: 'Offline', absensi }), 'pertemuan')
const bigAbs = Object.fromEntries(big.map((k) => [k.id, 'Hadir']))
await pertemuan(Gbig.id, day(2), bigAbs)
await pertemuan(Gsmall.id, day(2), Object.fromEntries(small.map((k) => [k.id, 'Hadir'])))
for (const [i, d] of [[0, 3], [1, 2], [2, 1]]) {
  await pertemuan(Gok.id, day(d), { [A.id]: 'Alpa', [B.id]: ['Hadir', 'Izin', 'Alpa'][i], [L1.id]: 'Hadir', [L2.id]: 'Hadir' })
}
await pertemuan(Gstale.id, day(40), { [C2.id]: 'Hadir' })
// Q ber-Pemandu P4 (tanpa kelompok), lalu P4 & P5 Mutasi
await must(call(SA, `/api/kader/${Q.id}`, 'PATCH', { version: await kv(Q.id), pemanduId: P4.id }), 'Q')
await must(call(SA, `/api/kader/${P4.id}/mutasi`, 'POST', { version: await kv(P4.id) }), 'mutasi P4')
await must(call(SA, `/api/kader/${P5.id}/mutasi`, 'POST', { version: await kv(P5.id) }), 'mutasi P5')
await must(call(SA, `/api/kader/${Mut.id}/mutasi`, 'POST', { version: await kv(Mut.id) }), 'mutasi Mut')
// 2 Klasikal selesai, L1 & L2 hadir
for (let i = 0; i < 2; i++) {
  const pj = await must(call(ADM, '/api/pengajuan-mk', 'POST', { komisariat: KOM1, namaKegiatan: 'Klasikal ' + i, materi: 'X', tanggal: day(5 + i), pemateriKaderId: P2.id, pesertaIds: [L1.id, L2.id, A.id] }), 'pj')
  await must(call(ADM, `/api/pengajuan-mk/${pj.id}/proses`, 'POST', { version: 1, keputusan: 'Disetujui' }), 'proses')
  await must(call(ADM, `/api/pengajuan-mk/${pj.id}/selesai`, 'POST', { version: 2, hadirIds: [L1.id, L2.id] }), 'selesai')
}
await must(call(M1, '/api/pengajuan-mk', 'POST', { namaKegiatan: 'Menunggu', materi: 'X', tanggal: day(-10), pemateriUsulan: 'Ust. Uji' }), 'pj menunggu')

// ---------- 1. Perhatian ----------
{
  const r = await call(ADM, `/api/monitoring/perhatian?komisariat=${encodeURIComponent(KOM1)}&limit=100`)
  const by = Object.fromEntries(r.data.data.map((x) => [x.id, x.alasan]))
  check('1.01 Kehadiran rendah (Alpa 3x berturut)', true, (by[A.id] || []).includes('KEHADIRAN_RENDAH'))
  check('1.02 Alpa tidak berturut tidak ditandai', undefined, by[B.id])
  check('1.03 Kurang Aktif + tanpa Pemandu', ['STATUS_KURANG_AKTIF', 'TANPA_PEMANDU'], by[Kkurang.id])
  check('1.04 Tidak Aktif', true, (by[Ktidak.id] || []).includes('STATUS_TIDAK_AKTIF'))
  check('1.05 Data belum lengkap', ['TANPA_PEMANDU', 'BELUM_DIVERIFIKASI', 'JENJANG_KOSONG'], by[Kbelum.id])
  check('1.06 Pemandu tidak operasional', ['PEMANDU_TIDAK_OPERASIONAL'], by[Q.id])
  check('1.07 Anggota kelompok normal tidak ditandai', [undefined, undefined], [by[big[0].id], by[L1.id]])
  check('1.08 Kader Mutasi dikecualikan', undefined, by[Mut.id])
  check('1.09 Hanya komisariat diminta', true, r.data.data.every((x) => x.komisariat === KOM1))
  check('1.10 Filter kategori KEHADIRAN_RENDAH', [1, A.id], [(await call(ADM, '/api/monitoring/perhatian?kategori=KEHADIRAN_RENDAH')).data.pagination.total, (await call(ADM, '/api/monitoring/perhatian?kategori=KEHADIRAN_RENDAH')).data.data[0]?.id])
  check('1.11 Kategori invalid -> 400', 400, (await call(ADM, '/api/monitoring/perhatian?kategori=X')).status)
  // Revisi Tahap 4: Member melihat semua komisariat (boleh filter), sama seperti Admin.
  const rm = await call(M2, `/api/monitoring/perhatian?limit=100&komisariat=${encodeURIComponent(KOM2)}`)
  check('1.12 Member filter komisariatnya', [200, true], [rm.status, rm.data.data.every((x) => x.komisariat === KOM2)])
  const rk = await call(M2, `/api/monitoring/perhatian?limit=100&komisariat=${encodeURIComponent(KOM1)}`)
  check('1.13 Member boleh lihat komisariat lain', [200, true], [rk.status, rk.data.data.length > 0 && rk.data.data.every((x) => x.komisariat === KOM1)])
  check('1.14 Member tanpa filter = semua komisariat', [200, (await call(ADM, '/api/monitoring/perhatian?limit=100')).data.pagination.total], [(await call(M0, '/api/monitoring/perhatian?limit=100')).status, (await call(M2, '/api/monitoring/perhatian?limit=100')).data.pagination.total])
  check('1.15 Pagination', 2, (await call(ADM, '/api/monitoring/perhatian?limit=2')).data.data.length)
}

// ---------- 2. Kelompok ----------
{
  let r = await call(ADM, '/api/monitoring/kelompok')
  const by = Object.fromEntries(r.data.data.map((x) => [x.id, x.alasan]))
  check('2.01 Anggota > 12 ditandai', ['ANGGOTA_MELEBIHI_BATAS'], by[Gbig.id])
  check('2.02 Tanpa pertemuan 30 hari', ['TANPA_PERTEMUAN'], by[Gstale.id])
  check('2.03 Pemandu Mutasi + tanpa anggota', ['TANPA_ANGGOTA', 'PEMANDU_TIDAK_OPERASIONAL'], by[Gnonop.id])
  check('2.04 Kelompok sehat tidak tampil', [undefined, undefined], [by[Gok.id], by[Gsmall.id]])
  check('2.05 semua=true menampilkan semua aktif', 5, (await call(ADM, '/api/monitoring/kelompok?semua=true')).data.data.length)
  check('2.06 hariSejakPertemuan', 40, r.data.data.find((x) => x.id === Gstale.id)?.hariSejakPertemuan)
  r = await call(M1, '/api/monitoring/kelompok')
  check('2.07 Member: melihat kelompok semua komisariat', true, r.data.data.some((x) => x.id === Gstale.id))
}

// ---------- 3. Pemandu ----------
{
  const r = await call(ADM, '/api/monitoring/pemandu')
  const p = r.data.data.find((x) => x.id === P.id)
  check('3.01 Pemandu 16 mentee, 2 kelompok, beban berlebih', [16, 2, true], [p?.jumlahMentee, p?.jumlahKelompokAktif, p?.bebanBerlebih])
  check('3.02 Pemandu lain normal', false, r.data.data.find((x) => x.id === P2.id)?.bebanBerlebih)
  check('3.03 Pemandu Mutasi tidak tampil', false, r.data.data.some((x) => x.id === P4.id))
  check('3.04 Diurutkan beban terbesar', P.id, r.data.data[0].id)
  check('3.05 Ringkasan bebanBerlebih', 1, r.data.ringkasan.bebanBerlebih)
}

// ---------- 4. Kandidat level ----------
{
  const r = await call(ADM, '/api/monitoring/kandidat-level')
  const l1 = r.data.data.find((x) => x.id === L1.id)
  check('4.01 L1 (Muda, Khos 3, Klasikal 2) kandidat Madya', ['Madya', 3, 2, true, true], [l1?.kandidatLevel, l1?.syarat.mkKhos.hadir, l1?.syarat.mkKlasikal.hadir, l1?.syarat.statusAktif, l1?.syarat.ikutPembinaan])
  check('4.02 L2 (sudah Madya, belum syarat Utama) bukan kandidat', false, r.data.data.some((x) => x.id === L2.id))
  check('4.03 A (Khos 0 hadir) bukan kandidat', false, r.data.data.some((x) => x.id === A.id))
  check('4.04 Member komisariat lain ikut melihat kandidat', true, (await call(M2, '/api/monitoring/kandidat-level')).data.data.some((x) => x.id === L1.id))
  check('4.05 Level tidak diubah otomatis', 'Muda', (await call(SA, `/api/kader/${L1.id}`)).data.data.level)
}

// ---------- 5. Ringkasan ----------
{
  const r = await call(ADM, `/api/monitoring/ringkasan?komisariat=${encodeURIComponent(KOM1)}`)
  const d = r.data.data
  const totalKom1 = Number((await DB.prepare("SELECT COUNT(*) n FROM kader WHERE status_kader<>'Mutasi' AND komisariat=?").bind(KOM1).first()).n)
  check('5.01 Total kader komisariat', totalKom1, d.kader.total)
  check('5.02 Status', [1, 1, 1], [d.kader.kurangAktif, d.kader.tidakAktif, d.kader.belumDiverifikasi])
  const perhatianTotal = (await call(ADM, `/api/monitoring/perhatian?komisariat=${encodeURIComponent(KOM1)}`)).data.pagination.total
  check('5.03 Ringkasan perhatian = daftar perhatian', perhatianTotal, d.perhatian.total)
  check('5.04 Khos: 4 kelompok aktif KOM1, 20 anggota', [4, 20], [d.khos.kelompokAktif, d.khos.anggotaAktif])
  check('5.05 Pengajuan: selesai 2, menunggu 1', [2, 1], [d.pengajuanMk.selesai, d.pengajuanMk.menunggu])
  check('5.06 Pemandu beban berlebih', 1, d.pemandu.bebanBerlebih)
  check('5.07 Admin melihat jumlah Mutasi', 3, d.mutasi?.arsipAktif)
  check('5.08 Batas dikirim ke frontend', [30, 15, 12], [r.data.batas.hariTanpaPertemuan, r.data.batas.maksMenteePemandu, r.data.batas.maksAnggotaKelompok])
  const rm = await call(M1, `/api/monitoring/ringkasan?komisariat=${encodeURIComponent(KOM1)}`)
  check('5.09 Member: ringkasan komisariat dipilih, tanpa data Mutasi', [200, KOM1, null], [rm.status, rm.data.komisariat, rm.data.data.mutasi])
  const rall = await call(M1, '/api/monitoring/ringkasan')
  check('5.09b Member tanpa filter: semua komisariat, Mutasi tetap tersembunyi', [200, null, Number((await DB.prepare("SELECT COUNT(*) n FROM kader WHERE status_kader<>'Mutasi'").first()).n), null], [rall.status, rall.data.komisariat, rall.data.data.kader.total, rall.data.data.mutasi])
  check('5.10 Ringkasan semua komisariat (Admin)', true, (await call(ADM, '/api/monitoring/ringkasan')).data.data.kader.perKomisariat.length >= 2)
  check('5.11 Pertemuan periode (KOM1)', 5, d.khos.pertemuanPeriode)
}

// ---------- 6. Akses & metode ----------
{
  check('6.01 Tanpa user -> 401', 401, (await call(null, '/api/monitoring/ringkasan')).status)
  check('6.02 POST -> 405', 405, (await call(ADM, '/api/monitoring/ringkasan', 'POST', {})).status)
  check('6.03 Endpoint tidak dikenal -> 404', 404, (await call(ADM, '/api/monitoring')).status)
}

console.table(rows.map(({ Test, Expected, Actual, Result }) => ({ Test: Test.slice(0, 60), Expected: Expected.slice(0, 24), Actual: Actual.slice(0, 24), Result })))
const pass = rows.filter((r) => r.Result === 'PASS').length
console.log(`\nRESULT: ${pass}/${rows.length} PASS`)
for (const r of rows.filter((x) => x.Result === 'FAIL')) console.log('FAIL:', r)
await dispose()
process.exit(pass === rows.length ? 0 : 1)
