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
          let jenis = String(row['Jenis Akta'] || row['jenis_akta'] || row['kategori'] || '').trim();
          if (!jenis) {
            // Auto-classify from nama akta keywords
            const lowerNama = nama.toLowerCase();
            if (lowerNama.includes('jual beli') || lowerNama.includes('hibah') || lowerNama.includes('apht') || lowerNama.includes('skmht') || lowerNama.includes('tanah')) {
              jenis = 'Peralihan Hak/Pertanahan';
            } else if (lowerNama.includes('pt') || lowerNama.includes('cv') || lowerNama.includes('yayasan') || lowerNama.includes('anggaran dasar') || lowerNama.includes('badan')) {
              jenis = 'Badan Usaha/Organisasi';
            } else if (lowerNama.includes('fidusia') || lowerNama.includes('gadai') || lowerNama.includes('hutang') || lowerNama.includes('bank') || lowerNama.includes('jaminan')) {
              jenis = 'Jaminan/Perbankan';
            } else if (lowerNama.includes('kuasa') || lowerNama.includes('perjanjian') || lowerNama.includes('sewa')) {
              jenis = 'Perjanjian & Kuasa';
            } else if (lowerNama.includes('kawin') || lowerNama.includes('wasiat') || lowerNama.includes('waris')) {
              jenis = 'Keluarga & Lainnya';
            } else {
              jenis = 'Lainnya / Umum';
            }
          }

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
      'Sifat Akta': 'Jual Beli',
      'Para Pihak': '1. Haji Budi Santoso (Penjual); 2. Ir. Siti Aminah (Pembeli)'
    },
    {
      'Tanggal Akta': '2026-10-15',
      'Jam Akta': '09:20',
      'Nama Akta': 'Pendirian PT Cirebon Makmur Abadi',
      'Sifat Akta': 'Pendirian PT',
      'Para Pihak': '1. Drs. Supriyanto, selaku Direktur Utama; 2. Dra. Wahyuni, dengan persetujuan Komisaris'
    },
    {
      'Tanggal Akta': '2026-10-15',
      'Jam Akta': '09:45',
      'Nama Akta': 'Akta Pemberian Hak Tanggungan (APHT) Bank Mandiri',
      'Sifat Akta': 'APHT',
      'Para Pihak': '1. PT Cirebon Makmur Abadi q.q. Drs. Supriyanto; 2. PT Bank Mandiri (Persero) Tbk'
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