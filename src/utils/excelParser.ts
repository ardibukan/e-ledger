import * as XLSX from 'xlsx';
import { AktaInput, BentukDokumen, MonthlyReportMetadata, MonthlyReportRow } from '../types';
import { parseDateIdToIso } from './dateFormatter';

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
          const rawTanggal = row['Tanggal Akta'] || row['tanggal_akta'] || row['tanggal'] || row['Tanggal'] || '';
          let tanggal = '';

          if (typeof rawTanggal === 'number') {
            // Excel serial date number
            const excelEpoch = new Date(1899, 11, 30);
            const dateObj = new Date(excelEpoch.getTime() + rawTanggal * 86400000);
            const yyyy = dateObj.getFullYear();
            const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
            const dd = String(dateObj.getDate()).padStart(2, '0');
            tanggal = `${yyyy}-${mm}-${dd}`;
          } else {
            tanggal = parseDateIdToIso(String(rawTanggal).trim());
          }

          const rawJam = row['Jam Akta'] || row['jam_akta'] || row['jam'] || row['Jam'] || '';
          let jam = '';

          if (typeof rawJam === 'number') {
            // Excel time decimal (fraction of day)
            const totalMinutes = Math.round(rawJam * 24 * 60);
            const h = Math.floor(totalMinutes / 60) % 24;
            const m = totalMinutes % 60;
            jam = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
          } else {
            let s = String(rawJam).trim();
            if (s.includes(':')) {
              const parts = s.split(':');
              jam = `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}`;
            } else if (s.length === 4 && !s.includes(':')) {
              jam = `${s.slice(0, 2)}:${s.slice(2)}`;
            } else {
              jam = s;
            }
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
  XLSX.writeFile(wb, `Laporan_Repertorium_${metadata.periodeBulanTahun.replace(' ', '_')}.xlsx`);
}