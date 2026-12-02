import { apiGet } from './client'

/*
 * Monitoring (2G) — semua hanya-baca.
 * Admin: semua komisariat (boleh filter). Member: otomatis komisariat akunnya.
 */

export const getRingkasan = (komisariat) => apiGet('/api/monitoring/ringkasan', { komisariat })

export const listPerhatian = (query) => apiGet('/api/monitoring/perhatian', query)

export const listKelompokTindakLanjut = (komisariat) => apiGet('/api/monitoring/kelompok', { komisariat })

export const getBebanPemandu = (komisariat) => apiGet('/api/monitoring/pemandu', { komisariat })

export const getKandidatLevel = (komisariat) => apiGet('/api/monitoring/kandidat-level', { komisariat })

export const KATEGORI_PERHATIAN = {
  STATUS_KURANG_AKTIF: { label: 'Kurang Aktif', cls: 'bg-amber-50 text-amber-700' },
  STATUS_TIDAK_AKTIF: { label: 'Tidak Aktif', cls: 'bg-red-50 text-red-600' },
  TANPA_PEMANDU: { label: 'Belum punya Pemandu', cls: 'bg-orange-50 text-orange-700' },
  PEMANDU_TIDAK_OPERASIONAL: { label: 'Pemandu tidak operasional', cls: 'bg-orange-50 text-orange-700' },
  KEHADIRAN_RENDAH: { label: 'Alpa 3x berturut MK Khos', cls: 'bg-red-50 text-red-600' },
  BELUM_DIVERIFIKASI: { label: 'Belum diverifikasi', cls: 'bg-slate-100 text-slate-600' },
  JENJANG_KOSONG: { label: 'Jenjang kosong', cls: 'bg-slate-100 text-slate-600' },
}

/** Label alasan kelompok; ambang diambil dari `batas` yang dikirim API. */
export function labelAlasanKelompok(kode, batas = {}) {
  return (
    {
      TANPA_PERTEMUAN: `Tanpa pertemuan > ${batas.hariTanpaPertemuan ?? 30} hari`,
      ANGGOTA_MELEBIHI_BATAS: `Anggota > ${batas.maksAnggotaKelompok ?? 12}`,
      TANPA_ANGGOTA: 'Belum ada anggota',
      PEMANDU_TIDAK_OPERASIONAL: 'Pemandu tidak operasional',
    }[kode] || kode
  )
}
