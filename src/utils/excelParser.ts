import * as XLSX from 'xlsx';
import { Akta, AktaInput, BatchClassificationMeta, BentukDokumen, MonthlyReportMetadata, MonthlyReportRow } from '../types';
import {
  formatDateToId,
  parseExcelDateToIso,
  parseExcelDateToId,
  parseExcelTimeToFormat
} from './dateFormatter';
import { extractCellValue } from '../services/migrationService';

// Helper untuk menyelaraskan kategori & metadata klasifikasi dengan kamus aktif
function buildExcelRowClassification(
  namaAkta: string,
  rawJenisColumn?: string,
  isFidusiaMode = false
): { jenis_akta: string; classification: BatchClassificationMeta } {
  const dict = getActiveDictionarySync();
  const cleanJenisCol = (rawJenisColumn || '').trim();

  // Jika kolom Jenis Akta/Kategori di Excel diisi eksplisit dan cocok dengan kamus
  if (cleanJenisCol && !isFidusiaMode) {
    const matchedManual = dict.find(
      (c) => c.isActive && c.name.toLowerCase() === cleanJenisCol.toLowerCase()
    );
    if (matchedManual || cleanJenisCol.toLowerCase() === 'lainnya / umum') {
      const resolvedName = matchedManual ? matchedManual.name : 'Lainnya / Umum';
      return {
        jenis_akta: resolvedName,
        classification: {
          category_id: matchedManual?.id ?? null,
          dashboard_group: matchedManual ? matchedManual.dashboardGroup : 'OTHER',
          jenis_akta_snapshot: resolvedName,
          status: 'MANUAL_OVERRIDE',
          match_method: 'MANUAL',
          confidence: 100,
          dictionary_version: DICTIONARY_VERSION,
          is_manual_override: true,
          alasan_koreksi: 'Diisi dari kolom kategori berkas Excel/CSV',
        },
      };
    }
  }

  // Klasifikasi otomatis menggunakan classifier deterministic
  const res = classifyNotaryDeed(
    isFidusiaMode ? 'Jaminan Fidusia' : namaAkta,
    dict
  );

  const resolvedJenis = res.category
    ? res.category.name
    : res.status === 'OUT_OF_SCOPE'
      ? res.outOfScopeReason === 'PPAT'
        ? 'Di Luar Kewenangan (Akta PPAT)'
        : 'Layanan Non-Akta'
      : 'Lainnya / Umum';

  return {
    jenis_akta: resolvedJenis,
    classification: {
      category_id: res.category?.id ?? null,
      dashboard_group: res.category?.dashboardGroup ?? 'OTHER',
      jenis_akta_snapshot: resolvedJenis,
      status: isFidusiaMode && res.category ? 'AUTO' : res.status,
      match_method: res.matchMethod,
      confidence: isFidusiaMode && res.category ? 100 : res.confidence,
      dictionary_version: DICTIONARY_VERSION,
      is_manual_override: false,
      alasan_koreksi: null,
    },
  };
}

export { parseExcelDateToIso, parseExcelDateToId, parseExcelTimeToFormat, formatDateToId };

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
            const nama = String(
              extractCellValue(row, 'nama_akta', 'judul_akta', 'nama', 'judul', 'judulakta') ?? ''
            ).trim();
            const rawJenis = String(
              extractCellValue(row, 'jenis_akta', 'kategori', 'jenis') ?? ''
            ).trim();

            const cls = buildExcelRowClassification(nama, rawJenis, false);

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
              jenis_akta: cls.jenis_akta,
              classification: cls.classification,
              para_pihak: pihak,
              sifat_akta: sifat,
              bentuk_dokumen: bentuk as BentukDokumen
            };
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
 * Normalisasi gelar / sapaan:
 * regex Tuan/Nyonya/Nona -> Tn./Ny./Nn.
 */
export function normalizeHonorific(title: string): string {
  if (!title) return '';
  const clean = String(title).trim();
  if (/^tuan\.?$/i.test(clean) || /^tn\.?$/i.test(clean)) return 'Tn.';
  if (/^nyonya\.?$/i.test(clean) || /^ny\.?$/i.test(clean)) return 'Ny.';
  if (/^nona\.?$/i.test(clean) || /^nn\.?$/i.test(clean)) return 'Nn.';
  return clean;
}

/**
 * Format nama orang dengan gelar singkatan Tn./Ny./Nn.
 * Memastikan tidak ada duplikasi gelar jika di kolom nama sudah tertulis gelar
 */
export function formatPersonWithHonorific(title: string, rawName: string): string {
  if (!rawName && !title) return '';
  let name = formatProperName(rawName);

  // Ganti kemunculan kata Tuan, Nyonya, Nona di dalam nama ke Tn., Ny., Nn.
  name = name
    .replace(/\bTuan\b\.?/gi, 'Tn.')
    .replace(/\bNyonya\b\.?/gi, 'Ny.')
    .replace(/\bNona\b\.?/gi, 'Nn.')
    .replace(/\s+/g, ' ')
    .trim();

  // Jika nama sudah berawalan Tn./Ny./Nn., jangan tambahkan gelar lagi
  if (/^(Tn|Ny|Nn)\./i.test(name)) {
    return name;
  }

  const normTitle = normalizeHonorific(title);
  if (normTitle) {
    return `${normTitle} ${name}`.trim();
  }
  return name;
}

/**
 * Parser khusus untuk Template Excel Jaminan Fidusia
 * Format kolom:
 * No | Tanggal Akta | Jam Akta | Pihak 1 (Title) | Pihak 1 (Nama) | Persetujuan/Debitur (Title) | Persetujuan/Debitur (Nama) | Pihak 2 (Title) | Pihak 2 (Nama) | Persetujuan (Title) | Persetujuan (Nama) | qq
 */
export function extractFinanceFromParaPihak(paraPihak: string): string {
  if (!paraPihak) return '';
  const match = paraPihak.match(/qq\.\s*(.+)/i);
  return match ? match[1].trim() : '';
}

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

          // Ekstraksi nilai kolom berdasarkan posisi index:
          // 0: No
          // 1: Tanggal Akta (misal "15-10-2026")
          // 2: Jam Akta (misal "09.00" atau "09:00")
          // 3: Pihak 1 Title (misal "Tuan" / "Tn.")
          // 4: Pihak 1 Nama (misal "Ardi Saputra")
          // 5: Persetujuan P1 Title (misal "Nyonya" / "Ny.")
          // 6: Persetujuan P1 Nama (misal "Dania")
          // 7: Pihak 2 Title (misal "Tuan" / "Tn.")
          // 8: Pihak 2 Nama (misal "Andriyana")
          // 9: Persetujuan P2 Title (misal "Nyonya" / "Ny.")
          // 10: Persetujuan P2 Nama (misal "Azkia")
          // 11: qq Finance (misal "PT. ABC Finance")

          const rawTanggal = row[1];
          const rawJam = row[2];
          const p1Title = String(row[3] || '').trim();
          const p1Name = String(row[4] || '').trim();
          const persetujuanP1Title = String(row[5] || '').trim();
          const persetujuanP1Name = String(row[6] || '').trim();

          const p2Title = String(row[7] || '').trim();
          const p2Name = String(row[8] || '').trim();
          const persetujuanP2Title = String(row[9] || '').trim();
          const persetujuanP2Name = String(row[10] || '').trim();
          const qqFinance = String(row[11] || '').trim();

          // Lewati baris kosong tanpa nama pihak 1 dan tanpa tanggal
          if (!p1Name && !rawTanggal) continue;

          const tanggalIso = parseExcelDateToIso(rawTanggal);
          const jamFormat = parseExcelTimeToFormat(rawJam);

          // 1. Susun Pihak 1 (Pemberi Fidusia / Debitur)
          // Format:
          // 1. Tn. Ardi Saputra
          //    Ny. Dania (ditulis langsung nama tidak ada penambahan tulisan persetujuan)
          const p1Main = formatPersonWithHonorific(p1Title, p1Name);
          const p1Pers = persetujuanP1Name ? formatPersonWithHonorific(persetujuanP1Title, persetujuanP1Name) : '';

          const p1Lines: string[] = [];
          if (p1Main) {
            p1Lines.push(`1. ${p1Main}`);
          }
          if (p1Pers) {
            // Ditulis langsung nama, tanpa kata 'persetujuan'
            p1Lines.push(p1Pers);
          }

          // 2. Susun Pihak 2 (Kreditur / Penerima Fidusia / Finance)
          // Format:
          // 2. Tn. Andriyana
          //    Ny. Azkia (Bisa kosong bisa ada, namun tidak ada penulisan bersama-sama dengan..)
          //    qq. ABC Finance (baris baru)
          const p2Main = formatPersonWithHonorific(p2Title, p2Name);
          const p2Pers = persetujuanP2Name ? formatPersonWithHonorific(persetujuanP2Title, persetujuanP2Name) : '';

          const p2Lines: string[] = [];
          if (p2Main) {
            p2Lines.push(`2. ${p2Main}`);
          }
          if (p2Pers) {
            // Ditulis langsung nama, tanpa kata 'bersama-sama dengan..'
            p2Lines.push(p2Pers);
          }
          if (qqFinance) {
            const cleanFinance = qqFinance.trim().replace(/^q\.?q\.?\s*/i, '');
            p2Lines.push(`qq. ${cleanFinance}`);
          }

          // Format komparisi para pihak menurun per nama
          const paraPihak = [...p1Lines, ...p2Lines].join('\n');

          // Judul fidusia -> Jaminan Fidusia (tanpa akta)
          const namaAkta = 'Jaminan Fidusia';
          const fidusiaCls = buildExcelRowClassification(namaAkta, undefined, true);
          // Sifat dalam database = judul sehingga tidak diperlukan untuk fidusia ganti dengan financeLabel
          // const financeLabel = (qqFinance || 'Lembaga Pembiayaan').trim().replace(/^q\.?q\.?\s*/i, '');
          // const sifatAkta = financeLabel;

          mappedList.push({
            tanggal_akta: tanggalIso,
            jam_akta: jamFormat,
            nama_akta: namaAkta,
            jenis_akta: fidusiaCls.jenis_akta,
            classification: fidusiaCls.classification,
            sifat_akta: '',
            para_pihak: paraPihak,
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
    ['1', '15-10-2026', '09.00', 'Tn.', 'Pidin', 'Ny.', 'Dakiyah', 'Tn.', 'Rino Andriyana', 'Ny.', 'Dakiyah', 'Multindo Auto Finance'],
    ['2', '15-10-2026', '09.02', 'Tn.', 'Ahmad Fauzi', 'Ny.', 'Siti Nurhaliza', 'Tn.', 'Yovie Setiawan', '', '', 'PT. Federal International Finance'],
    ['3', '15-10-2026', '09.04', 'Ny.', 'Sri Wahyuni', '', '', 'Tn.', 'Adhia Pratama', 'Ny.', 'Vania Lestari', 'BCA Finance'],
    ['4', '15-10-2026', '09.06', 'Tn.', 'Masayoshi Alamsyah Putra', '', '', 'Tn.', 'Yovie Setiawan', '', '', 'Mandiri Finance'],
    ['5', '15-10-2026', '09.08', 'Ny.', 'Siti Juheni', 'Tn.', 'Jumadi', 'Tn.', 'Adhia Pratama', 'Ny.', 'Vania Lestari', 'Adira Finance'],
    ['6', '15-10-2026', '09.10', 'Tn.', 'Wendi Petra Sijabat', 'Tn.', 'Jefry Eli Verton Sijabat', 'Tn.', 'Yovie Setiawan', '', '', 'BPR Cirebon'],
    ['7', '15-10-2026', '09.12', 'Ny.', 'Wiwin Indrawati', 'Tn.', 'Moh Rifais', 'Tn.', 'Adhia Pratama', 'Ny.', 'Vania Lestari', 'BFI Finance'],
    ['8', '15-10-2026', '09.14', 'Tn.', 'Muhammad Sapii', '', '', 'Tn.', 'Yovie Setiawan', '', '', 'BSI'],
    ['9', '15-10-2026', '09.16', 'Tn.', 'Benget Parulian Naibaho', '', '', 'Tn.', 'Adhia Pratama', 'Ny.', 'Vania Lestari', 'BAF'],
    ['10', '15-10-2026', '09.18', 'Ny.', 'Waryeti', '', '', 'Tn.', 'Yovie Setiawan', '', '', 'ACA']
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


/**
 * Unduh daftar akta batch dari database dalam format Excel tabel yang rapi
 */
export function exportBatchDeedsToExcel(
  batchCode: string,
  filename: string,
  deeds: Akta[]

): void {
  if (!deeds || deeds.length === 0) {
    alert('Tidak ada data akta batch untuk diunduh.');
    return;
  }

  const titleRows = [
    ['KANTOR NOTARIS & PPAT LIA AMALIA, S.H.'],
    ['KOTA CIREBON — JAWA BARAT'],
    ['DAFTAR PENCATATAN AKTA BATCH (DATABASE REKAPTA)'],
    [`Kode Batch: ${batchCode} | Berkas Asal: ${filename || 'Upload'} | Total: ${deeds.length} Akta | Tanggal Cetak: ${new Date().toLocaleDateString('id-ID')}`],
    [] // baris kosong pemisah
  ];

  const headers = [
    'No',
    'No. Repertorium',
    'No. Akta',
    'Tanggal Akta',
    'Jam Akta',
    'Nama / Judul Akta',
    'Para Pihak',
    'Lembaga Pembiayaan / Finance (qq)'
  ];

  const dataRows = deeds.map((d, index) => [
    index + 1,
    `${d.nomor_repertorium}`,
    `${d.nomor_akta}`,
    formatDateToId(d.tanggal_akta),
    `${d.jam_akta || '09:00'}`,
    d.nama_akta,
    d.para_pihak,
    extractFinanceFromParaPihak(d.para_pihak),
  ]);

  const wsData = [...titleRows, headers, ...dataRows];
  const ws = XLSX.utils.aoa_to_sheet(wsData);

  // Lebar kolom tabel rapi
  ws['!cols'] = [
    { wch: 6 },  // No
    { wch: 14 }, // No. Akta
    { wch: 18 }, // No. Repertorium
    { wch: 16 }, // Tanggal Akta
    { wch: 14 }, // Jam Akta
    { wch: 30 }, // Nama Akta
    { wch: 48 }, // Para Pihak
    { wch: 32 }  // Lembaga Pembiayaan / Finance
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Daftar Akta Batch');
  XLSX.writeFile(wb, `Daftar_Akta_${batchCode}.xlsx`);
}

import { generateStyledReportExcel } from './excelReportGenerator';
import { DICTIONARY_VERSION, getActiveDictionarySync } from '../services/dictionaryService';
import { classifyNotaryDeed } from './classifier';

export async function exportReportToExcel(metadata: MonthlyReportMetadata, rows: MonthlyReportRow[]): Promise<void> {
  return generateStyledReportExcel(metadata, rows);
}
