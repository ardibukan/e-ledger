import * as XLSX from 'xlsx';
import { AktaInput, BentukDokumen, MonthlyReportMetadata, MonthlyReportRow } from '../types';
import {
  parseDateIdToIso,
  sanitizeAndValidateDate,
  parseExcelDateToIso,
  parseExcelDateToId,
  parseExcelTimeToFormat
} from './dateFormatter';
import { extractCellValue } from '../services/migrationService';

export { parseExcelDateToIso, parseExcelDateToId, parseExcelTimeToFormat };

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
          const rawTanggal = extractCellValue(
            row,
            'tanggal_akta',
            'tanggal',
            'tgl_akta',
            'tgl',
            'date'
          );
          const tanggal = parseExcelDateToIso(rawTanggal);

          const rawJam = extractCellValue(
            row,
            'jam_akta',
            'jam',
            'waktu_akta',
            'waktu',
            'time'
          );
          const jam = parseExcelTimeToFormat(rawJam);

          const nama = String(
            extractCellValue(row, 'nama_akta', 'judul_akta', 'nama', 'judul', 'judulakta') ?? ''
          ).trim();
          let jenis = String(
            extractCellValue(row, 'jenis_akta', 'kategori', 'jenis') ?? ''
          ).trim();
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
  // Gunakan format tanggal ID dd-mm-yyyy pada template Excel
  const sampleData = [
    {
      'Tanggal Akta': '15-10-2026',
      'Jam Akta': '09:00',
      'Nama Akta': 'Akta Jual Beli Tanah dan Bangunan No. 4',
      'Para Pihak': '1. Tuan Hendro Cahyono\nNyonya SITI RAHMAWATI\nq.q. PT. JAYA ABADI\n2. Ir. Siti Aminah'
    },
    {
      'Tanggal Akta': '15-10-2026',
      'Jam Akta': '09:20',
      'Nama Akta': 'Pendirian PT Cirebon Makmur Abadi',
      'Para Pihak': '1. Drs. Supriyanto\nDra. Wahyuni\nq.q. PT. MAKMUR ABADI\n2. Tuan Hartono'
    },
    {
      'Tanggal Akta': '15-10-2026',
      'Jam Akta': '09:45',
      'Nama Akta': 'Akta Pemberian Hak Tanggungan (APHT) Bank Mandiri',
      'Para Pihak': '1. PT Cirebon Makmur Abadi q.q. Drs. Supriyanto\n2. PT Bank Mandiri (Persero) Tbk'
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
  XLSX.writeFile(wb, `Laporan_Notaris_${metadata.periodeBulanTahun.replace(' ', '_')}.xlsx`);
}