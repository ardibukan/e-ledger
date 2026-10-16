import * as XLSX from 'xlsx';
import { AktaInput, BentukDokumen, MonthlyReportMetadata, MonthlyReportRow } from '../types';

export function parseExcelOrCsv(file: File): Promise<AktaInput[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const rawJson: any[] = XLSX.utils.sheet_to_json(worksheet, { defval: '' });

        const mapped: AktaInput[] = rawJson.map((row) => {
          // Normalize column headers
          const tanggal = String(row['Tanggal Akta'] || row['tanggal_akta'] || row['tanggal'] || '').trim();
          let jam = String(row['Jam Akta'] || row['jam_akta'] || row['jam'] || '').trim();
          if (jam.length === 5 && !jam.includes(':')) {
            // handle raw formats if any
          }
          const nama = String(row['Nama Akta'] || row['nama_akta'] || row['judul'] || '').trim();
          const jenis = String(row['Jenis Akta'] || row['jenis_akta'] || row['kategori'] || 'Lainnya').trim();
          const pihak = String(row['Para Pihak'] || row['para_pihak'] || row['pihak'] || '').trim();
          const sifat = String(row['Sifat Akta'] || row['sifat_akta'] || nama).trim();
          let bentuk = String(row['Bentuk Dokumen'] || row['bentuk_dokumen'] || 'Minuta').trim();
          if (!['Minuta', 'Grosse', 'Salinan'].includes(bentuk)) {
            bentuk = 'Minuta';
          }

          return {
            tanggal_akta: tanggal,
            jam_akta: jam,
            nama_akta: nama,
            jenis_akta: jenis,
            para_pihak: pihak,
            sifat_akta: sifat,
            bentuk_dokumen: bentuk as BentukDokumen
          };
        }).filter(item => item.nama_akta || item.tanggal_akta);

        resolve(mapped);
      } catch (err) {
        reject(new Error('Gagal memproses file. Pastikan format Excel (.xlsx, .xls) atau CSV valid.'));
      }
    };

    reader.onerror = () => reject(new Error('Gagal membaca file dari disk.'));
    reader.readAsArrayBuffer(file);
  });
}

export function downloadSampleExcelTemplate(): void {
  const sampleData = [
    {
      'Tanggal Akta': '2026-10-15',
      'Jam Akta': '09:00',
      'Nama Akta': 'Akta Jual Beli Tanah dan Bangunan No. 4',
      'Jenis Akta': 'Peralihan Hak/Pertanahan',
      'Para Pihak': 'Haji Budi Santoso (Penjual) dan Ir. Siti Aminah (Pembeli)',
      'Sifat Akta': 'Jual Beli',
      'Bentuk Dokumen': 'Minuta'
    },
    {
      'Tanggal Akta': '2026-10-15',
      'Jam Akta': '09:20',
      'Nama Akta': 'Pendirian PT Cirebon Makmur Abadi',
      'Jenis Akta': 'Badan Usaha/Organisasi',
      'Para Pihak': 'Drs. Supriyanto dan Dra. Wahyuni',
      'Sifat Akta': 'Pendirian PT',
      'Bentuk Dokumen': 'Minuta'
    },
    {
      'Tanggal Akta': '2026-10-15',
      'Jam Akta': '09:45',
      'Nama Akta': 'Akta Pemberian Hak Tanggungan (APHT) Bank Mandiri',
      'Jenis Akta': 'Jaminan/Perbankan',
      'Para Pihak': 'PT Cirebon Makmur Abadi (Debitur) dan PT Bank Mandiri (Persero) Tbk (Kreditur)',
      'Sifat Akta': 'APHT',
      'Bentuk Dokumen': 'Minuta'
    }
  ];

  const ws = XLSX.utils.json_to_sheet(sampleData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template Batch Akta');
  XLSX.writeFile(wb, 'Template_Input_Batch_Akta_Rekapta.xlsx');
}

export function exportReportToExcel(metadata: MonthlyReportMetadata, rows: MonthlyReportRow[]): void {
  const headerInfo = [
    ['LAPORAN BULANAN BUKU DAFTAR AKTA (REPERTORIUM)'],
    [`Kantor Notaris & PPAT: ${metadata.namaNotaris}`],
    [`Wilayah Kerja: ${metadata.jabatan}`],
    [`Periode: ${metadata.periodeBulanTahun}`],
    [`Total Akta: ${metadata.totalAkta} (Aktif: ${metadata.totalAktif}, Batal: ${metadata.totalBatal})`],
    [] // Blank line
  ];

  const tableHeaders = [
    'No. Urut (Repertorium)',
    'No. Bulanan (Akta)',
    'Tanggal Akta',
    'Sifat Akta (Judul Akta)',
    'Nama Penghadap dan/atau yang Diwakili/Kuasa',
    'Status'
  ];

  const tableData = rows.map(r => [
    r.nomor_urut,
    r.nomor_bulanan,
    r.tanggal_akta,
    r.sifat_akta,
    r.nama_penghadap,
    r.is_batal ? 'BATAL' : 'AKTIF'
  ]);

  const ws = XLSX.utils.aoa_to_sheet([...headerInfo, tableHeaders, ...tableData]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `Rekap_${metadata.periodeBulanTahun.replace(' ', '_')}`);
  XLSX.writeFile(wb, `Laporan_Repertorium_${metadata.periodeBulanTahun.replace(' ', '_')}.xlsx`);
}
