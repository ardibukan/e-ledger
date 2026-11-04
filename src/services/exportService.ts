import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { MonthlyReportMetadata, MonthlyReportRow } from '../types';
import { NOTARY_OFFICE_CONFIG } from '../core/config/constants';
import { formatSpelledPage, spellDay, numberToWords } from '../utils/spellNumber';
import { formatDateIndo, parseDateIdToIso } from '../utils/dateFormatter';

export function generateOfficialReportPdf(metadata: MonthlyReportMetadata, rows: MonthlyReportRow[]): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 15;

  // 1. HEADER (KOP SURAT NOTARIS)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('KANTOR NOTARIS & PPAT LIA AMALIA, S.H.', pageWidth / 2, 16, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`${NOTARY_OFFICE_CONFIG.decreeNumber}`, pageWidth / 2, 21, { align: 'center' });
  doc.text(`${NOTARY_OFFICE_CONFIG.address} | Telp: ${NOTARY_OFFICE_CONFIG.phone}`, pageWidth / 2, 25, { align: 'center' });

  // Dividing double line
  doc.setLineWidth(0.8);
  doc.line(marginX, 28, pageWidth - marginX, 28);
  doc.setLineWidth(0.2);
  doc.line(marginX, 29, pageWidth - marginX, 29);

  // 2. JUDUL LAPORAN & KATA PENGANTAR (FR-12)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('LAPORAN BULANAN', pageWidth / 2, 36, { align: 'center' });
  doc.setFontSize(10);
  doc.text(`Bulan: ${metadata.periodeBulanTahun}`, pageWidth / 2, 41, { align: 'center' });

  // Tanggal Awal & Akhir Akta Bulanan
  // const tanggalAwalAkta = rows.length > 0 ? rows[0].tanggal_akta : '-';
  // const tanggalAkhirAkta = rows.length > 0 ? rows[rows.length - 1].tanggal_akta : '-';

  const tanggalAwalAkta = formatDateIndo(rows[0]?.tanggal_akta);
  const tanggalAkhirAkta = formatDateIndo(rows[rows.length - 1]?.tanggal_akta);

  const isoWasiat = parseDateIdToIso(metadata.tanggalWasiat || '') || new Date().toISOString().substring(0, 10);
  const tglWasiatIndo = formatDateIndo(isoWasiat);
  const hariWasiat = spellDay(isoWasiat);
  const jmlWasiat = metadata.jumlahWasiat ?? 0;
  const teksJumlahWasiat = jmlWasiat === 0 ? '0 (Nihil)' : `${jmlWasiat} ( ${numberToWords(jmlWasiat)} )`;

  // Terbilang Total Akta
  const totalAktaTerbilang = numberToWords(metadata.totalAkta);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const kataPengantarText =
    `Pada hari ini,  ${hariWasiat}, ${tglWasiatIndo}, telah dikirim ke Kantor Pusat Daftar Wasiat ` +
    `Departemen Kehakiman dan HAM RI di Jakarta, I (satu) buah daftar wasiat ` +
    `secara online tertanggal ${tglWasiatIndo}, ${teksJumlahWasiat} Akta Wasiat untuk bulan ${metadata.periodeBulanTahun}, ` +
    `sesuai dengan pasal 16 ayat 1 huruf I, UU No. 30/2004.\n` +
    `Mulai tanggal ${tanggalAwalAkta} s.d. ${tanggalAkhirAkta}, ` +
    `Jumlah akta yang dibuat / dikeluarkan ` +
    `tercatat ${metadata.totalAkta} ( ${totalAktaTerbilang} ) buah akta.`

  const splitIntro = doc.splitTextToSize(kataPengantarText, pageWidth - (marginX * 2));
  doc.text(splitIntro, marginX, 48);

  const startY = 48 + (splitIntro.length * 4) + 3;

  // 3. TABEL 5 KOLOM WAJIB (FR-12 & K-05)
  // Kolom: No. Urut (Repertorium), No. Bulanan (Akta), Tanggal Akta, Sifat Akta (Judul Akta), Nama Penghadap dan/atau yang Diwakili/Kuasa
  const tableData = rows.map(r => [
    r.nomor_urut.toString(),
    r.nomor_bulanan.toString(),
    r.tanggal_akta,
    r.is_batal ? `${r.sifat_akta}\n[STATUS: BATAL]` : r.sifat_akta,
    r.is_batal ? `${r.nama_penghadap}\n(DIBATALKAN RESMI)` : r.nama_penghadap
  ]);

  autoTable(doc, {
    startY: startY,
    margin: { left: marginX, right: marginX, bottom: 25 },
    head: [[
      'No. Urut',
      'No. Bulanan',
      'Tanggal\nAkta',
      'Sifat Akta',
      'Nama Penghadap dan/atau\nyang Diwakili/Kuasa'
    ]],
    body: tableData,
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2,
      lineColor: [180, 180, 180],
      lineWidth: 0.1,
      font: 'helvetica'
    },
    headStyles: {
      fillColor: [240, 243, 246],
      textColor: [20, 20, 20],
      fontStyle: 'bold',
      halign: 'center',
      valign: 'middle'
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 15 },
      1: { halign: 'center', cellWidth: 15 },
      2: { halign: 'center', cellWidth: 30 },
      3: { halign: 'center', cellWidth: 50 },
      4: { halign: 'left' }
    },
    didDrawPage: () => {
      // Custom footer will be handled in loop after doc pages are counted
    }
  });

  const totalPages = (doc.internal as any).getNumberOfPages();

  // Draw spelled page numbers on all pages (FR-12: nomor halaman ditulis dengan ejaan)
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    const spelled = formatSpelledPage(i);
    doc.text(`${spelled} (dari ${formatSpelledPage(totalPages)})`, pageWidth - marginX, pageHeight - 10, { align: 'right' });
  }

  // 4. TANDA TANGAN NOTARIS HANYA DI HALAMAN TERAKHIR (FR-12 & K-05)
  doc.setPage(totalPages);
  const finalY = (doc as any).lastAutoTable ? (doc as any).lastAutoTable.finalY + 12 : pageHeight - 60;

  // If not enough room on the last page for signature block, add a new page
  if (finalY > pageHeight - 45) {
    doc.addPage();
    const newTotalPages = (doc.internal as any).getNumberOfPages();
    doc.setPage(newTotalPages);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.text(`${formatSpelledPage(newTotalPages)}`, pageWidth / 2, pageHeight - 10, { align: 'center' });
    drawSignatureBlock(doc, pageWidth, 25, metadata);
  } else {
    drawSignatureBlock(doc, pageWidth, finalY, metadata);
  }

  // Save the PDF
  doc.save(`Laporan_Bulanan_Notaris_${metadata.periodeBulanTahun.replace(/\s+/g, '_')}.pdf`);
}

function drawSignatureBlock(doc: jsPDF, pageWidth: number, y: number, metadata: MonthlyReportMetadata): void {
  // Misal lebar area blok tanda tangan adalah 60mm dari margin kanan
  const blockWidth = 60;
  const marginX = 15;

  // Titik tengah sumbu X khusus untuk blok tanda tangan
  const blockCenterX = pageWidth - marginX - (blockWidth / 2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Kota Cirebon, ${metadata.tanggalCetak}`, blockCenterX, y, { align: 'center' });
  doc.text('Notaris Kota Cirebon,', blockCenterX, y + 5, { align: 'center' });

  // Space for physical signature / seal
  doc.setFont('helvetica', 'bold');
  doc.text(NOTARY_OFFICE_CONFIG.fullName, blockCenterX, y + 27, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
}