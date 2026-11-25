import { Akta, AktaClassificationMeta, BentukDokumen } from './akta';

export type BatchStatus = 'STAGED' | 'VALIDATED' | 'COMMITTED' | 'REJECTED';

export type BatchRowValidationStatus = 'PENDING' | 'VALID' | 'INVALID';

export type BatchClassificationMeta = AktaClassificationMeta;

export interface BatchItemData {
  tanggal_akta: string;
  jam_akta: string;
  nama_akta: string;
  jenis_akta: string;
  para_pihak: string;
  sifat_akta: string;
  bentuk_dokumen: BentukDokumen;
  classification?: BatchClassificationMeta;
}

export interface BatchStagingRow {
  id: string;
  batch_id: string;
  row_no: number;
  data: BatchItemData;
  validation_status: BatchRowValidationStatus;
  validation_message?: string | null;
}

export interface BatchLog {
  id: string;
  batch_code: string;
  filename: string;
  total_records: number;
  valid_records: number;
  invalid_records: number;
  status: BatchStatus;
  error_summary?: Record<string, any> | null;
  test_run_id?: string | null;
  uploaded_by: string;
  uploaded_by_name?: string;
  uploaded_at: string;
  committed_at?: string | null;
}

export interface BatchCommitResult {
  success: boolean;
  persistedTo?: 'SUPABASE' | 'LOCAL_STORAGE';
  batch_id: string;
  batch_code: string;
  committed_count: number;
  first_repertorium_no?: number;
  last_repertorium_no?: number;
  first_akta_no?: number;
  last_akta_no?: number;
  message?: string;
  errors?: { row_no: number; message: string }[];
  deeds?: Akta[];
}