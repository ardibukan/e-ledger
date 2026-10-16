import { AktaStatus } from './akta';

export interface RepertoriumRecord {
  id: string;
  nomor_repertorium: number;
  akta_id: string;
  nomor_akta: number;
  tanggal_akta: string;
  nama_akta: string;
  para_pihak: string;
  status: AktaStatus;
  created_at: string;
}

export interface CounterRepertorium {
  id: number; // Always 1
  last_number: number;
  last_waktu_akta: string | null;
  updated_at: string;
}

export interface CounterAktaBulanan {
  periode: string; // 'YYYY-MM-01'
  last_number: number;
}
