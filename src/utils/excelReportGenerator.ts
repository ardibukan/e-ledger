import ExcelJS from 'exceljs';
import { MonthlyReportMetadata, MonthlyReportRow } from '../types';
import { numberToWords, spellDay } from './spellNumber';
import { formatDateIndo, parseDateIdToIso } from './dateFormatter';

/**
 * Generates an executive, beautifully formatted Excel spreadsheet (.xlsx)
 * for the Notary Monthly Repertorium Report with high-end typography,
 * borderlines, color fills, alignment, and official signature block.
 */

/**
 * Mengambil nama Kota/Kabupaten secara akurat dari string alamat lengkap.
 */
function extractCityFromAddress(alamat?: string): string {
  if (!alamat || alamat.trim() === '-' || alamat.trim() === '') {
    return 'Kota';
  }

  // Regex untuk mencari pola "Kota [Nama]" atau "Kabupaten / Kab. [Nama]"
  const match = alamat.match(/(?:Kab(?:upaten)?\.|Kota)\s+[A-Za-z\s]+/i);
  if (match) {
    return match[0].trim();
  }

  // Fallback: Jika alamat menggunakan koma, ambil bagian paling akhir (biasanya kota/provinsi)
  const parts = alamat.split(',').map(p => p.trim()).filter(Boolean);
  if (parts.length > 1) {
    return parts[parts.length - 1];
  }

  return parts[0] || 'Kota';
}

export async function generateStyledReportExcel(
  metadata: MonthlyReportMetadata,
  rows: MonthlyReportRow[]
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'E-LEDGER REKAPTA';
  workbook.lastModifiedBy = metadata.namaNotaris || 'Notaris';
  workbook.created = new Date();
  workbook.modified = new Date();

  const sheetName = `${(metadata.periodeBulanTahun || 'Laporan').replace(/\s+/g, '_')}`.substring(0, 31);
  const worksheet = workbook.addWorksheet(sheetName, {
    views: [{ state: 'frozen', xSplit: 0, ySplit: 2, showGridLines: true }],
    pageSetup: {
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      paperSize: 9, // A4
      horizontalCentered: true,

      margins: {
        left: 0.5,
        right: 0.5,
        top: 0.6,
        bottom: 0.6,
        header: 0.3,
        footer: 0.3
      }
    },
    headerFooter: {
      // &R = Rata Kanan, &I = Italic, &8 = Ukuran Font 8pt
      // &P = Page Number, &N = Total Pages
      oddFooter: '&R&I&8&"Calibri"Halaman &P dari &N'
    }
  });

  // Define column dimensions
  worksheet.columns = [
    { key: 'colA', width: 16 }, // No. Urut (Repertorium)
    { key: 'colB', width: 14 }, // No. Akta (Bulanan)
    { key: 'colC', width: 22 }, // Tanggal & Waktu
    { key: 'colD', width: 40 }, // Sifat / Judul Akta
    { key: 'colE', width: 48 }, // Nama Para Penghadap / Pihak
    { key: 'colF', width: 15, hidden: true }, // Status
  ];

  // Palette constants
  const NAVY_HEADER = '0F2F57';
  const NAVY_TEXT = 'FFFFFF';
  const BORDER_COLOR = 'CBD5E1';
  const BORDER_DARK = '94A3B8';
  const BG_ZEBRA_EVEN = 'FFFFFF';
  const BG_ZEBRA_ODD = 'F8FAFC';
  const BG_METADATA = 'F1F5F9';
  const EMERALD_DARK = '047857';
  const ROSE_DARK = 'B91C1C';
  const ROSE_LIGHT = 'FEE2E2';

  // 1. Inisialisasi tracker di awal
  let currentRowIndex = 1;

  // 1. Title & Header Block (Rows 2 - 4)
  worksheet.addRow([]); // Row 1: Top spacing
  currentRowIndex++;

  const r2 = worksheet.addRow(['LAPORAN BULANAN NOTARIS']);
  worksheet.mergeCells(`A${currentRowIndex}:F${currentRowIndex}`);
  r2.getCell(1).font = { name: 'Calibri', size: 15, bold: true, color: { argb: '0F172A' } };
  r2.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
  r2.height = 26;
  currentRowIndex++;

  const r3 = worksheet.addRow([`KANTOR NOTARIS & PPAT: ${(metadata.namaNotaris || '').toUpperCase()}`]);
  worksheet.mergeCells(`A${currentRowIndex}:F${currentRowIndex}`);
  r3.getCell(1).font = { name: 'Calibri', size: 11, bold: true, color: { argb: '334155' } };
  r3.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
  r3.height = 20;
  currentRowIndex++;

  const r4 = worksheet.addRow([`Wilayah Jabatan: ${metadata.jabatan || 'Notaris'} | Alamat: ${metadata.alamatKantor || '-'}`]);
  worksheet.mergeCells(`A${currentRowIndex}:F${currentRowIndex}`);
  r4.getCell(1).font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: '64748B' } };
  r4.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
  r4.height = 18;
  currentRowIndex++;

  worksheet.addRow([]); // Row 5: Spacing
  currentRowIndex++;

  // 2. Executive Metadata / Summary Box (Rows 6 - 8)
  const metaRow1 = worksheet.addRow([
    'Periode Laporan:',
    metadata.periodeBulanTahun,
    '',
    'Total Akta:',
    `${metadata.totalAkta} Akta (Aktif: ${metadata.totalAktif}, Batal: ${metadata.totalBatal})`,
    ''
  ]);

  worksheet.mergeCells(`B${currentRowIndex}:C${currentRowIndex}`);
  worksheet.mergeCells(`E${currentRowIndex}:F${currentRowIndex}`);
  currentRowIndex++;

  const metaRow2 = worksheet.addRow([
    'Rentang No. Urut:',
    `R-${metadata.nomorAwalRepertorium} s/d R-${metadata.nomorAkhirRepertorium}`,
    '',
    'Rentang No. Akta:',
    `No. ${metadata.nomorAwalAkta} s/d No. ${metadata.nomorAkhirAkta}`,
    ''
  ]);
  worksheet.mergeCells(`B${currentRowIndex}:C${currentRowIndex}`);
  worksheet.mergeCells(`E${currentRowIndex}:F${currentRowIndex}`);
  currentRowIndex++;

  const metaRow3 = worksheet.addRow([
    'Tanggal Cetak Dokumen:',
    metadata.tanggalCetak || '-',
    '',
    'Status Buku:',
    'BUKU REGISTER AKTA NOTARIS',
    ''
  ]);
  worksheet.mergeCells(`B${currentRowIndex}:C${currentRowIndex}`);
  worksheet.mergeCells(`E${currentRowIndex}:F${currentRowIndex}`);
  currentRowIndex++;

  // Style Metadata Box
  [metaRow1, metaRow2, metaRow3].forEach((row, idx) => {
    row.height = 20;
    for (let c = 1; c <= 6; c++) {
      const cell = row.getCell(c);
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: BG_METADATA }
      };

      // Label styling (Col A & Col D)
      if (c === 1 || c === 4) {
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: '475569' } };
        cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
      } else {
        cell.font = { name: 'Calibri', size: 9.5, bold: c === 5 && idx === 2 ? true : false, color: { argb: c === 5 && idx === 2 ? EMERALD_DARK : '0F172A' } };
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
      }

      // Border for metadata card
      cell.border = {
        top: idx === 0 ? { style: 'thin', color: { argb: BORDER_DARK } } : { style: 'hair', color: { argb: BORDER_COLOR } },
        bottom: idx === 2 ? { style: 'thin', color: { argb: BORDER_DARK } } : { style: 'hair', color: { argb: BORDER_COLOR } },
        left: c === 1 ? { style: 'thin', color: { argb: BORDER_DARK } } : undefined,
        right: c === 6 ? { style: 'thin', color: { argb: BORDER_DARK } } : undefined
      };
    }
  });

  worksheet.addRow([]); // Row 9: Spacing
  currentRowIndex++;

  // Spacing setelah Metadata Box
  worksheet.addRow([]);
  currentRowIndex++;

  const isoWasiat = parseDateIdToIso(metadata.tanggalWasiat || '') || new Date().toISOString().substring(0, 10);
  const tglWasiatIndo = formatDateIndo(isoWasiat);
  const hariWasiat = spellDay(isoWasiat);
  const jmlWasiat = metadata.jumlahWasiat ?? 0;
  const teksJumlahWasiat = jmlWasiat === 0 ? '0 (Nihil)' : `${jmlWasiat} ( ${numberToWords(jmlWasiat)} )`;

  const rawAwal = rows.length > 0 ? rows[0].tanggal_akta : '-';
  const rawAkhir = rows.length > 0 ? rows[rows.length - 1].tanggal_akta : '-';

  const tanggalAwalAkta = formatDateIndo(rawAwal);
  const tanggalAkhirAkta = formatDateIndo(rawAkhir);

  // Terbilang Total Akta
  const totalAktaTerbilang = numberToWords(metadata.totalAkta);

  // --- Penambahan Kata Pengantar ---
  const startPrintRow = currentRowIndex; // 📌 Catat baris awal pencetakan (Kata Pengantar)
  const kataPengantarText =
    `Pada hari ini, ${hariWasiat}, ${tglWasiatIndo}, telah dikirim ke Kantor Pusat Daftar Wasiat ` +
    `Departemen Kehakiman dan HAM RI di Jakarta,\n` +
    `I (satu) buah daftar wasiat secara online tertanggal ${tglWasiatIndo}, ${teksJumlahWasiat} Akta Wasiat untuk bulan ${metadata.periodeBulanTahun},\n` +
    `sesuai dengan pasal 16 ayat 1 huruf I, UU No. 30/2004.\n` +
    `Mulai tanggal ${tanggalAwalAkta} s.d. ${tanggalAkhirAkta}, ` +
    `Jumlah akta yang dibuat / dikeluarkan ` +
    `tercatat ${metadata.totalAkta} ( ${totalAktaTerbilang} ) buah akta.`;

  const introRow = worksheet.addRow([kataPengantarText]);
  worksheet.mergeCells(`A${currentRowIndex}:F${currentRowIndex}`);

  // Format visual sel pengantar
  const introCell = introRow.getCell(1);
  introCell.font = { name: 'Calibri', size: 9.5, italic: false, color: { argb: '334155' } };
  introCell.alignment = { horizontal: 'justify', vertical: 'middle', wrapText: true };

  // Hitung tinggi baris dinamis agar teks narasi tidak terpotong saat diprint/dibuka
  // const lineBreaks = (kataPengantarText.match(/\n/g) || []).length + 1;
  // const estimatedLines = Math.ceil(kataPengantarText.length / 110) + lineBreaks;
  // introRow.height = Math.max(40, estimatedLines * 15);

  const paragraphs = kataPengantarText.split('\n');
  let totalVisualLines = 0;

  // Total lebar kolom A-F kira-kira 150-160 karakter
  paragraphs.forEach(p => {
    totalVisualLines += Math.ceil(p.length / 150) || 1;
  });

  // 13.5 pt adalah tinggi standar font 9.5pt
  introRow.height = totalVisualLines * 14 + 6;

  currentRowIndex++;

  // Spacing sebelum Tabel Utama
  worksheet.addRow([]);
  currentRowIndex++;

  // 3. Main Table Header
  const headerRowIndex = currentRowIndex; // 📌 Catat nomor baris Header Tabel

  const headerRow = worksheet.addRow([
    'NO. URUT',
    'NO. AKTA\nBULANAN',
    'TANGGAL AKTA',
    'SIFAT AKTA',
    'NAMA PENGHADAP DAN/ATAU\n YANG DIWAKILI/KUASA',
    'STATUS',
  ]);
  headerRow.height = 34;

  for (let c = 1; c <= 6; c++) {
    const cell = headerRow.getCell(c);
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: NAVY_HEADER }
    };
    cell.font = {
      name: 'Calibri',
      size: 10,
      bold: true,
      color: { argb: NAVY_TEXT }
    };
    cell.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
      indent: 0
    };
    cell.border = {
      top: { style: 'medium', color: { argb: '0A192F' } },
      bottom: { style: 'medium', color: { argb: '0A192F' } },
      left: { style: 'thin', color: { argb: '334E68' } },
      right: { style: 'thin', color: { argb: '334E68' } }
    };
  }
  currentRowIndex++;

  // 4. Data Rows
  // let currentRowIndex = 11;

  if (rows.length === 0) {
    const emptyRow = worksheet.addRow(['-', '-', '-', 'Tidak ada data akta pada periode ini.', '-', '-']);
    worksheet.mergeCells(`D${currentRowIndex}:E${currentRowIndex}`);
    emptyRow.height = 30;
    for (let c = 1; c <= 6; c++) {
      const cell = emptyRow.getCell(c);
      cell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: '94A3B8' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = {
        top: { style: 'thin', color: { argb: BORDER_COLOR } },
        bottom: { style: 'thin', color: { argb: BORDER_COLOR } },
        left: { style: 'thin', color: { argb: BORDER_COLOR } },
        right: { style: 'thin', color: { argb: BORDER_COLOR } }
      };
    }
    currentRowIndex++;
  } else {
    rows.forEach((item, index) => {
      const isEven = index % 2 === 0;
      const isBatal = item.is_batal || item.keterangan === 'BATAL';

      // Format clean row data
      const dataRow = worksheet.addRow([
        item.nomor_urut,
        item.nomor_bulanan,
        item.tanggal_akta,
        item.sifat_akta,
        item.nama_penghadap,
        isBatal ? 'BATAL' : 'AKTIF'
      ]);

      // Calculate proper row height based on content length
      // const maxTextLength = Math.max(
      //   (item.sifat_akta || '').length,
      //   (item.nama_penghadap || '').length
      // );
      // const linesEstimate = Math.ceil(maxTextLength / 40);
      // dataRow.height = Math.max(26, linesEstimate * 16);

      const rowBg = isBatal
        ? ROSE_LIGHT
        : isEven
          ? BG_ZEBRA_EVEN
          : BG_ZEBRA_ODD;

      for (let c = 1; c <= 6; c++) {
        const cell = dataRow.getCell(c);

        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: rowBg }
        };

        cell.border = {
          top: { style: 'thin', color: { argb: BORDER_COLOR } },
          bottom: { style: 'thin', color: { argb: BORDER_COLOR } },
          left: { style: 'thin', color: { argb: BORDER_COLOR } },
          right: { style: 'thin', color: { argb: BORDER_COLOR } }
        };

        // Alignments & Fonts per Column
        switch (c) {
          case 1: // No. Urut (Repertorium)
            cell.font = {
              name: 'Consolas',
              size: 9.5,
              bold: true,
              color: { argb: isBatal ? ROSE_DARK : EMERALD_DARK }
            };
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
            break;

          case 2: // No. Akta (Bulanan)
            cell.font = {
              name: 'Consolas',
              size: 9.5,
              bold: true,
              color: { argb: isBatal ? ROSE_DARK : '0F172A' }
            };
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
            break;

          case 3: // Tanggal Akta
            cell.font = {
              name: 'Calibri',
              size: 9.5,
              color: { argb: isBatal ? '881337' : '334155' }
            };
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
            break;

          case 4: // Sifat / Judul Akta
            cell.font = {
              name: 'Calibri',
              size: 9.5,
              bold: !isBatal,
              strike: isBatal,
              color: { argb: isBatal ? ROSE_DARK : '0F172A' }
            };
            cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, indent: 1 };
            break;

          case 5: // Nama Penghadap
            cell.font = {
              name: 'Calibri',
              size: 9.5,
              color: { argb: isBatal ? '881337' : '334155' }
            };
            cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true, indent: 1 };
            break;

          case 6: // Status
            cell.font = {
              name: 'Calibri',
              size: 9.5,
              bold: true,
              color: { argb: isBatal ? ROSE_DARK : EMERALD_DARK }
            };
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
            break;
        }
      }

      currentRowIndex++;
    });
  }

  // 5. Total Summary Footer Row
  // const footerRow = worksheet.addRow([
  //   'TOTAL REKAPITULASI:',
  //   '',
  //   '',
  //   `${metadata.totalAkta} Akta (${metadata.totalAktif} Aktif, ${metadata.totalBatal} Batal)`,
  //   '',
  //   metadata.totalBatal > 0 ? `${metadata.totalBatal} Batal` : 'NIHIL BATAL'
  // ]);
  // worksheet.mergeCells(`A${currentRowIndex}:C${currentRowIndex}`);
  // worksheet.mergeCells(`D${currentRowIndex}:E${currentRowIndex}`);
  // footerRow.height = 28;
  // currentRowIndex++;

  // for (let c = 1; c <= 6; c++) {
  //   const cell = footerRow.getCell(c);
  //   cell.fill = {
  //     type: 'pattern',
  //     pattern: 'solid',
  //     fgColor: { argb: 'E2E8F0' }
  //   };
  //   cell.font = {
  //     name: 'Calibri',
  //     size: 10,
  //     bold: true,
  //     color: { argb: '0F172A' }
  //   };
  //   cell.alignment = {
  //     horizontal: c === 1 ? 'right' : c === 6 ? 'center' : 'left',
  //     vertical: 'middle',
  //     indent: c === 4 ? 1 : 0
  //   };
  //   cell.border = {
  //     top: { style: 'medium', color: { argb: BORDER_DARK } },
  //     bottom: { style: 'double', color: { argb: '0F172A' } }, // Classic double accounting underline
  //     left: { style: 'thin', color: { argb: BORDER_DARK } },
  //     right: { style: 'thin', color: { argb: BORDER_DARK } }
  //   };
  // }

  worksheet.addRow([]);
  currentRowIndex++;
  worksheet.addRow([]);
  currentRowIndex++;

  // 6. Signature & Closing Block

  // // Date and location line

  // const namaKota = extractCityFromAddress(metadata.alamatKantor);
  // const tanggalCetak = metadata.tanggalCetak || '-';

  // const signDateRow = worksheet.addRow(['', '', '', '', `${namaKota}, ${tanggalCetak}`]);
  // worksheet.mergeCells(`E${currentRowIndex}:F${currentRowIndex}`);
  // signDateRow.getCell(5).font = { name: 'Calibri', size: 10, color: { argb: '334155' } };
  // signDateRow.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };
  // currentRowIndex++;

  // // Role title line
  // const signTitleRow = worksheet.addRow(['', '', '', '', metadata.jabatan || 'Notaris']);
  // worksheet.mergeCells(`E${currentRowIndex}:F${currentRowIndex}`);
  // signTitleRow.getCell(5).font = { name: 'Calibri', size: 10, bold: true, color: { argb: '0F172A' } };
  // signTitleRow.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };
  // currentRowIndex++;

  // // Space for physical/digital stamp & signature (4 blank rows)
  // for (let i = 0; i < 4; i++) {
  //   const spaceRow = worksheet.addRow([]);
  //   spaceRow.height = 16;
  //   currentRowIndex++;
  // }

  // // Notary Name line with underline
  // const signNameRow = worksheet.addRow(['', '', '', '', `( ${metadata.namaNotaris || '................................'} )`]);
  // worksheet.mergeCells(`E${currentRowIndex}:F${currentRowIndex}`);
  // signNameRow.getCell(5).font = { name: 'Calibri', size: 10.5, bold: true, underline: true, color: { argb: '0F172A' } };
  // signNameRow.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };
  // currentRowIndex++;

  // --- Kalkulasi Estimasi Sisa Tinggi Halaman ---

  const PAGE_HEIGHT_LIMIT = 720; // Batas kapasitas tinggi 1 halaman A4 (pt)
  const SIGNATURE_BLOCK_HEIGHT = 120; // Estimasi total tinggi blok TTD + spacing (pt)

  // 1. Hitung akumulasi tinggi baris dari awal cetak (startPrintRow) sampai data terakhir
  let currentAccumulatedHeight = 0;
  for (let r = startPrintRow; r < currentRowIndex; r++) {
    const row = worksheet.getRow(r);
    // Jika height tidak di-set manual, gunakan tinggi standar Excel (15pt)
    currentAccumulatedHeight += row.height || 15;
  }

  // 2. Hitung sisa tinggi pada halaman berjalan
  const currentPageUsage = currentAccumulatedHeight % PAGE_HEIGHT_LIMIT;
  const remainingSpaceOnPage = PAGE_HEIGHT_LIMIT - currentPageUsage;

  // 3. Jika sisa area tidak cukup untuk Blok TTD, paksa Pindah Halaman (Page Break)
  const needPageBreak = remainingSpaceOnPage < SIGNATURE_BLOCK_HEIGHT;

  // --- Spacing sebelum Tanda Tangan ---
  const spaceRow = worksheet.addRow([]);
  if (needPageBreak) {
    spaceRow.addPageBreak(); // 📌 Menyisipkan pemisah halaman otomatis HANYA jika terdorong
  }
  currentRowIndex++;

  // --- 6. Signature & Closing Block ---
  const namaKota = extractCityFromAddress(metadata.alamatKantor);
  const tanggalCetak = metadata.tanggalCetak || '-';

  // Baris 1: Tempat & Tanggal
  const signDateRow = worksheet.addRow(['', '', '', '', `${namaKota}, ${tanggalCetak}`]);
  worksheet.mergeCells(`E${currentRowIndex}:F${currentRowIndex}`);
  signDateRow.getCell(5).font = { name: 'Calibri', size: 10, color: { argb: '334155' } };
  signDateRow.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };
  signDateRow.height = 18;
  currentRowIndex++;

  // Baris 2: Jabatan
  const signTitleRow = worksheet.addRow(['', '', '', '', metadata.jabatan || 'Notaris']);
  worksheet.mergeCells(`E${currentRowIndex}:F${currentRowIndex}`);
  signTitleRow.getCell(5).font = { name: 'Calibri', size: 10, bold: true, color: { argb: '0F172A' } };
  signTitleRow.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };
  signTitleRow.height = 18;
  currentRowIndex++;

  // Baris 3: Space TTD fisik/digital (Single-row height)
  const signSpaceRow = worksheet.addRow(['', '', '', '', '']);
  worksheet.mergeCells(`E${currentRowIndex}:F${currentRowIndex}`);
  signSpaceRow.height = 55; // Menggabungkan space TTD dalam 1 baris agar tidak terpisah
  currentRowIndex++;

  // Baris 4: Nama Notaris
  const signNameRow = worksheet.addRow(['', '', '', '', `( ${metadata.namaNotaris || '................................'} )`]);
  worksheet.mergeCells(`E${currentRowIndex}:F${currentRowIndex}`);
  signNameRow.getCell(5).font = { name: 'Calibri', size: 10.5, bold: true, underline: true, color: { argb: '0F172A' } };
  signNameRow.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };
  signNameRow.height = 20;
  currentRowIndex++;

  // --- Pengaturan Aturan Pencetakan (Print Setup) ---

  worksheet.pageSetup.printArea = `A${startPrintRow}:E${currentRowIndex - 1}`;
  worksheet.pageSetup.printTitlesRow = `${headerRowIndex}:${headerRowIndex}`;

  // Write workbook to buffer and trigger browser download
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });

  const fileName = `Laporan_Bulanan_Notaris_${(metadata.periodeBulanTahun || 'Periode').replace(/\s+/g, '_')}.xlsx`;

  // Standard safe browser download
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(link.href);
}