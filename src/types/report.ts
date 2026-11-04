export interface MonthlyReportRow {
  nomor_urut: number | string; // nomor repertorium (e.g. 1234 or '1234a')
  nomor_bulanan: number | string; // nomor akta (e.g. 102 or '102a')
  tanggal_akta: string; // 'DD/MM/YYYY'
  sifat_akta: string; // nama / judul akta
  nama_penghadap: string; // para pihak atau kuasa
  is_batal: boolean;
  keterangan?: string;
}

export interface MonthlyReportMetadata {
  periodeBulanTahun: string; // e.g. "Oktober 2026"
  periodeDate: string; // '2026-10-01'
  namaNotaris: string; // "LIA AMALIA, S.H."
  jabatan: string; // "Notaris & PPAT Kota Cirebon"
  alamatKantor: string;
  totalAkta: number;
  totalAktif: number;
  totalBatal: number;
  nomorAwalRepertorium: number | string;
  nomorAkhirRepertorium: number | string;
  nomorAwalAkta: number | string;
  nomorAkhirAkta: number | string;
  tanggalCetak: string;
  tanggalWasiat?: string; // Format DD/MM/YYYY or YYYY-MM-DD
  jumlahWasiat?: number;  // Count of Wasiat deeds (default: 0)
}