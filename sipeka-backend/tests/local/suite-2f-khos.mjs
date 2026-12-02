// SIPEKA 2F - MK Khos - local integration test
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
  rows.push({ Test: name, Expected: JSON.stringify(expected), Actual: JSON.stringify(actual), Result: ok ? 'PASS' : 'FAIL' })
}
async function call(user, path, method = 'GET', body) {
  const init = { method, headers: {} }
  if (body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(body) }
  const req = () => new Request(ORIGIN + path, init)
  const res =
    (await handleMutasiRoutes(req(), env, user)) ||
    (await handleUserRoutes(req(), env, user)) ||
    (await handlePengajuanRoutes(req(), env, user)) ||
    (await handleKhosRoutes(req(), env, user)) ||
    (await handleKaderRoutes(req(), env, user)) ||
    (await handlePemanduRoutes(req(), env, user))
  return res ? { status: res.status, data: await res.json() } : { status: 404, data: null }
}
const one = async (sql, ...b) => DB.prepare(sql).bind(...b).first()
const count = async (sql, ...b) => Number((await one(sql, ...b))?.n)
const tryErr = async (sql, ...b) => { try { await DB.prepare(sql).bind(...b).run(); return 'OK' } catch (e) { return /SIPEKA_INVARIANT/.test(e.message) ? 'SIPEKA_INVARIANT' : e.message } }
const pemanduOf = async (id) => (await one('SELECT pemandu_id FROM kader WHERE id=?', id)).pemandu_id
const kv = async (id) => (await call(SA, `/api/kader/${id}`)).data.data.version
const today = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10)

async function mkUser(namaAkun, role, komisariat) {
  const u = (await call(SA, '/api/users', 'POST', { namaAkun, email: `${namaAkun}@test.invalid`, role, komisariat })).data.data
  return { id: u.id, role: u.role, is_active: 1, komisariat: u.komisariat }
}
const ADM = await mkUser('ketumda', 'admin', null)
const M1 = await mkUser('kaderisasi-fatahillah', 'member', KOM1)
const M2 = await mkUser('kaderisasi-upgris', 'member', KOM2)

async function kader(nama, extra = {}) {
  const r = await call(SA, '/api/kader', 'POST', { nama: 'TEST-2F-' + nama, statusKader: 'Aktif', jenjang: 'AB1', komisariat: KOM1, ...extra })
  if (r.status !== 201) throw new Error('kader ' + JSON.stringify(r))
  return r.data.data
}
const P = await kader('PEMANDU', { jenjang: 'AB3', peran: { pemandu: true, instruktur: false } })
const P2 = await kader('PEMANDU-2', { jenjang: 'AB2', peran: { pemandu: true, instruktur: false } })
const NONP = await kader('BUKAN-PEMANDU', { jenjang: 'AB2' })
const A = await kader('A'), B = await kader('B'), C = await kader('C'), D = await kader('D'), E = await kader('E')
const X = await kader('MUTASI')
await call(SA, `/api/kader/${X.id}/mutasi`, 'POST', { version: 1 })

// ---------- 0. Materi ----------
let MATERI
{
  let r = await call(M1, '/api/materi-mk')
  check('0.01 Seed 6 materi', 6, r.data.data.length)
  MATERI = r.data.data[0]
  check('0.02 Member tambah materi -> 403', 403, (await call(M1, '/api/materi-mk', 'POST', { nama: 'X' })).status)
  r = await call(ADM, '/api/materi-mk', 'POST', { nama: 'Fiqih Dakwah', urutan: 7 }); check('0.03 Admin tambah materi -> 201', 201, r.status)
  const fiqih = r.data.data
  check('0.04 Materi duplikat (beda huruf) -> 409', 409, (await call(ADM, '/api/materi-mk', 'POST', { nama: 'fiqih dakwah' })).status)
  r = await call(ADM, `/api/materi-mk/${fiqih.id}`, 'PATCH', { version: 1, isActive: false }); check('0.05 Nonaktifkan materi -> 200', [200, false], [r.status, r.data.data?.isActive])
  check('0.06 Filter aktif=true', 6, (await call(M1, '/api/materi-mk?aktif=true')).data.data.length)
  globalThis.FIQIH = fiqih
}

// ---------- 1. Buat kelompok ----------
let G
{
  const base = { nama: 'MK Khos Fatahillah 01', komisariat: KOM1, jenjang: 'AB1', pemanduId: P.id, tanggalMulai: '2026-10-01' }
  check('1.01 Member buat kelompok -> 403', 403, (await call(M1, '/api/khos', 'POST', { ...base, anggotaIds: [A.id] })).status)
  check('1.02 Pemandu bukan Pemandu -> 400', 400, (await call(ADM, '/api/khos', 'POST', { ...base, pemanduId: NONP.id })).status)
  check('1.03 Pemandu jadi anggota -> 400', 400, (await call(ADM, '/api/khos', 'POST', { ...base, anggotaIds: [P.id] })).status)
  check('1.04 Anggota Mutasi -> 400', 400, (await call(ADM, '/api/khos', 'POST', { ...base, anggotaIds: [X.id] })).status)
  check('1.05 Tanggal invalid -> 400', 400, (await call(ADM, '/api/khos', 'POST', { ...base, tanggalMulai: '2026-13-01' })).status)
  const va = await kv(A.id)
  let r = await call(ADM, '/api/khos', 'POST', { ...base, anggotaIds: [A.id, B.id, C.id] })
  check('1.06 Buat kelompok -> 201', [201, 'Aktif', 3], [r.status, r.data.data?.status, r.data.data?.jumlahAnggota])
  G = r.data.data
  check('1.07 Anggota otomatis jadi mentee Pemandu', [P.id, P.id, P.id], [await pemanduOf(A.id), await pemanduOf(B.id), await pemanduOf(C.id)])
  check('1.08 Version kader anggota naik', va + 1, await kv(A.id))
  check('1.09 Mentee terlihat di API Pemandu', 3, (await call(M1, `/api/pemandu/${P.id}`)).data.data.jumlahMentee)
  check('1.10 Audit CREATE kelompok', 1, await count("SELECT COUNT(*) n FROM audit_log WHERE entity_type='khos_kelompok' AND entity_id=? AND action='CREATE'", G.id))
  r = await call(ADM, '/api/khos', 'POST', { ...base, nama: 'Kelompok Lain', anggotaIds: [A.id, D.id] })
  check('1.11 Kader di kelompok aktif lain -> 409', 409, r.status)
  check('1.12 D tidak ikut terdaftar (rollback)', null, await pemanduOf(D.id))
}

// ---------- 2. Kader API vs kelompok ----------
{
  check('2.01 PATCH pemandu anggota via Database Kader -> 409', 409, (await call(ADM, `/api/kader/${A.id}`, 'PATCH', { version: await kv(A.id), pemanduId: P2.id })).status)
  check('2.02 PATCH hapus pemandu anggota -> 409', 409, (await call(ADM, `/api/kader/${A.id}`, 'PATCH', { version: await kv(A.id), pemanduId: null })).status)
  const r = await call(ADM, `/api/kader/${A.id}`, 'PATCH', { version: await kv(A.id), kampus: 'UNNES' })
  check('2.03 PATCH field lain anggota tetap -> 200', 200, r.status)
  check('2.04 Trigger: UPDATE langsung pemandu anggota', 'SIPEKA_INVARIANT', await tryErr('UPDATE kader SET pemandu_id=? WHERE id=?', P2.id, A.id))
}

// ---------- 3. Anggota ----------
{
  let v = (await call(ADM, `/api/khos/${G.id}`)).data.data.version
  check('3.01 Keluar tanpa alasan -> 400', 400, (await call(ADM, `/api/khos/${G.id}/anggota`, 'POST', { version: v, keluar: [B.id] })).status)
  check('3.02 Keluar bukan anggota -> 400', 400, (await call(ADM, `/api/khos/${G.id}/anggota`, 'POST', { version: v, keluar: [D.id], alasanKeluar: 'x' })).status)
  check('3.03 Tambah yang sudah anggota -> 400', 400, (await call(ADM, `/api/khos/${G.id}/anggota`, 'POST', { version: v, tambah: [A.id] })).status)
  check('3.04 Member ubah anggota -> 403', 403, (await call(M1, `/api/khos/${G.id}/anggota`, 'POST', { version: v, tambah: [D.id] })).status)
  let r = await call(ADM, `/api/khos/${G.id}/anggota`, 'POST', { version: v, tambah: [D.id], keluar: [B.id], alasanKeluar: 'Pindah kelompok', tanggalMasuk: '2026-10-01' })
  check('3.05 Tambah D, keluarkan B -> 200', [200, 3], [r.status, r.data.data?.jumlahAnggota])
  check('3.06 B dilepas, D jadi mentee', [null, P.id], [await pemanduOf(B.id), await pemanduOf(D.id)])
  check('3.07 Riwayat keanggotaan B tersimpan', [false, 'Pindah kelompok'], [r.data.data.anggota.find((a) => a.kaderId === B.id)?.aktif, r.data.data.anggota.find((a) => a.kaderId === B.id)?.alasanKeluar])
  check('3.08 Version basi -> 409', 409, (await call(ADM, `/api/khos/${G.id}/anggota`, 'POST', { version: v, tambah: [E.id] })).status)
  r = await call(ADM, `/api/khos/${G.id}/anggota`, 'POST', { version: v + 1, tambah: [B.id], tanggalMasuk: '2026-10-01' })
  check('3.09 B bergabung kembali -> 200', [200, true, P.id], [r.status, r.data.data?.anggota.find((a) => a.kaderId === B.id)?.aktif, await pemanduOf(B.id)])
  check('3.10 Trigger: hapus anggota', 'SIPEKA_INVARIANT', await tryErr('DELETE FROM khos_anggota WHERE kader_id=?', B.id))
}

// ---------- 4. Pertemuan ----------
let PT
{
  const abs = (o = {}) => ({ [A.id]: 'Hadir', [B.id]: 'Izin', [C.id]: 'Hadir', [D.id]: 'Alpa', ...o })
  const base = { tanggal: '2026-11-10', materiId: MATERI.id, metode: 'Offline', absensi: abs() }
  // Revisi Tahap 4: Member komisariat lain BOLEH mencatat; 400 (validasi), bukan 403, membuktikan izin lolos tanpa mengubah data.
  check('4.01 Member komisariat lain lolos izin (validasi -> 400)', 400, (await call(M2, `/api/khos/${G.id}/pertemuan`, 'POST', { ...base, tanggal: '2099-01-01' })).status)
  const missing = abs(); delete missing[D.id]
  check('4.02 Absensi kurang -> 400', 400, (await call(M1, `/api/khos/${G.id}/pertemuan`, 'POST', { ...base, absensi: missing })).status)
  check('4.03 Absensi bukan anggota -> 400', 400, (await call(M1, `/api/khos/${G.id}/pertemuan`, 'POST', { ...base, absensi: abs({ [E.id]: 'Hadir' }) })).status)
  check('4.04 Status absensi invalid -> 400', 400, (await call(M1, `/api/khos/${G.id}/pertemuan`, 'POST', { ...base, absensi: abs({ [A.id]: 'Telat' }) })).status)
  check('4.05 Tanggal masa depan -> 400', 400, (await call(M1, `/api/khos/${G.id}/pertemuan`, 'POST', { ...base, tanggal: '2099-01-01' })).status)
  check('4.06 Sebelum tanggal mulai -> 400', 400, (await call(M1, `/api/khos/${G.id}/pertemuan`, 'POST', { ...base, tanggal: '2026-09-01' })).status)
  check('4.07 Materi ganda -> 400', 400, (await call(M1, `/api/khos/${G.id}/pertemuan`, 'POST', { ...base, materiLainnya: 'X' })).status)
  check('4.08 Materi nonaktif -> 400', 400, (await call(M1, `/api/khos/${G.id}/pertemuan`, 'POST', { ...base, materiId: globalThis.FIQIH.id })).status)
  check('4.09 Metode invalid -> 400', 400, (await call(M1, `/api/khos/${G.id}/pertemuan`, 'POST', { ...base, metode: 'Hybrid' })).status)
  let r = await call(M1, `/api/khos/${G.id}/pertemuan`, 'POST', base)
  check('4.10 Member catat pertemuan -> 201', [201, 1], [r.status, r.data.data?.jumlahPertemuan])
  PT = r.data.data.pertemuan[0]
  check('4.11 Rekap absensi', { hadir: 2, izin: 1, sakit: 0, alpa: 1 }, PT.rekap)
  r = await call(ADM, `/api/khos/${G.id}/pertemuan`, 'POST', { ...base, materiId: undefined, materiLainnya: 'Tadabbur QS Al-Ashr', metode: 'Online', tanggal: '2026-11-17' })
  check('4.12 Materi lainnya -> 201', [201, true], [r.status, r.data.data?.pertemuan[0]?.materi?.lainnya])
  r = await call(M1, `/api/khos-pertemuan/${PT.id}`, 'PATCH', { version: 1, absensi: { [D.id]: 'Sakit' }, catatan: 'Revisi' })
  check('4.13 Ubah absensi -> 200', [200, 'Sakit'], [r.status, r.data.data?.pertemuan.find((p) => p.id === PT.id)?.absensi[D.id]])
  check('4.14 Version basi -> 409', 409, (await call(M1, `/api/khos-pertemuan/${PT.id}`, 'PATCH', { version: 1, catatan: 'X' })).status)
  check('4.15 Member lain ubah: lolos izin (validasi -> 400)', 400, (await call(M2, `/api/khos-pertemuan/${PT.id}`, 'PATCH', { version: 2, metode: 'Hybrid' })).status)
  check('4.16 Ubah absensi kader luar -> 400', 400, (await call(M1, `/api/khos-pertemuan/${PT.id}`, 'PATCH', { version: 2, absensi: { [E.id]: 'Hadir' } })).status)
  // anggota Mutasi tidak wajib diabsen
  await call(SA, `/api/kader/${C.id}/mutasi`, 'POST', { version: await kv(C.id) })
  const abs2 = abs(); delete abs2[C.id]
  r = await call(M1, `/api/khos/${G.id}/pertemuan`, 'POST', { ...base, tanggal: '2026-11-24', absensi: abs2 })
  check('4.17 Anggota Mutasi tidak wajib diabsen -> 201', 201, r.status)
  check('4.18 Trigger: hapus pertemuan', 'SIPEKA_INVARIANT', await tryErr('DELETE FROM khos_pertemuan WHERE id=?', PT.id))
}

// ---------- 5. Perkembangan ----------
let EV
{
  let r = await call(M1, `/api/khos/${G.id}/perkembangan`, 'POST', { kaderId: A.id, tanggal: '2026-11-20', catatan: 'Hafalan meningkat, aktif berdiskusi.' })
  check('5.01 Member catat perkembangan -> 201', [201, 1], [r.status, r.data.data?.perkembangan?.length])
  EV = r.data.data.perkembangan[0]
  check('5.02 Bukan anggota aktif -> 400', 400, (await call(M1, `/api/khos/${G.id}/perkembangan`, 'POST', { kaderId: E.id, tanggal: '2026-11-20', catatan: 'X' })).status)
  check('5.03 Member lain catat: lolos izin (validasi -> 400)', 400, (await call(M2, `/api/khos/${G.id}/perkembangan`, 'POST', { kaderId: A.id, tanggal: '2099-01-01', catatan: 'X' })).status)
  r = await call(M2, `/api/khos/${G.id}`)
  check('5.04 Member lain baca kelompok + perkembangan terlihat', [200, 4, 1], [r.status, r.data.data?.anggota.filter((a) => a.aktif).length, r.data.data?.perkembangan?.length])
  check('5.05 Member lain lihat daftar semua kelompok', true, (await call(M2, '/api/khos')).data.pagination.total >= 1)
  r = await call(M1, `/api/khos-perkembangan/${EV.id}`, 'PATCH', { version: 1, catatan: 'Hafalan meningkat pesat.' })
  check('5.06 Ubah perkembangan -> 200', 200, r.status)
  check('5.07 Member lain ubah perkembangan: lolos izin (validasi -> 400)', 400, (await call(M2, `/api/khos-perkembangan/${EV.id}`, 'PATCH', { version: 2, tanggal: '2099-01-01' })).status)
  r = await call(M2, `/api/khos/${G.id}/perkembangan`, 'POST', { kaderId: B.id, tanggal: '2026-11-20', catatan: 'Dicatat akun komisariat lain.' })
  check('5.08 Member komisariat lain mencatat perkembangan nyata -> 201', [201, 2], [r.status, r.data.data?.perkembangan?.length])
  check('5.09 Member tetap tidak dapat mengelola anggota -> 403', 403, (await call(M2, `/api/khos/${G.id}/anggota`, 'POST', { version: r.data.data.version, tambah: [E.id] })).status)
  check('5.10 Member tetap tidak dapat mengedit kelompok -> 403', 403, (await call(M2, `/api/khos/${G.id}`, 'PATCH', { version: r.data.data.version, catatan: 'X' })).status)
}

// ---------- 6. Riwayat ----------
{
  const pj = (await call(M1, '/api/pengajuan-mk', 'POST', { namaKegiatan: 'MK Klasikal 2F', materi: 'Syahadatain', tanggal: '2026-11-15', pemateriKaderId: P2.id, pesertaIds: [A.id] })).data.data
  await call(ADM, `/api/pengajuan-mk/${pj.id}/proses`, 'POST', { version: 1, keputusan: 'Disetujui' })
  let r = await call(ADM, `/api/kader/${A.id}/riwayat-mk`)
  const d = r.data.data
  check('6.01 Riwayat: 1 kelompok aktif', [200, 1, true], [r.status, d.khos.length, d.khos[0].aktif])
  check('6.02 Riwayat: kehadiran (3 pertemuan, hadir 3)', { totalPertemuan: 3, hadir: 3, izin: 0, sakit: 0, alpa: 0 }, d.khos[0].kehadiran)
  check('6.03 Riwayat: perkembangan & klasikal', [1, 1], [d.perkembangan.length, d.klasikal.length])
  check('6.04 Member komisariat sama -> 200', 200, (await call(M1, `/api/kader/${A.id}/riwayat-mk`)).status)
  check('6.05 Member komisariat lain boleh lihat riwayat -> 200', 200, (await call(M2, `/api/kader/${A.id}/riwayat-mk`)).status)
  check('6.06 Kader tidak ada -> 404', 404, (await call(ADM, '/api/kader/TIDAK-ADA/riwayat-mk')).status)
}

// ---------- 7. Ganti Pemandu kelompok ----------
{
  let v = (await call(ADM, `/api/khos/${G.id}`)).data.data.version
  check('7.01 Pemandu baru bukan Pemandu -> 400', 400, (await call(ADM, `/api/khos/${G.id}`, 'PATCH', { version: v, pemanduId: NONP.id })).status)
  check('7.02 Pemandu baru adalah anggota -> 400', 400, (await call(ADM, `/api/khos/${G.id}`, 'PATCH', { version: v, pemanduId: A.id })).status)
  const r = await call(ADM, `/api/khos/${G.id}`, 'PATCH', { version: v, pemanduId: P2.id })
  check('7.03 Ganti Pemandu -> 200', [200, P2.id], [r.status, r.data.data?.pemandu?.kaderId])
  check('7.04 Semua anggota aktif ikut (termasuk Mutasi)', [P2.id, P2.id, P2.id, P2.id], [await pemanduOf(A.id), await pemanduOf(B.id), await pemanduOf(C.id), await pemanduOf(D.id)])
  check('7.05 Mentee Pemandu lama = 0', 0, (await call(M1, `/api/pemandu/${P.id}`)).data.data.jumlahMentee)
}

// ---------- 8. Pemandu kelompok Mutasi ----------
let G2
{
  G2 = (await call(ADM, '/api/khos', 'POST', { nama: 'MK Khos Fatahillah 02', komisariat: KOM1, pemanduId: P.id, tanggalMulai: '2026-11-01', anggotaIds: [E.id] })).data.data
  await call(SA, `/api/kader/${P.id}/mutasi`, 'POST', { version: await kv(P.id) })
  const d = (await call(M1, `/api/khos/${G2.id}`)).data.data
  check('8.01 Pemandu Mutasi: kelompok tetap, ditandai non-operasional', ['Aktif', false, P.id], [d.status, d.pemandu.operasional, await pemanduOf(E.id)])
  const r = await call(ADM, `/api/khos/${G2.id}`, 'PATCH', { version: d.version, pemanduId: P2.id })
  check('8.02 Admin alihkan ke Pemandu lain -> 200', [200, P2.id], [r.status, await pemanduOf(E.id)])
}

// ---------- 9. Konkurensi ----------
{
  const F = await kader('F')
  const G3 = (await call(ADM, '/api/khos', 'POST', { nama: 'MK Khos 03', komisariat: KOM1, pemanduId: P2.id, tanggalMulai: '2026-11-01' })).data.data
  const res = await Promise.all([G.id, G2.id, G3.id].map(async (gid) => {
    const v = (await call(ADM, `/api/khos/${gid}`)).data.data.version
    return call(ADM, `/api/khos/${gid}/anggota`, 'POST', { version: v, tambah: [F.id] })
  }))
  check('9.01 Kader sama ke 3 kelompok paralel: tepat satu 200, tanpa 5xx', [1, 0], [res.filter((x) => x.status === 200).length, res.filter((x) => x.status >= 500).length])
  check('9.02 F hanya di 1 kelompok aktif', 1, await count('SELECT COUNT(*) n FROM khos_anggota WHERE kader_id=? AND tanggal_keluar IS NULL', F.id))
  const v = (await call(ADM, `/api/khos/${G3.id}`)).data.data.version
  const par = await Promise.all(Array.from({ length: 5 }, (_, i) => call(ADM, `/api/khos/${G3.id}`, 'PATCH', { version: v, catatan: 'P' + i })))
  check('9.03 5 PATCH kelompok paralel: tepat satu 200', [1, 0], [par.filter((x) => x.status === 200).length, par.filter((x) => x.status >= 500).length])
}

// ---------- 10. Selesai ----------
{
  let d = (await call(ADM, `/api/khos/${G.id}`)).data.data
  check('10.01 Member selesaikan -> 403', 403, (await call(M1, `/api/khos/${G.id}/selesai`, 'POST', { version: d.version, alasan: 'X' })).status)
  check('10.02 Tanpa alasan -> 400', 400, (await call(ADM, `/api/khos/${G.id}/selesai`, 'POST', { version: d.version })).status)
  const aktifIds = d.anggota.filter((a) => a.aktif).map((a) => a.kaderId)
  const r = await call(ADM, `/api/khos/${G.id}/selesai`, 'POST', { version: d.version, alasan: 'Anggota naik jenjang AB2' })
  check('10.03 Selesai -> 200', [200, 'Selesai', 0], [r.status, r.data.data?.status, r.data.data?.jumlahAnggota])
  const nonMut = aktifIds.filter((id) => id !== C.id)
  check('10.04 Anggota non-Mutasi dilepas dari Pemandu', nonMut.map(() => null), await Promise.all(nonMut.map(pemanduOf)))
  check('10.05 Anggota Mutasi: relasi historis tetap', P2.id, await pemanduOf(C.id))
  d = r.data.data
  check('10.06 Catat pertemuan setelah Selesai -> 409', 409, (await call(M1, `/api/khos/${G.id}/pertemuan`, 'POST', { tanggal: today, materiId: MATERI.id, metode: 'Offline', absensi: {} })).status)
  check('10.07 PATCH setelah Selesai -> 409', 409, (await call(ADM, `/api/khos/${G.id}`, 'PATCH', { version: d.version, catatan: 'X' })).status)
  check('10.08 Ubah pertemuan setelah Selesai -> 409', 409, (await call(M1, `/api/khos-pertemuan/${PT.id}`, 'PATCH', { version: 2, catatan: 'X' })).status)
  check('10.09 Trigger: ubah kelompok Selesai', 'SIPEKA_INVARIANT', await tryErr("UPDATE khos_kelompok SET catatan='x' WHERE id=?", G.id))
  check('10.10 Trigger: ubah absensi Selesai', 'SIPEKA_INVARIANT', await tryErr("UPDATE khos_absensi SET status='Hadir' WHERE pertemuan_id=?", PT.id))
  check('10.11 Mantan anggota bebas diubah Pemandu via Kader -> 200', 200, (await call(ADM, `/api/kader/${A.id}`, 'PATCH', { version: await kv(A.id), pemanduId: P2.id })).status)
  const rw = (await call(ADM, `/api/kader/${A.id}/riwayat-mk`)).data.data
  check('10.12 Riwayat tetap tersimpan setelah Selesai', [1, false, 'Selesai', 1], [rw.khos.length, rw.khos[0].aktif, rw.khos[0].statusKelompok, rw.perkembangan.length])
}

// ---------- 11. Integritas ----------
{
  check('11.a Anggota aktif dengan Pemandu ≠ Pemandu kelompok', 0, await count('SELECT COUNT(*) n FROM khos_anggota a JOIN khos_kelompok g ON g.id=a.kelompok_id JOIN kader k ON k.id=a.kader_id WHERE a.tanggal_keluar IS NULL AND k.pemandu_id IS NOT g.pemandu_id'))
  check('11.b Kader di >1 kelompok aktif', 0, await count('SELECT COUNT(*) n FROM (SELECT kader_id FROM khos_anggota WHERE tanggal_keluar IS NULL GROUP BY kader_id HAVING COUNT(*)>1)'))
  check('11.c Kelompok Selesai dengan anggota aktif', 0, await count("SELECT COUNT(*) n FROM khos_anggota a JOIN khos_kelompok g ON g.id=a.kelompok_id WHERE g.status='Selesai' AND a.tanggal_keluar IS NULL"))
  check('11.d _sipeka_assert kosong', 0, await count('SELECT COUNT(*) n FROM _sipeka_assert'))
  check('11.e PRAGMA foreign_key_check', 0, (await DB.prepare('PRAGMA foreign_key_check').all()).results.length)
}

// ---------- 11. Lintas komisariat (0008) & data yang sudah berjalan ----------
{
  const KOM3 = 'Soshum UNNES'
  const PX = await kader('PEMANDU-LINTAS', { jenjang: 'AB2', peran: { pemandu: true, instruktur: false } })
  const L1 = await kader('LINTAS-1'), L2 = await kader('LINTAS-2', { komisariat: KOM2 }), L3 = await kader('LINTAS-3', { komisariat: KOM3 })
  let r = await call(ADM, '/api/khos', 'POST', { nama: 'MK Khos Gabungan', komisariat: [KOM1, KOM2, 'fatahillah unnes'], pemanduId: PX.id, tanggalMulai: '2025-08-01', anggotaIds: [L1.id] })
  const GX = r.data.data
  check('11.01 Buat kelompok >1 komisariat (duplikat diabaikan)', [201, [KOM1, KOM2], `${KOM1}, ${KOM2}`], [r.status, GX?.komisariatList, GX?.komisariat])
  check('11.02 Komisariat kosong -> 400', 400, (await call(ADM, '/api/khos', 'POST', { nama: 'X', komisariat: [], pemanduId: PX.id, tanggalMulai: today })).status)
  check('11.03 Filter daftar lewat komisariat kedua', true, (await call(M2, `/api/khos?komisariat=${encodeURIComponent(KOM2)}&limit=100`)).data.data.some((g) => g.id === GX.id))
  const mon = await handleMonitoringRoutes(new Request(`${ORIGIN}/api/monitoring/kelompok?semua=true&komisariat=${encodeURIComponent(KOM2)}`), env, ADM)
  check('11.04 Monitoring: kelompok muncul di komisariat kedua', true, (await mon.json()).data.some((g) => g.id === GX.id))
  r = await call(ADM, `/api/khos/${GX.id}`, 'PATCH', { version: GX.version, komisariat: [KOM3, KOM1] })
  check('11.05 Ubah daftar komisariat (urutan dipertahankan)', [200, [KOM3, KOM1], KOM3], [r.status, r.data.data?.komisariatList, (await one('SELECT komisariat FROM khos_kelompok WHERE id=?', GX.id)).komisariat])
  check('11.06 Komisariat lama tidak lagi cocok di filter', false, (await call(ADM, `/api/khos?komisariat=${encodeURIComponent(KOM2)}&limit=100`)).data.data.some((g) => g.id === GX.id))
  let gx = r.data.data

  // Data yang sudah berjalan: tanggal masuk lampau & pertemuan lampau.
  check('11.07 Tanggal masuk sebelum tanggal mulai -> 400', 400, (await call(ADM, `/api/khos/${GX.id}/anggota`, 'POST', { version: gx.version, tambah: [L2.id], tanggalMasuk: '2025-07-01' })).status)
  check('11.08 Tanggal masuk di masa depan -> 400', 400, (await call(ADM, `/api/khos/${GX.id}/anggota`, 'POST', { version: gx.version, tambah: [L2.id], tanggalMasuk: '2099-01-01' })).status)
  r = await call(ADM, `/api/khos/${GX.id}/anggota`, 'POST', { version: gx.version, tambah: [L2.id], tanggalMasuk: '2025-09-15' })
  check('11.09 Tambah anggota dengan tanggal masuk lampau', [200, '2025-09-15'], [r.status, r.data.data?.anggota.find((a) => a.kaderId === L2.id)?.tanggalMasuk])
  gx = r.data.data
  r = await call(ADM, `/api/khos/${GX.id}/anggota`, 'POST', { version: gx.version, tambah: [L3.id] })
  check('11.10 Tanpa tanggal masuk -> hari ini', [200, today], [r.status, r.data.data?.anggota.find((a) => a.kaderId === L3.id)?.tanggalMasuk])
  const base = { materiId: MATERI.id, metode: 'Offline' }
  r = await call(M1, `/api/khos/${GX.id}/pertemuan`, 'POST', { ...base, tanggal: '2025-08-20', absensi: { [L1.id]: 'Hadir' } })
  check('11.11 Pertemuan lampau: hanya anggota yang sudah masuk (L1)', [201, 1], [r.status, r.data.data?.pertemuan[0]?.rekap.hadir])
  r = await call(M1, `/api/khos/${GX.id}/pertemuan`, 'POST', { ...base, tanggal: '2025-08-27', absensi: { [L1.id]: 'Hadir', [L2.id]: 'Hadir' } })
  check('11.12 Menyertakan anggota yang belum masuk -> 400', 400, r.status)
  r = await call(M1, `/api/khos/${GX.id}/pertemuan`, 'POST', { ...base, tanggal: '2025-10-01', absensi: { [L1.id]: 'Hadir', [L2.id]: 'Izin' } })
  check('11.13 Pertemuan sesudah L2 masuk: L1 & L2 wajib, L3 tidak', [201, 2], [r.status, Object.keys(r.data.data?.pertemuan[0]?.absensi || {}).length])
  r = await call(M1, `/api/khos/${GX.id}/pertemuan`, 'POST', { ...base, tanggal: '2025-07-15', absensi: {} })
  check('11.14 Pertemuan sebelum tanggal mulai -> 400', 400, r.status)
  gx = (await call(ADM, `/api/khos/${GX.id}`)).data.data
  check('11.15 Tanggal mulai tidak boleh sesudah data pertama', 400, (await call(ADM, `/api/khos/${GX.id}`, 'PATCH', { version: gx.version, tanggalMulai: '2025-08-25' })).status)
  r = await call(ADM, `/api/khos/${GX.id}`, 'PATCH', { version: gx.version, tanggalMulai: '2025-06-01' })
  check('11.16 Tanggal mulai dimajukan ke lebih awal -> 200', [200, '2025-06-01'], [r.status, r.data.data?.tanggalMulai])
  const rw = (await call(ADM, `/api/kader/${L2.id}/riwayat-mk`)).data.data
  check('11.17 Riwayat kader: komisariat kelompok lengkap', `${KOM3}, ${KOM1}`, rw.khos[0]?.komisariat)

  // Kelompok Selesai: daftar komisariat ikut terkunci.
  r = await call(ADM, `/api/khos/${GX.id}/selesai`, 'POST', { version: r.data.data.version, alasan: 'Uji' })
  check('11.18 Selesai', 200, r.status)
  check('11.19 Trigger: ubah komisariat kelompok Selesai', 'SIPEKA_INVARIANT', await tryErr('DELETE FROM khos_kelompok_komisariat WHERE kelompok_id=?', GX.id))
  check('11.20 Trigger: update baris komisariat langsung', 'SIPEKA_INVARIANT', await tryErr("UPDATE khos_kelompok_komisariat SET urutan = 9 WHERE kelompok_id=?", GX.id))
}

console.table(rows.map(({ Test, Expected, Actual, Result }) => ({ Test: Test.slice(0, 60), Expected: Expected.slice(0, 22), Actual: Actual.slice(0, 22), Result })))
const pass = rows.filter((r) => r.Result === 'PASS').length
console.log(`\nRESULT: ${pass}/${rows.length} PASS`)
for (const r of rows.filter((x) => x.Result === 'FAIL')) console.log('FAIL:', r)
await dispose()
process.exit(pass === rows.length ? 0 : 1)
