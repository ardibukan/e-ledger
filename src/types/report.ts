export interface MonthlyReportRow {
  nomor_urut: number; // nomor repertorium
  nomor_bulanan: number; // nomor akta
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
  nomorAwalRepertorium: number;
  nomorAkhirRepertorium: number;
  nomorAwalAkta: number;
  nomorAkhirAkta: number;
  tanggalCetak: string;
}
