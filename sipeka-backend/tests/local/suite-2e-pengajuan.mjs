// SIPEKA 2E - Pengajuan MK Klasikal - local integration test
import { fileURLToPath } from 'node:url'
import { getPlatformProxy } from 'wrangler'
import { handleKaderRoutes } from '../../src/routes/kader.js'
import { handlePemanduRoutes } from '../../src/routes/pemandu.js'
import { handleMutasiRoutes } from '../../src/routes/mutasi.js'
import { handleUserRoutes } from '../../src/routes/users.js'
import { handlePengajuanRoutes } from '../../src/routes/pengajuan.js'

const STATE = process.argv[2]
const { env, dispose } = await getPlatformProxy({
  configPath: fileURLToPath(new URL('../../wrangler.jsonc', import.meta.url)),
  persist: { path: STATE + '/v3' },
})
const DB = env.DB
const ORIGIN = 'https://sipeka.test'
const SA = { id: 'sipeka-superadmin-001', role: 'super_admin', is_active: 1, komisariat: null }

const rows = []
const check = (name, expected, actual) => {
  const ok = JSON.stringify(expected) === JSON.stringify(actual)
  rows.push({ Test: name, Expected: JSON.stringify(expected), Actual: JSON.stringify(actual), Result: ok ? 'PASS' : 'FAIL' })
}
async function call(user, path, method = 'GET', body, headers = {}) {
  const init = { method, headers: { ...headers } }
  if (body !== undefined) { init.headers['Content-Type'] ??= 'application/json'; init.body = JSON.stringify(body) }
  const req = () => new Request(ORIGIN + path, init)
  const res =
    (await handleMutasiRoutes(req(), env, user)) ||
    (await handleUserRoutes(req(), env, user)) ||
    (await handlePengajuanRoutes(req(), env, user)) ||
    (await handleKaderRoutes(req(), env, user)) ||
    (await handlePemanduRoutes(req(), env, user))
  return res ? { status: res.status, data: await res.json() } : { status: 404, data: null }
}
const one = async (sql, ...b) => DB.prepare(sql).bind(...b).first()
const count = async (sql, ...b) => Number((await one(sql, ...b))?.n)
const tryErr = async (sql, ...b) => { try { await DB.prepare(sql).bind(...b).run(); return 'OK' } catch (e) { return /SIPEKA_INVARIANT/.test(e.message) ? 'SIPEKA_INVARIANT' : e.message } }
const audit = (id, action) => count("SELECT COUNT(*) n FROM audit_log WHERE entity_type='pengajuan_mk' AND entity_id=? AND action=?", id, action)
const pengajuanCount = () => count('SELECT COUNT(*) n FROM pengajuan_mk')

// ---------- Setup akun ----------
async function mkUser(namaAkun, role, komisariat) {
  const r = await call(SA, '/api/users', 'POST', { namaAkun, email: `${namaAkun}@test.invalid`, role, komisariat })
  if (r.status !== 201) throw new Error('user ' + JSON.stringify(r))
  const u = r.data.data
  return { id: u.id, role: u.role, is_active: 1, komisariat: u.komisariat }
}
const ADM = await mkUser('ketumda', 'admin', null)
const M1 = await mkUser('kaderisasi-fatahillah', 'member', 'Fatahillah UNNES')
const M2 = await mkUser('kaderisasi-upgris', 'member', 'KAMMI UPGRIS')
check('0.01 Member tanpa komisariat ditolak (users API)', 400, (await call(SA, '/api/users', 'POST', { namaAkun: 'member-x', email: 'mx@test.invalid', role: 'member' })).status)
await DB.prepare("INSERT INTO users (id,email,role,is_active) VALUES ('legacy-member','legacy@test.invalid','member',1)").run()
const M0 = { id: 'legacy-member', role: 'member', is_active: 1, komisariat: null }

async function kader(nama, extra = {}) {
  const r = await call(SA, '/api/kader', 'POST', { nama: 'TEST-2E-' + nama, statusKader: 'Aktif', jenjang: 'AB2', ...extra })
  if (r.status !== 201) throw new Error('kader ' + JSON.stringify(r))
  return r.data.data
}
const P = await kader('PEMANDU', { jenjang: 'AB3', peran: { pemandu: true, instruktur: false } })
const P2 = await kader('PEMANDU-2', { jenjang: 'AB2', peran: { pemandu: true, instruktur: false } })
const NONP = await kader('BUKAN-PEMANDU')
const A = await kader('PESERTA-A', { jenjang: 'AB1' })
const B = await kader('PESERTA-B', { jenjang: 'AB1' })
const C = await kader('PESERTA-C', { jenjang: 'AB1' })
const X = await kader('PESERTA-MUTASI')
await call(SA, `/api/kader/${X.id}/mutasi`, 'POST', { version: 1 })

const base = (extra = {}) => ({ namaKegiatan: 'MK Klasikal Fatahillah Desember', materi: 'Syahadatain', tanggal: '2026-12-20', waktu: '09:00', tempat: 'Sekretariat', pemateriKaderId: P.id, pesertaIds: [A.id, B.id], ...extra })
const create = (user, extra) => call(user, '/api/pengajuan-mk', 'POST', base(extra))

// ---------- 1. Create ----------
let R1
{
  let r = await create(M1)
  check('1.01 Member membuat pengajuan -> 201', 201, r.status)
  R1 = r.data.data
  check('1.02 Komisariat otomatis dari akun', 'Fatahillah UNNES', R1.komisariat)
  check('1.03 Kode, status, version, peserta', [true, 'Diajukan', 1, 2], [/^MK-2026-[0-9A-F]{6}$/.test(R1.kode), R1.status, R1.version, R1.peserta.length])
  check('1.04 Pemateri Pemandu operasional', ['kader', P.id, true], [R1.pemateri.tipe, R1.pemateri.kaderId, R1.pemateri.operasional])
  check('1.05 Audit CREATE = 1', 1, await audit(R1.id, 'CREATE'))
  const before = await pengajuanCount()
  check('1.06 Member mengirim komisariat -> 400', 400, (await create(M1, { komisariat: 'Lain' })).status)
  check('1.07 Member tanpa komisariat -> 403', 403, (await create(M0)).status)
  check('1.08 Pemateri bukan Pemandu -> 400', 400, (await create(M1, { pemateriKaderId: NONP.id })).status)
  check('1.09 Pemateri ganda -> 400', 400, (await create(M1, { pemateriUsulan: 'Ust. Fulan' })).status)
  check('1.10 Peserta Mutasi -> 400', 400, (await create(M1, { pesertaIds: [A.id, X.id] })).status)
  check('1.11 Peserta tidak ada -> 400', 400, (await create(M1, { pesertaIds: ['TIDAK-ADA'] })).status)
  check('1.12 Tanggal 2026-02-30 -> 400', 400, (await create(M1, { tanggal: '2026-02-30' })).status)
  check('1.13 Waktu 25:00 -> 400', 400, (await create(M1, { waktu: '25:00' })).status)
  check('1.14 Nama kegiatan kosong -> 400', 400, (await create(M1, { namaKegiatan: ' ' })).status)
  check('1.15 Field asing -> 400', 400, (await create(M1, { status: 'Disetujui' })).status)
  check('1.16 Tidak ada pengajuan tercipta dari request gagal', before, await pengajuanCount())
  r = await create(M1, { pemateriKaderId: undefined, pemateriUsulan: 'Ust. Fulan (Pakar Fiqih, UIN Walisongo)' })
  check('1.17 Usulan pemateri bebas -> 201', [201, 'usulan'], [r.status, r.data.data?.pemateri?.tipe])
  check('1.18 Admin tanpa komisariat -> 400', 400, (await create(ADM)).status)
  r = await create(ADM, { komisariat: 'KAMMI Walisongo' })
  check('1.19 Admin dengan komisariat -> 201', [201, 'KAMMI Walisongo'], [r.status, r.data.data?.komisariat])
  r = await create(M1, { pemateriKaderId: null, pesertaIds: [] })
  check('1.20 Tanpa pemateri ditolak (keputusan PO) -> 400', 400, r.status)
  r = await create(M1, { pesertaIds: [] })
  check('1.21 Tanpa peserta boleh diajukan', [201, 0], [r.status, r.data.data?.jumlahPeserta])
}

// ---------- 2. Visibilitas ----------
{
  // Revisi Tahap 4: Member MELIHAT semua komisariat, tetapi hanya MENGELOLA milik komisariatnya.
  check('2.01 Member lain GET -> 200 (boleh lihat)', 200, (await call(M2, `/api/pengajuan-mk/${R1.id}`)).status)
  check('2.02 Member lain PATCH -> 403', 403, (await call(M2, `/api/pengajuan-mk/${R1.id}`, 'PATCH', { version: 1, materi: 'X' })).status)
  check('2.03 Member lain batal -> 403', 403, (await call(M2, `/api/pengajuan-mk/${R1.id}/batal`, 'POST', { version: 1, alasan: 'X' })).status)
  check('2.04 List M2 melihat semua (4)', 4, (await call(M2, '/api/pengajuan-mk')).data.pagination.total)
  check('2.05 List M1 melihat semua (4)', 4, (await call(M1, '/api/pengajuan-mk')).data.pagination.total)
  check('2.06 Member filter komisariat lain -> hasil komisariat itu (1)', 1, (await call(M1, '/api/pengajuan-mk?komisariat=KAMMI%20Walisongo')).data.pagination.total)
  check('2.06b Member lain absen/selesai -> 403', 403, (await call(M2, `/api/pengajuan-mk/${R1.id}/selesai`, 'POST', { version: 1, hadirIds: [] })).status)
  check('2.06c Penolakan tidak mengubah data', [1, 'Diajukan'], await (async () => { const r = (await call(ADM, `/api/pengajuan-mk/${R1.id}`)).data.data; return [r.version, r.status] })())
  check('2.07 Admin melihat semua (4)', 4, (await call(ADM, '/api/pengajuan-mk')).data.pagination.total)
  check('2.08 Filter status & search', [4, 1], [(await call(ADM, '/api/pengajuan-mk?status=Diajukan')).data.pagination.total, (await call(ADM, `/api/pengajuan-mk?search=${R1.kode}`)).data.pagination.total])
  check('2.09 Tanpa user -> 401', 401, (await call(null, '/api/pengajuan-mk')).status)
}

// ---------- 3. Update ----------
{
  let r = await call(M1, `/api/pengajuan-mk/${R1.id}`, 'PATCH', { version: 1, materi: 'Ma\'rifatullah', pesertaIds: [A.id, B.id, C.id] })
  check('3.01 Member edit Diajukan -> 200, v2, 3 peserta', [200, 2, 3, 'Diajukan'], [r.status, r.data.data?.version, r.data.data?.peserta.length, r.data.data?.status])
  check('3.02 Version basi -> 409', 409, (await call(M1, `/api/pengajuan-mk/${R1.id}`, 'PATCH', { version: 1, materi: 'X' })).status)
  check('3.03 Peserta Mutasi saat edit -> 400', 400, (await call(M1, `/api/pengajuan-mk/${R1.id}`, 'PATCH', { version: 2, pesertaIds: [X.id] })).status)
  check('3.04 Peserta tetap 3', 3, await count('SELECT COUNT(*) n FROM pengajuan_mk_peserta WHERE pengajuan_id=?', R1.id))
  r = await call(M1, `/api/pengajuan-mk/${R1.id}`, 'PATCH', { version: 2, pemateriUsulan: 'Ust. Ahmad' })
  check('3.05 Ganti ke usulan pemateri -> 200', [200, 'usulan'], [r.status, r.data.data?.pemateri?.tipe])
  r = await call(M1, `/api/pengajuan-mk/${R1.id}`, 'PATCH', { version: 3, pemateriKaderId: P.id })
  check('3.06 Kembali ke Pemandu -> 200', [200, 'kader'], [r.status, r.data.data?.pemateri?.tipe])
  check('3.07 Audit UPDATE = 3', 3, await audit(R1.id, 'UPDATE'))
}

// ---------- 4. Proses ----------
let R2
{
  check('4.01 Member proses -> 403', 403, (await call(M1, `/api/pengajuan-mk/${R1.id}/proses`, 'POST', { version: 4, keputusan: 'Disetujui' })).status)
  check('4.02 Perlu Revisi tanpa catatan -> 400', 400, (await call(ADM, `/api/pengajuan-mk/${R1.id}/proses`, 'POST', { version: 4, keputusan: 'Perlu Revisi' })).status)
  check('4.03 Keputusan invalid -> 400', 400, (await call(ADM, `/api/pengajuan-mk/${R1.id}/proses`, 'POST', { version: 4, keputusan: 'Selesai' })).status)
  let r = await call(ADM, `/api/pengajuan-mk/${R1.id}/proses`, 'POST', { version: 4, keputusan: 'Perlu Revisi', catatan: 'Lengkapi tempat' })
  check('4.04 Perlu Revisi -> 200', [200, 'Perlu Revisi', 'Lengkapi tempat'], [r.status, r.data.data?.status, r.data.data?.catatanVerifikator])
  check('4.05 Proses ulang saat Perlu Revisi -> 409', 409, (await call(ADM, `/api/pengajuan-mk/${R1.id}/proses`, 'POST', { version: 5, keputusan: 'Disetujui' })).status)
  r = await call(M1, `/api/pengajuan-mk/${R1.id}`, 'PATCH', { version: 5, tempat: 'Masjid Kampus UNNES' })
  check('4.06 Revisi Member -> kembali Diajukan', [200, 'Diajukan'], [r.status, r.data.data?.status])
  // Pengajuan tanpa pemateri tidak bisa disetujui
  const tanpaPeserta = (await call(M1, '/api/pengajuan-mk')).data.data.find((p) => p.jumlahPeserta === 0 && p.status === 'Diajukan')
  check('4.07 Hapus pemateri saat edit -> 400', 400, (await call(M1, `/api/pengajuan-mk/${tanpaPeserta.id}`, 'PATCH', { version: tanpaPeserta.version, pemateriKaderId: null })).status)
  // Pemateri Pemandu yang Mutasi sebelum disetujui
  R2 = (await create(M1, { pemateriKaderId: P2.id, namaKegiatan: 'MK P2' })).data.data
  await call(SA, `/api/kader/${P2.id}/mutasi`, 'POST', { version: 1 })
  check('4.08 Pemateri Mutasi -> setujui 409', 409, (await call(ADM, `/api/pengajuan-mk/${R2.id}/proses`, 'POST', { version: 1, keputusan: 'Disetujui' })).status)
  check('4.09 Detail menandai pemateri non-operasional', false, (await call(M1, `/api/pengajuan-mk/${R2.id}`)).data.data.pemateri.operasional)
  r = await call(ADM, `/api/pengajuan-mk/${R1.id}/proses`, 'POST', { version: 6, keputusan: 'Disetujui' })
  check('4.10 Disetujui -> 200', [200, 'Disetujui', 'ketumda'], [r.status, r.data.data?.status, r.data.data?.diprosesOleh?.namaAkun])
  check('4.11 Audit PROSES = 2', 2, await audit(R1.id, 'PROSES'))
}

// ---------- 5. Setelah disetujui ----------
{
  let v = (await call(M1, `/api/pengajuan-mk/${R1.id}`)).data.data.version
  check('5.01 Member ubah materi setelah disetujui -> 409', 409, (await call(M1, `/api/pengajuan-mk/${R1.id}`, 'PATCH', { version: v, materi: 'X' })).status)
  let r = await call(M1, `/api/pengajuan-mk/${R1.id}`, 'PATCH', { version: v, pesertaIds: [A.id, B.id] })
  check('5.02 Member ubah peserta setelah disetujui -> 200', [200, 'Disetujui', 2], [r.status, r.data.data?.status, r.data.data?.peserta.length])
  r = await call(ADM, `/api/pengajuan-mk/${R1.id}`, 'PATCH', { version: v + 1, tanggal: '2026-11-27' })
  check('5.03 Admin ubah tanggal setelah disetujui -> 200', [200, 'Disetujui'], [r.status, r.data.data?.status])
}

// ---------- 6. Selesai ----------
{
  let d = (await call(M1, `/api/pengajuan-mk/${R1.id}`)).data.data
  check('6.01 hadirIds bukan AB1 & bukan peserta -> 400', 400, (await call(M1, `/api/pengajuan-mk/${R1.id}/selesai`, 'POST', { version: d.version, hadirIds: [NONP.id] })).status)
  check('6.02 hadirIds wajib array -> 400', 400, (await call(M1, `/api/pengajuan-mk/${R1.id}/selesai`, 'POST', { version: d.version })).status)
  let r = await call(M1, `/api/pengajuan-mk/${R1.id}/selesai`, 'POST', { version: d.version, hadirIds: [A.id] })
  check('6.03 Selesai -> 200; absen = seluruh AB1 (A,B,C), hadir 1', [200, 'Selesai', 3, 1], [r.status, r.data.data?.status, r.data.data?.jumlahPeserta, r.data.data?.jumlahHadir])
  const peserta = r.data.data?.peserta || []
  check('6.04 Hadir / tidak hadir per kader AB1', [true, false, false], [A.id, B.id, C.id].map((id) => peserta.find((p) => p.kaderId === id)?.hadir))
  check('6.04b Kader Mutasi & non-AB1 tidak masuk absen', [false, false], [X.id, NONP.id].map((id) => peserta.some((p) => p.kaderId === id)))
  d = r.data.data
  check('6.05 PATCH setelah Selesai -> 409', 409, (await call(ADM, `/api/pengajuan-mk/${R1.id}`, 'PATCH', { version: d.version, materi: 'X' })).status)
  check('6.06 Batal setelah Selesai -> 409', 409, (await call(M1, `/api/pengajuan-mk/${R1.id}/batal`, 'POST', { version: d.version, alasan: 'X' })).status)
  check('6.07 Trigger: ubah pengajuan Selesai', 'SIPEKA_INVARIANT', await tryErr("UPDATE pengajuan_mk SET materi='X' WHERE id=?", R1.id))
  check('6.08 Trigger: ubah kehadiran Selesai', 'SIPEKA_INVARIANT', await tryErr('UPDATE pengajuan_mk_peserta SET hadir=1 WHERE pengajuan_id=?', R1.id))
  // Kegiatan di masa depan belum bisa diselesaikan
  const fut = (await create(M1, { namaKegiatan: 'MK Masa Depan', tanggal: '2099-01-01' })).data.data
  await call(ADM, `/api/pengajuan-mk/${fut.id}/proses`, 'POST', { version: 1, keputusan: 'Disetujui' })
  check('6.09 Selesai sebelum tanggal kegiatan -> 409', 409, (await call(M1, `/api/pengajuan-mk/${fut.id}/selesai`, 'POST', { version: 2, hadirIds: [] })).status)
  check('6.10 Audit SELESAI = 1', 1, await audit(R1.id, 'SELESAI'))
}

// ---------- 7. Batal & Ditolak ----------
{
  const r3 = (await create(M1, { namaKegiatan: 'MK Batal' })).data.data
  check('7.01 Batal tanpa alasan -> 400', 400, (await call(M1, `/api/pengajuan-mk/${r3.id}/batal`, 'POST', { version: 1 })).status)
  let r = await call(M1, `/api/pengajuan-mk/${r3.id}/batal`, 'POST', { version: 1, alasan: 'Jadwal bentrok UAS' })
  check('7.02 Member batal -> 200', [200, 'Dibatalkan', 'Jadwal bentrok UAS'], [r.status, r.data.data?.status, r.data.data?.alasanBatal])
  check('7.03 Trigger: tambah peserta setelah batal', 'SIPEKA_INVARIANT', await tryErr("INSERT INTO pengajuan_mk_peserta (pengajuan_id, kader_id) VALUES (?, ?)", r3.id, C.id))
  const r4 = (await create(M1, { namaKegiatan: 'MK Tolak' })).data.data
  r = await call(ADM, `/api/pengajuan-mk/${r4.id}/proses`, 'POST', { version: 1, keputusan: 'Ditolak', catatan: 'Materi belum sesuai jenjang' })
  check('7.04 Ditolak -> 200', [200, 'Ditolak'], [r.status, r.data.data?.status])
  check('7.05 Edit setelah Ditolak -> 409', 409, (await call(M1, `/api/pengajuan-mk/${r4.id}`, 'PATCH', { version: 2, materi: 'X' })).status)
  check('7.06 Trigger: transisi Diajukan -> Selesai langsung', 'SIPEKA_INVARIANT', await tryErr("UPDATE pengajuan_mk SET status='Selesai' WHERE id=?", R2.id))
  check('7.07 Trigger: hapus pengajuan', 'SIPEKA_INVARIANT', await tryErr('DELETE FROM pengajuan_mk WHERE id=?', R2.id))
  check('7.08 Method salah (GET /proses) -> 405', 405, (await call(ADM, `/api/pengajuan-mk/${R2.id}/proses`)).status)
  check('7.09 DELETE -> 405', 405, (await call(ADM, `/api/pengajuan-mk/${R2.id}`, 'DELETE')).status)
}

// ---------- 8. Konkurensi ----------
{
  const r5 = (await create(M1, { namaKegiatan: 'MK Konkuren' })).data.data
  const pr = await Promise.all(Array.from({ length: 5 }, () => call(ADM, `/api/pengajuan-mk/${r5.id}/proses`, 'POST', { version: 1, keputusan: 'Disetujui' })))
  check('8.01 5 proses paralel: tepat satu 200, tanpa 5xx', [1, 0], [pr.filter((x) => x.status === 200).length, pr.filter((x) => x.status >= 500).length])
  check('8.02 Audit PROSES = 1', 1, await audit(r5.id, 'PROSES'))
  const r6 = (await create(M1, { namaKegiatan: 'MK Konkuren 2' })).data.data
  const ed = await Promise.all(Array.from({ length: 5 }, (_, i) => call(M1, `/api/pengajuan-mk/${r6.id}`, 'PATCH', { version: 1, pesertaIds: [[A.id], [B.id], [C.id], [A.id, B.id], [B.id, C.id]][i] })))
  check('8.03 5 PATCH peserta paralel: tepat satu 200, tanpa 5xx', [1, 0], [ed.filter((x) => x.status === 200).length, ed.filter((x) => x.status >= 500).length])
  const winner = ed.find((x) => x.status === 200).data.data.peserta.map((p) => p.kaderId).sort()
  const actual = (await DB.prepare('SELECT kader_id FROM pengajuan_mk_peserta WHERE pengajuan_id=? ORDER BY kader_id').bind(r6.id).all()).results.map((x) => x.kader_id)
  check('8.04 Peserta di DB = milik pemenang (tidak tercampur)', winner, actual)
  const ss = await Promise.all([
    call(M1, `/api/pengajuan-mk/${r5.id}/batal`, 'POST', { version: 2, alasan: 'X' }),
    call(ADM, `/api/pengajuan-mk/${r5.id}`, 'PATCH', { version: 2, tanggal: '2026-11-01' }),
  ])
  check('8.05 Batal vs PATCH paralel: tepat satu 200', 1, ss.filter((x) => x.status === 200).length)
}

// ---------- 9. Pemateri Mutasi setelah disetujui ----------
{
  const r7 = (await create(M1, { namaKegiatan: 'MK Pemateri Nanti Mutasi', pemateriKaderId: P.id })).data.data
  await call(ADM, `/api/pengajuan-mk/${r7.id}/proses`, 'POST', { version: 1, keputusan: 'Disetujui' })
  const pk = (await call(SA, `/api/kader/${P.id}`)).data.data
  await call(SA, `/api/kader/${P.id}/mutasi`, 'POST', { version: pk.version })
  const d = (await call(M1, `/api/pengajuan-mk/${r7.id}`)).data.data
  check('9.01 Relasi pemateri dipertahankan, ditandai non-operasional', ['Disetujui', P.id, false], [d.status, d.pemateri.kaderId, d.pemateri.operasional])
  check('9.02 Masih bisa ubah peserta', 200, (await call(M1, `/api/pengajuan-mk/${r7.id}`, 'PATCH', { version: d.version, pesertaIds: [A.id] })).status)
}

// ---------- 10. Integritas ----------
{
  check('10.a _sipeka_assert kosong', 0, await count('SELECT COUNT(*) n FROM _sipeka_assert'))
  check('10.b Setiap pengajuan punya audit CREATE', 0, await count("SELECT COUNT(*) n FROM pengajuan_mk p WHERE NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.entity_type='pengajuan_mk' AND a.entity_id=p.id AND a.action='CREATE')"))
  check('10.c Selesai tanpa kehadiran tercatat', 0, await count("SELECT COUNT(*) n FROM pengajuan_mk_peserta ps JOIN pengajuan_mk p ON p.id=ps.pengajuan_id WHERE p.status='Selesai' AND ps.hadir IS NULL"))
  check('10.d Disetujui/Selesai tanpa pemateri', 0, await count("SELECT COUNT(*) n FROM pengajuan_mk WHERE status IN ('Disetujui','Selesai') AND pemateri_kader_id IS NULL AND pemateri_usulan IS NULL"))
  check('10.e PRAGMA foreign_key_check', 0, (await DB.prepare('PRAGMA foreign_key_check').all()).results.length)
}

console.table(rows.map(({ Test, Expected, Actual, Result }) => ({ Test: Test.slice(0, 58), Expected: Expected.slice(0, 24), Actual: Actual.slice(0, 24), Result })))
const pass = rows.filter((r) => r.Result === 'PASS').length
console.log(`\nRESULT: ${pass}/${rows.length} PASS`)
for (const r of rows.filter((x) => x.Result === 'FAIL')) console.log('FAIL:', r)
await dispose()
process.exit(pass === rows.length ? 0 : 1)
