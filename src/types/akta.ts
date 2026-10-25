export type AktaStatus = 'AKTIF' | 'BATAL';

export type BentukDokumen = 'Minuta' | 'Grosse' | 'Salinan';

export interface Akta {
  id: string;
  nomor_akta: number;
  periode: string; // 'YYYY-MM-01'
  nomor_repertorium: number;
  tanggal_akta: string; // 'YYYY-MM-DD'
  jam_akta: string; // 'HH:MM'
  waktu_akta: string; // 'YYYY-MM-DDTHH:MM:SS'
  nama_akta: string;
  jenis_akta: string;
  para_pihak: string;
  sifat_akta: string;
  bentuk_dokumen: BentukDokumen;
  status: AktaStatus;
  alasan_pembatalan?: string | null;
  batch_id?: string | null;
  test_run_id?: string | null;
  created_by: string;
  created_by_name?: string;
  cancelled_by?: string | null;
  cancelled_by_name?: string | null;
  created_at: string;
  committed_at: string;
  updated_at: string;
}

export interface AktaInput {
  tanggal_akta: string;
  jam_akta: string;
  nama_akta: string;
  jenis_akta: string;
  para_pihak: string;
  sifat_akta: string;
  bentuk_dokumen: BentukDokumen;
}

export interface AktaCorrectionInput {
  nama_akta?: string;
  jenis_akta?: string;
  para_pihak?: string;
  sifat_akta?: string;
  bentuk_dokumen?: BentukDokumen;
}

export interface AktaCancellationInput {
  akta_id: string;
  alasan_pembatalan: string;
}