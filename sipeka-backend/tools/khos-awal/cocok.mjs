/**
 * SIPEKA Tahap 4 langkah 2 — mencocokkan nama Pemandu (teks di kolom "Pemandu"
 * Excel) dengan kader di database, lalu menyusun USULAN kelompok MK Khos.
 *
 * Keputusan Product Owner: usulan (cocok persis / mirip) ditulis ke file
 * privat dan DIKONFIRMASI pemilik; tidak ada tebakan otomatis. Satu-satunya isian
 * otomatis: nama sumber cocok PERSIS dengan tepat SATU Pemandu operasional.
 *
 * Fungsi murni (tanpa I/O) agar dapat diuji dengan data tiruan.
 */

// Sapaan/gelar yang sering mendahului nama panggilan di kolom Pemandu.
const SAPAAN = new Set(['akh', 'akhi', 'ukh', 'ukhti', 'mas', 'mba', 'mbak', 'kak', 'kakak', 'bang', 'ust', 'ustadz', 'ustadzah', 'pak', 'bu', 'sdr', 'sdri'])

export function normalNama(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter((t) => t && !SAPAAN.has(t))
    .join(' ')
}

function levenshtein(a, b) {
  const m = a.length
  const n = b.length
  if (!m) return n
  if (!n) return m
  let prev = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    const cur = [i]
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[n]
}

/**
 * Skor kemiripan 0..1 beserta alasan (untuk ditampilkan ke pemilik).
 * 1.00 persis | 0.85 semua kata sumber ada di nama kandidat (nama tidak lengkap)
 * 0.75 ejaan sangat mirip | 0.60 kata pertama sama
 */
export function skorNama(sumber, kandidat) {
  const a = normalNama(sumber)
  const b = normalNama(kandidat)
  if (!a || !b) return { skor: 0 }
  if (a === b) return { skor: 1, alasan: 'persis' }
  const ta = a.split(' ')
  const tb = b.split(' ')
  if (ta.every((t) => tb.includes(t))) return { skor: 0.85, alasan: 'nama tidak lengkap' }
  const rasio = 1 - levenshtein(a, b) / Math.max(a.length, b.length)
  if (rasio >= 0.8) return { skor: 0.75, alasan: 'ejaan mirip' }
  if (ta[0] === tb[0] && ta[0].length >= 3) return { skor: 0.6, alasan: 'kata pertama sama' }
  return { skor: 0 }
}

/**
 * @param {Array<{id, pemanduSumber}>} peta  baris peta-id hasil impor
 * @param {Array<{id, nama, komisariat, jenjang, statusKader, pemanduAktif, kelompokAktif}>} kader  kondisi database saat ini
 * @returns {Array} satu usulan per nama Pemandu sumber (dinormalisasi)
 */
export function susunUsulan(peta, kader, { tanggal, maksKandidat = 5 } = {}) {
  const byId = new Map(kader.map((k) => [k.id, k]))

  // Kandidat Pemandu: kader operasional AB2/AB3, ATAU berjenjang kosong (termasuk
  // baris "Pemandu/Instruktur" di kolom Jenjang Excel yang diimpor tanpa jenjang).
  // Peran/jenjang yang belum lengkap ditandai; AB1 tidak mungkin menjadi Pemandu.
  const kandidatPool = kader.filter((k) => k.statusKader !== 'Mutasi' && (['AB2', 'AB3'].includes(k.jenjang) || !k.jenjang))

  const grup = new Map()

  for (const p of peta) {
    if (!p.pemanduSumber) continue
    const kunci = normalNama(p.pemanduSumber)
    if (!kunci) continue
    if (!grup.has(kunci)) grup.set(kunci, { sumber: p.pemanduSumber, varian: new Set(), menteeIds: [] })
    const g = grup.get(kunci)
    g.varian.add(p.pemanduSumber)
    g.menteeIds.push(p.id)
  }

  return [...grup.values()]
    .map((g) => {
      const kandidat = kandidatPool
        .map((k) => ({ ...k, ...skorNama(g.sumber, k.nama) }))
        .filter((k) => k.skor > 0)
        .sort((x, y) => y.skor - x.skor || Number(y.pemanduAktif) - Number(x.pemanduAktif) || x.nama.localeCompare(y.nama))
        .slice(0, maksKandidat)

      const persis = kandidat.filter((k) => k.skor === 1)
      const persisAktif = persis.filter((k) => k.pemanduAktif)

      let pilihan = null
      let catatan

      if (persis.length === 1 && persisAktif.length === 1) {
        pilihan = persisAktif[0]
        catatan = 'Cocok persis dengan satu Pemandu aktif. Periksa, lalu biarkan atau ubah.'
      } else if (persis.length > 1) {
        catatan = `Ada ${persis.length} kader bernama sama persis. Pilih ID yang benar.`
      } else if (persis.length === 1) {
        catatan = persis[0].jenjang
          ? 'Cocok persis, tetapi peran Pemandu belum aktif. Aktifkan perannya di aplikasi (Edit Kader), lalu jalankan ulang usulan.'
          : 'Cocok persis, tetapi jenjang kader ini masih kosong. Di aplikasi (Edit Kader): isi jenjang AB2/AB3 & aktifkan peran Pemandu, lalu jalankan ulang usulan.'
      } else if (kandidat.length) {
        catatan = 'Tidak ada yang cocok persis; lihat kandidat mirip. Isi ID bila yakin.'
      } else {
        catatan = 'Tidak ditemukan di data kader (AB2/AB3 atau jenjang kosong). Mungkin nama panggilan, atau Pemandu tidak tercatat di Dataset Kader 2026.'
      }

      const mentee = g.menteeIds.map((id) => {
        const k = byId.get(id)
        let lewati = null
        if (!k) lewati = 'Tidak ditemukan di database'
        else if (k.statusKader === 'Mutasi') lewati = 'Mutasi'
        else if (k.kelompokAktif) lewati = 'Sudah di kelompok aktif'
        return { id, nama: k?.nama ?? null, komisariat: k?.komisariat ?? null, statusKader: k?.statusKader ?? null, lewati }
      })

      return {
        sumber: g.sumber,
        varian: [...g.varian],
        jumlahMentee: mentee.length,
        jumlahBisaMasuk: mentee.filter((m) => !m.lewati).length,
        mentee,
        kandidat,
        pilihanId: pilihan?.id ?? null,
        buat: pilihan ? 'Ya' : '',
        namaKelompok: `MK Khos ${pilihan?.nama ?? g.sumber}`,
        komisariat: pilihan?.komisariat ?? '',
        tanggalMulai: tanggal,
        catatan,
      }
    })
    .sort((a, b) => b.jumlahMentee - a.jumlahMentee || a.sumber.localeCompare(b.sumber))
}
