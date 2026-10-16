import { Akta } from '../../types';

export const NOTARY_OFFICE_CONFIG = {
  appName: 'E-LEDGER REKAPTA',
  fullName: 'LIA AMALIA, S.H.',
  roleTitle: 'Notaris & PPAT Kota Cirebon',
  decreeNumber: 'SK Menteri Kehakiman dan HAM RI No. C-184.HT.03.01-Th.2008',
  address: 'Jl. Siliwangi No. 88, Kesenden, Kec. Kejaksan, Kota Cirebon, Jawa Barat 45121',
  phone: '(0231) 208899',
  email: 'notaris.liaamalia@rekapta.legal'
};

export const INITIAL_MIGRATION_BASELINE = {
  periodMonth: 'September 2026',
  periodDate: '2026-09-01',
  lastNumberAktaSeptember: 84, // Akta terakhir September 2026 adalah nomor 84
  lastNumberRepertoriumSeptember: 1850, // Repertorium kumulatif per akhir Sept adalah 1850
  lastDeedTimestamp: '2026-09-30T16:30:00', // Waktu akta terakhir bulan September
};

export const DEFAULT_DEED_CATEGORIES = [
  { id: 'cat-1', name: 'Peralihan Hak/Pertanahan', keywords: ['jual beli', 'hibah', 'tukar menukar', 'waris', 'apht', 'skmht'] },
  { id: 'cat-2', name: 'Badan Usaha/Organisasi', keywords: ['pendirian pt', 'pendirian cv', 'yayasan', 'firma', 'perubahan anggaran dasar', 'rapat umum pemegang saham', 'rups'] },
  { id: 'cat-3', name: 'Jaminan/Perbankan', keywords: ['fidusia', 'hipotek', 'gadai', 'pengakuan hutang', 'cessie'] },
  { id: 'cat-4', name: 'Perjanjian & Kuasa', keywords: ['perjanjian kerjasama', 'surat kuasa', 'sewa menyewa', 'pernyataan'] },
  { id: 'cat-5', name: 'Keluarga & Lainnya', keywords: ['perjanjian kawin', 'wasiat', 'adopsi', 'pengangkatan anak'] }
];

export const MOCK_SEPTEMBER_2026_DEEDS: Akta[] = [
  {
    id: 'seed-sep-82',
    nomor_akta: 82,
    periode: '2026-09-01',
    nomor_repertorium: 1848,
    tanggal_akta: '2026-09-30',
    jam_akta: '14:00',
    waktu_akta: '2026-09-30T14:00:00',
    nama_akta: 'Akta Jual Beli Tanah No. 82',
    jenis_akta: 'Peralihan Hak/Pertanahan',
    para_pihak: 'Drs. Hendro Wibowo (Penjual) dan Hj. Nurhasanah (Pembeli)',
    sifat_akta: 'Jual Beli',
    bentuk_dokumen: 'Minuta',
    status: 'AKTIF',
    created_by: 'system-migration',
    created_by_name: 'Admin Migrasi',
    created_at: '2026-09-30T14:00:00Z',
    committed_at: '2026-09-30T14:00:00Z',
    updated_at: '2026-09-30T14:00:00Z'
  },
  {
    id: 'seed-sep-83',
    nomor_akta: 83,
    periode: '2026-09-01',
    nomor_repertorium: 1849,
    tanggal_akta: '2026-09-30',
    jam_akta: '15:15',
    waktu_akta: '2026-09-30T15:15:00',
    nama_akta: 'Pendirian CV Sumber Berkah Cirebon',
    jenis_akta: 'Badan Usaha/Organisasi',
    para_pihak: 'Achmad Fauzi dan Linda Kusuma',
    sifat_akta: 'Pendirian CV',
    bentuk_dokumen: 'Minuta',
    status: 'AKTIF',
    created_by: 'system-migration',
    created_by_name: 'Admin Migrasi',
    created_at: '2026-09-30T15:15:00Z',
    committed_at: '2026-09-30T15:15:00Z',
    updated_at: '2026-09-30T15:15:00Z'
  },
  {
    id: 'seed-sep-84',
    nomor_akta: 84,
    periode: '2026-09-01',
    nomor_repertorium: 1850,
    tanggal_akta: '2026-09-30',
    jam_akta: '16:30',
    waktu_akta: '2026-09-30T16:30:00',
    nama_akta: 'Akta Perjanjian Kredit dan APHT Bank Mandiri',
    jenis_akta: 'Jaminan/Perbankan',
    para_pihak: 'PT Pelita Cirebon Energi (Debitur) dan PT Bank Mandiri (Persero) Tbk (Kreditur)',
    sifat_akta: 'APHT',
    bentuk_dokumen: 'Minuta',
    status: 'AKTIF',
    created_by: 'system-migration',
    created_by_name: 'Admin Migrasi',
    created_at: '2026-09-30T16:30:00Z',
    committed_at: '2026-09-30T16:30:00Z',
    updated_at: '2026-09-30T16:30:00Z'
  }
];
