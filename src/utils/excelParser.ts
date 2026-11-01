import * as XLSX from 'xlsx';
import { AktaInput, BentukDokumen, MonthlyReportMetadata, MonthlyReportRow } from '../types';
import {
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


/**
 * Format proper name for notarial parties, converting ALL-CAPS to Title Case
 * while preserving legal titles and common acronyms/surnames (NST, SH, SE, PT, CV, etc.)
 */
export function formatProperName(rawName: string): string {
  if (!rawName) return '';
  const clean = String(rawName).trim().replace(/\s+/g, ' ');
  const acronyms = new Set([
    'PT', 'PT.', 'CV', 'CV.', 'TBK', 'TBK.', 'BRI', 'BCA', 'BNI', 'BSI',
    'BPR', 'BFI', 'BAF', 'ACA', 'FIF', 'ACC', 'NST', 'SH', 'MKN', 'MH',
    'SE', 'MM', 'SI', 'KOM', 'IR', 'DR', 'DRA', 'DRS'
  ]);

  return clean
    .split(' ')
    .map(word => {
      const upper = word.toUpperCase();
      if (acronyms.has(upper) || (word.length <= 3 && word === upper && !['DAN', 'BIN', 'BINTI', 'VAN'].includes(upper))) {
        return upper;
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

/**
 * Parser khusus untuk Template Excel Jaminan Fidusia
 * Format kolom:
 * No | Tanggal Akta | Jam Akta | Pihak 1 (Title) | Pihak 1 (Nama) | Persetujuan/Debitur (Title) | Persetujuan/Debitur (Nama) | Pihak 2 (Title) | Pihak 2 (Nama) | Persetujuan (Title) | Persetujuan (Nama) | qq
 */
export function parseFidusiaExcel(file: File): Promise<AktaInput[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];

        // Baca sebagai 2D array baris mentah untuk fleksibilitas membaca sub-kolom
        const rawRows: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });

        if (!rawRows || rawRows.length < 2) {
          throw new Error('File Excel tidak memiliki baris data atau kosong.');
        }

        // Deteksi baris header (mencari baris yang mengandung 'tanggal' atau 'pihak')
        let headerRowIdx = 0;
        for (let i = 0; i < Math.min(rawRows.length, 5); i++) {
          const rowText = rawRows[i].map(c => String(c).toLowerCase()).join(' ');
          if (rowText.includes('tanggal') || rowText.includes('pihak') || rowText.includes('debitur')) {
            headerRowIdx = i;
            break;
          }
        }

        const dataRows = rawRows.slice(headerRowIdx + 1);
        const mappedList: AktaInput[] = [];

        for (let r = 0; r < dataRows.length; r++) {
          const row = dataRows[r];
          if (!row || row.length === 0) continue;

          // Ekstraksi nilai kolom berdasarkan posisi index
          // 0: No
          // 1: Tanggal Akta (misal "15-10-2026")
          // 2: Jam Akta (misal "09.00" atau "09:00")
          // 3: Pihak 1 Title (misal "Tuan")
          // 4: Pihak 1 Nama (misal "ARDI")
          // 5: Persetujuan P1 Title (misal "Nyonya")
          // 6: Persetujuan P1 Nama (misal "DESI")
          // 7: Pihak 2 Title (misal "Tuan")
          // 8: Pihak 2 Nama (misal "YOVIE SETIAWAN")
          // 9: Persetujuan P2 Title (misal "Nyonya")
          // 10: Persetujuan P2 Nama (misal "VANIA")
          // 11: qq Finance (misal "PT. Federal Internasional Finance")

          const rawTanggal = row[1];
          const rawJam = row[2];
          const p1Title = String(row[3] || '').trim();
          const p1Name = formatProperName(String(row[4] || ''));
          const persetujuanP1Title = String(row[5] || '').trim();
          const persetujuanP1Name = formatProperName(String(row[6] || ''));

          const p2Title = String(row[7] || '').trim();
          const p2Name = formatProperName(String(row[8] || ''));
          const persetujuanP2Title = String(row[9] || '').trim();
          const persetujuanP2Name = formatProperName(String(row[10] || ''));
          const qqFinance = String(row[11] || '').trim();

          // Lewati baris kosong tanpa nama pihak 1 dan tanpa tanggal
          if (!p1Name && !rawTanggal) continue;

          const tanggalIso = parseExcelDateToIso(rawTanggal);
          const jamFormat = parseExcelTimeToFormat(rawJam);

          // 1. Susun Pihak 1 (Debitur / Pemberi Fidusia)
          let pihak1Text = [p1Title, p1Name].filter(Boolean).join(' ');
          if (persetujuanP1Name) {
            const persetujuanP1Full = [persetujuanP1Title, persetujuanP1Name].filter(Boolean).join(' ');
            pihak1Text += ` (dengan persetujuan ${persetujuanP1Full})`;
          }

          // 2. Susun Pihak 2 (Kreditur / Penerima Fidusia / Finance)
          let pihak2Text = [p2Title, p2Name].filter(Boolean).join(' ');
          if (persetujuanP2Name) {
            const persetujuanP2Full = [persetujuanP2Title, persetujuanP2Name].filter(Boolean).join(' ');
            pihak2Text += ` bersama-sama dengan ${persetujuanP2Full}`;
          }
          if (qqFinance) {
            pihak2Text += ` q.q. ${qqFinance}`;
          }

          // Format komparisi 2 Pihak Terstruktur
          const paraPihak = `1. ${pihak1Text}\n2. ${pihak2Text}`;

          // Judul Akta Otomatis
          const financeLabel = qqFinance || 'Lembaga Pembiayaan';
          const namaAkta = "Jaminan Fidusia";

          mappedList.push({
            tanggal_akta: tanggalIso,
            jam_akta: jamFormat,
            nama_akta: namaAkta,
            jenis_akta: 'Jaminan Fidusia',
            para_pihak: paraPihak,
            sifat_akta: 'Fidusia',
            bentuk_dokumen: 'Minuta' as BentukDokumen
          });
        }

        if (mappedList.length === 0) {
          throw new Error('Tidak ada data akta fidusia yang valid ditemukan dalam file Excel.');
        }

        resolve(mappedList);
      } catch (err: any) {
        reject(new Error(err?.message || 'Gagal memproses file Excel Jaminan Fidusia.'));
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

/**
 * Download template Excel khusus Jaminan Fidusia dengan 12 kolom dan jeda 2 menit
 */
export function downloadFidusiaExcelTemplate(): void {
  const headers = [
    'No',
    'Tanggal Akta',
    'Jam Akta',
    'Pihak 1 (Title)',
    'Pihak 1 (Nama)',
    'Persetujuan/Debitur (Title)',
    'Persetujuan/Debitur (Nama)',
    'Pihak 2 (Title)',
    'Pihak 2 (Nama)',
    'Persetujuan (Title)',
    'Persetujuan (Nama)',
    'qq'
  ];

  const fidusiaRows = [
    ['1', '15-10-2026', '09.00', 'Tuan', 'ARDI', 'Nyonya', 'DESI', 'Tuan', 'YOVIE SETIAWAN', '', '', 'PT. Federal Internasional Finance'],
    ['2', '15-10-2026', '09.02', 'Nyonya', 'LUNA', 'Tuan', 'ANDRE', 'Tuan', 'ADHIA', 'Nyonya', 'VANIA', 'BCA Finance'],
    ['3', '15-10-2026', '09.04', 'Nona', 'SANTI', 'Tuan', 'LUKMAN', 'Tuan', 'YOVIE SETIAWAN', '', '', 'Astra'],
    ['4', '15-10-2026', '09.06', 'Nyonya', 'SITI JUHENI', 'Tuan', 'JUMADI', 'Tuan', 'ADHIA', 'Nyonya', 'VANIA', 'Adira Finance'],
    ['5', '15-10-2026', '09.08', 'Tuan', 'MASAYOSHI ALAMSYAH PUTRA NST', '', '', 'Tuan', 'YOVIE SETIAWAN', '', '', 'Mandiri Finance'],
    ['6', '15-10-2026', '09.10', 'Nyonya', 'WARYETI', '', '', 'Tuan', 'ADHIA', 'Nyonya', 'VANIA', 'BPR'],
    ['7', '15-10-2026', '09.12', 'Nyonya', 'WIWIN INDRAWATI', 'Tuan', 'MOH RIFAIS', 'Tuan', 'YOVIE SETIAWAN', '', '', 'BFI'],
    ['8', '15-10-2026', '09.14', 'Tuan', 'WENDI PETRA SIJABAT', 'Tuan', 'JEFRY ELI VERTON SIJABAT', 'Tuan', 'ADHIA', 'Nyonya', 'VANIA', 'ACA'],
    ['9', '15-10-2026', '09.16', 'Tuan', 'MUHAMMAD SAPII', '', '', 'Tuan', 'YOVIE SETIAWAN', '', '', 'BSI'],
    ['10', '15-10-2026', '09.18', 'Tuan', 'BENGET PARULIAN NAIBAHO', '', '', 'Tuan', 'ADHIA', 'Nyonya', 'VANIA', 'BAF']
  ];

  const wsData = [headers, ...fidusiaRows];
  const ws = XLSX.utils.aoa_to_sheet(wsData);

  // Set column widths
  ws['!cols'] = [
    { wch: 6 },  // No
    { wch: 14 }, // Tanggal
    { wch: 10 }, // Jam
    { wch: 12 }, // P1 Title
    { wch: 28 }, // P1 Nama
    { wch: 16 }, // Persetujuan Title
    { wch: 24 }, // Persetujuan Nama
    { wch: 12 }, // P2 Title
    { wch: 24 }, // P2 Nama
    { wch: 14 }, // Persetujuan Title
    { wch: 20 }, // Persetujuan Nama
    { wch: 34 }  // qq
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Batch Jaminan Fidusia');
  XLSX.writeFile(wb, 'Template_Batch_Jaminan_Fidusia.xlsx');
}

import { generateStyledReportExcel } from './excelReportGenerator';

export async function exportReportToExcel(metadata: MonthlyReportMetadata, rows: MonthlyReportRow[]): Promise<void> {
  return generateStyledReportExcel(metadata, rows);
}
