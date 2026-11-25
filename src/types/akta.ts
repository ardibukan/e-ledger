export type AktaStatus = 'AKTIF' | 'BATAL';

export type BentukDokumen = 'Minuta' | 'Grosse' | 'Salinan';

export interface AktaClassificationMeta {
  category_id: string | null;
  dashboard_group: 'CORP' | 'FIN' | 'OBL' | 'PROP' | 'FAM' | 'LEGAL' | 'RELAAS' | 'OTHER';
  jenis_akta_snapshot: string;
  status: 'AUTO' | 'REVIEW' | 'OUT_OF_SCOPE' | 'UNKNOWN' | 'MANUAL_OVERRIDE';
  match_method: 'EXACT_CANONICAL' | 'SCORING_ENGINE' | 'FUZZY_CANONICAL' | 'OUT_OF_SCOPE_RULE' | 'MANUAL' | 'NONE';
  confidence: number;
  dictionary_version: string;
  is_manual_override: boolean;
  alasan_koreksi?: string | null;
}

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
  classification?: AktaClassificationMeta;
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
  classification?: AktaClassificationMeta;
}

export interface AktaCorrectionInput {
  nama_akta?: string;
  jenis_akta?: string;
  para_pihak?: string;
  sifat_akta?: string;
  bentuk_dokumen?: BentukDokumen;
  classification?: AktaClassificationMeta;
}

export interface AktaCancellationInput {
  akta_id: string;
  alasan_pembatalan: string;
}

export interface AktaKhusus {
  id: string;
  nomor_akta: string; // e.g. '102a', '15 bis'
  periode: string; // 'YYYY-MM-01'
  nomor_repertorium: string; // e.g. '1234a', '95073a'
  tanggal_akta: string; // 'YYYY-MM-DD'
  jam_akta: string; // 'HH:MM'
  waktu_akta: string; // 'YYYY-MM-DDTHH:MM:SS'
  nama_akta: string;
  jenis_akta: string;
  para_pihak: string;
  sifat_akta: string;
  classification?: AktaClassificationMeta;
  bentuk_dokumen: BentukDokumen;
  status: AktaStatus;
  alasan_khusus: string;
  created_by: string;
  created_by_name: string;
  created_at: string;
  committed_at: string;
  updated_at: string;
  is_khusus?: boolean;
}

export interface AktaKhususInput {
  nomor_akta: string;
  nomor_repertorium: string;
  tanggal_akta: string;
  jam_akta: string;
  nama_akta: string;
  jenis_akta: string;
  classification?: AktaClassificationMeta;
  para_pihak: string;
  sifat_akta: string;
  bentuk_dokumen: BentukDokumen;
  alasan_khusus: string;
}