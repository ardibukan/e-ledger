import { Akta } from '../../types';

export const NOTARY_OFFICE_CONFIG = {
  appName: 'E-LEDGER REKAPTA',
  fullName: 'LIA AMALIA, S.H.',
  roleTitle: 'Notaris & PPAT Kota Cirebon',
  decreeNumber: 'SK MENTERI KEHAKIMAN DAN HAM RI, TANGGAL 5 NOPEMBER 2002 NO. C-1701-HT.03.01-TH.2002',
  address: 'Jl. Abiasa I No. 119, Sukapura, Kota Cirebon, Jawa Barat',
  phone: '(0231) 208899',
  email: 'notaris.liaamalia@rekapta.legal'
};

export const INITIAL_MIGRATION_BASELINE = {
  periodMonth: 'Agustus 2026',
  periodDate: '2026-08-01',
  lastNumberAktaAgustus: 537, // Akta terakhir bulan Agustus 2026 adalah nomor 537
  lastNumberRepertoriumAgustus: 95073, // Repertorium kumulatif per 31 Agustus 2026 adalah 95073
  lastDeedTimestamp: '2026-08-31T16:30:00', // Waktu akta terakhir bulan Agustus 2026
};

export const DEFAULT_DEED_CATEGORIES = [
  { id: 'cat-1', name: 'Peralihan Hak/Pertanahan', keywords: ['pengikatan jual beli', 'hibah', 'tukar menukar', 'waris', 'apht', 'skmht'] },
  { id: 'cat-2', name: 'Badan Usaha/Organisasi', keywords: ['pendirian pt', 'pendirian cv', 'perseroan terbatas', 'perubahan', 'masuk', 'keluar','jual beli saham', 'yayasan', 'firma', 'perubahan anggaran dasar', 'rapat umum pemegang saham', 'rups'] },
  { id: 'cat-3', name: 'Jaminan/Perbankan', keywords: ['fidusia', 'hipotek', 'gadai', 'pengakuan hutang', 'cessie'] },
  { id: 'cat-4', name: 'Perjanjian & Kuasa', keywords: ['perjanjian kerjasama', 'surat kuasa', 'sewa menyewa', 'pernyataan'] },
  { id: 'cat-5', name: 'Lainnya', keywords: ['perjanjian kawin', 'wasiat', 'adopsi', 'pengangkatan anak'] }
];

export const MOCK_SEPTEMBER_2026_DEEDS: Akta[] = [
  {
    id: 'seed-sep-01',
    nomor_akta: 1,
    periode: '2026-09-01',
    nomor_repertorium: 95074,
    tanggal_akta: '2026-09-01',
    jam_akta: '09:00',
    waktu_akta: '2026-09-01T09:00:00',
    nama_akta: 'Akta Jual Beli Tanah No. 1',
    jenis_akta: 'Peralihan Hak/Pertanahan',
    para_pihak: 'Drs. Hendro Wibowo (Penjual) dan Hj. Nurhasanah (Pembeli)',
    sifat_akta: 'Jual Beli',
    bentuk_dokumen: 'Minuta',
    status: 'AKTIF',
    created_by: 'system-migration',
    created_by_name: 'Admin Migrasi',
    created_at: '2026-09-01T09:00:00Z',
    committed_at: '2026-09-01T09:00:00Z',
    updated_at: '2026-09-01T09:00:00Z'
  },
  {
    id: 'seed-sep-02',
    nomor_akta: 2,
    periode: '2026-09-01',
    nomor_repertorium: 95075,
    tanggal_akta: '2026-09-01',
    jam_akta: '10:30',
    waktu_akta: '2026-09-01T10:30:00',
    nama_akta: 'Pendirian CV Sumber Berkah Cirebon',
    jenis_akta: 'Badan Usaha/Organisasi',
    para_pihak: 'Achmad Fauzi dan Linda Kusuma',
    sifat_akta: 'Pendirian CV',
    bentuk_dokumen: 'Minuta',
    status: 'AKTIF',
    created_by: 'system-migration',
    created_by_name: 'Admin Migrasi',
    created_at: '2026-09-01T10:30:00Z',
    committed_at: '2026-09-01T10:30:00Z',
    updated_at: '2026-09-01T10:30:00Z'
  },
  {
    id: 'seed-sep-03',
    nomor_akta: 3,
    periode: '2026-09-01',
    nomor_repertorium: 95076,
    tanggal_akta: '2026-09-02',
    jam_akta: '13:00',
    waktu_akta: '2026-09-02T13:00:00',
    nama_akta: 'Akta Perjanjian Kredit dan APHT Bank Mandiri',
    jenis_akta: 'Jaminan/Perbankan',
    para_pihak: 'PT Pelita Cirebon Energi (Debitur) dan PT Bank Mandiri (Persero) Tbk (Kreditur)',
    sifat_akta: 'APHT',
    bentuk_dokumen: 'Minuta',
    status: 'AKTIF',
    created_by: 'system-migration',
    created_by_name: 'Admin Migrasi',
    created_at: '2026-09-02T13:00:00Z',
    committed_at: '2026-09-02T13:00:00Z',
    updated_at: '2026-09-02T13:00:00Z'
  }
];