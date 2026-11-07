/**
 * Layanan Pencadangan & Pemulihan Format Excel Multi-Sheet (.xlsx)
 * Menghasilkan buku kerja Excel 7 sheet dengan tata letak profesional,
 * header navy/indigo, auto column width, dan parser impor dua arah.
 */

import ExcelJS from 'exceljs';
import { DatabaseSnapshotData } from './backupService';
import { generateUUID } from '../utils/uuid';
import { NOTARY_OFFICE_CONFIG } from '../core/config/constants';

const NAVY_HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF1E293B' } // Dark Slate Navy
};

const HEADER_FONT: Partial<ExcelJS.Font> = {
  bold: true,
  color: { argb: 'FFFFFFFF' },
  size: 10,
  name: 'Segoe UI'
};

const BORDER_THIN: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
};

/**
 * Menerapkan tata letak dan gaya pada sebuah worksheet ExcelJS
 */
function applySheetStyling(
  ws: ExcelJS.Worksheet,
  columnDefinitions: { header: string; key: string; width?: number; align?: 'left' | 'center' | 'right' }[]
) {
  ws.columns = columnDefinitions.map((col) => ({
    header: col.header,
    key: col.key,
    width: col.width || 18
  }));

  // Style Header Row (Row 1)
  const headerRow = ws.getRow(1);
  headerRow.height = 28;
  headerRow.eachCell((cell, colNumber) => {
    cell.fill = NAVY_HEADER_FILL;
    cell.font = HEADER_FONT;
    const alignDef = columnDefinitions[colNumber - 1]?.align || 'left';
    cell.alignment = { vertical: 'middle', horizontal: alignDef, wrapText: false };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF0F172A' } },
      bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } }
    };
  });

  // Freeze top header row
  ws.views = [{ state: 'frozen', ySplit: 1, showGridLines: true }];
}

/**
 * Mengisi baris data dan styling zebra striping
 */
function populateDataRows(
  ws: ExcelJS.Worksheet,
  rows: any[],
  colKeys: { key: string; align?: 'left' | 'center' | 'right' }[]
) {
  rows.forEach((item, index) => {
    const rowValues: Record<string, any> = {};
    colKeys.forEach((col) => {
      rowValues[col.key] = item[col.key] !== undefined && item[col.key] !== null ? item[col.key] : '';
    });

    const row = ws.addRow(rowValues);
    row.height = 20;

    const isEven = index % 2 === 0;
    const rowBg = isEven ? 'FFFFFFFF' : 'FFF8FAFC';

    row.eachCell((cell, colNumber) => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: rowBg }
      };
      cell.font = { size: 9.5, name: 'Segoe UI', color: { argb: 'FF1E293B' } };
      cell.border = BORDER_THIN;

      const alignDef = colKeys[colNumber - 1]?.align || 'left';
      cell.alignment = { vertical: 'middle', horizontal: alignDef };
    });
  });

  // Auto-fit column widths based on content
  ws.columns.forEach((column) => {
    if (!column || !column.values) return;
    let maxLength = 0;
    column.values.forEach((v) => {
      const str = v !== undefined && v !== null ? String(v) : '';
      if (str.length > maxLength) maxLength = str.length;
    });
    const calculatedWidth = Math.min(Math.max(maxLength + 3, 12), 65);
    column.width = calculatedWidth;
  });
}

/**
 * Mengekspor snapshot database menjadi berkas Excel multi-sheet (.xlsx) dengan tabel rapi
 */
export async function exportDatabaseToExcel(snapshot: DatabaseSnapshotData): Promise<Blob> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = NOTARY_OFFICE_CONFIG.appName;
  workbook.lastModifiedBy = snapshot.metadata.exportedBy || 'Administrator';
  workbook.created = new Date();
  workbook.modified = new Date();

  // 1. Sheet: Akta_Reguler
  const wsAkta = workbook.addWorksheet('Akta_Reguler');
  const aktaCols = [
    { header: 'ID', key: 'id', align: 'left' as const },
    { header: 'No_Repertorium', key: 'nomor_repertorium', align: 'right' as const },
    { header: 'No_Akta', key: 'nomor_akta', align: 'right' as const },
    { header: 'Periode', key: 'periode', align: 'center' as const },
    { header: 'Tanggal_Akta', key: 'tanggal_akta', align: 'center' as const },
    { header: 'Jam_Akta', key: 'jam_akta', align: 'center' as const },
    { header: 'Waktu_Akta', key: 'waktu_akta', align: 'center' as const },
    { header: 'Nama_Akta', key: 'nama_akta', align: 'left' as const },
    { header: 'Jenis_Akta', key: 'jenis_akta', align: 'left' as const },
    { header: 'Para_Pihak', key: 'para_pihak', align: 'left' as const },
    { header: 'Sifat_Akta', key: 'sifat_akta', align: 'left' as const },
    { header: 'Bentuk_Dokumen', key: 'bentuk_dokumen', align: 'center' as const },
    { header: 'Status', key: 'status', align: 'center' as const },
    { header: 'Alasan_Pembatalan', key: 'alasan_pembatalan', align: 'left' as const },
    { header: 'Dibuat_Oleh', key: 'created_by_name', align: 'left' as const },
    { header: 'Waktu_Dibuat', key: 'created_at', align: 'center' as const }
  ];
  applySheetStyling(wsAkta, aktaCols);
  populateDataRows(wsAkta, snapshot.tables.akta || [], aktaCols);

  // 2. Sheet: Akta_Khusus
  const wsKhusus = workbook.addWorksheet('Akta_Khusus');
  const khususCols = [
    { header: 'ID', key: 'id', align: 'left' as const },
    { header: 'No_Repertorium', key: 'nomor_repertorium', align: 'center' as const },
    { header: 'No_Akta', key: 'nomor_akta', align: 'center' as const },
    { header: 'Periode', key: 'periode', align: 'center' as const },
    { header: 'Tanggal_Akta', key: 'tanggal_akta', align: 'center' as const },
    { header: 'Jam_Akta', key: 'jam_akta', align: 'center' as const },
    { header: 'Nama_Akta', key: 'nama_akta', align: 'left' as const },
    { header: 'Jenis_Akta', key: 'jenis_akta', align: 'left' as const },
    { header: 'Para_Pihak', key: 'para_pihak', align: 'left' as const },
    { header: 'Sifat_Akta', key: 'sifat_akta', align: 'left' as const },
    { header: 'Bentuk_Dokumen', key: 'bentuk_dokumen', align: 'center' as const },
    { header: 'Status', key: 'status', align: 'center' as const },
    { header: 'Alasan_Khusus', key: 'alasan_khusus', align: 'left' as const },
    { header: 'Dibuat_Oleh', key: 'created_by_name', align: 'left' as const },
    { header: 'Waktu_Dibuat', key: 'created_at', align: 'center' as const }
  ];
  applySheetStyling(wsKhusus, khususCols);
  populateDataRows(wsKhusus, snapshot.tables.akta_khusus || [], khususCols);

  // 3. Sheet: audit_logs
  const wsAudit = workbook.addWorksheet('audit_logs');
  const auditCols = [
    { header: 'ID', key: 'id', align: 'left' as const },
    { header: 'Actor_ID', key: 'actor_id', align: 'left' as const },
    { header: 'Waktu', key: 'created_at', align: 'center' as const },
    { header: 'Aktor', key: 'actor_name', align: 'left' as const },
    { header: 'Role', key: 'actor_role', align: 'center' as const },
    { header: 'Aksi', key: 'action', align: 'center' as const },
    { header: 'Tabel', key: 'table_name', align: 'left' as const },
    { header: 'Record_ID', key: 'record_id', align: 'left' as const },
    { header: 'Identitas_Record', key: 'record_identifier', align: 'left' as const },
    { header: 'Before_State', key: 'before_state', align: 'left' as const },
    { header: 'After_State', key: 'after_state', align: 'left' as const },
    { header: 'Test_Run_ID', key: 'test_run_id', align: 'left' as const },
    { header: 'IP_Address', key: 'ip_address', align: 'center' as const }
  ];
  applySheetStyling(wsAudit, auditCols);
  populateDataRows(wsAudit, snapshot.tables.audit_logs || [], auditCols);

  // 4. Sheet: Batch_Logs
  const wsBatch = workbook.addWorksheet('Batch_Logs');
  const batchCols = [
    { header: 'ID', key: 'id', align: 'left' as const },
    { header: 'Waktu', key: 'created_at', align: 'center' as const },
    { header: 'Nama_File', key: 'file_name', align: 'left' as const },
    { header: 'Total_Baris', key: 'total_rows', align: 'right' as const },
    { header: 'Baris_Sukses', key: 'committed_rows', align: 'right' as const },
    { header: 'Baris_Error', key: 'error_rows', align: 'right' as const },
    { header: 'Status', key: 'status', align: 'center' as const },
    { header: 'Operator', key: 'actor_name', align: 'left' as const },
    { header: 'Role', key: 'actor_role', align: 'center' as const }
  ];
  applySheetStyling(wsBatch, batchCols);
  populateDataRows(wsBatch, snapshot.tables.batch_logs || [], batchCols);

  // 5. Sheet: Counter_Repertorium
  const wsCounterRep = workbook.addWorksheet('Counter_Repertorium');
  const repCols = [
    { header: 'ID', key: 'id', align: 'right' as const },
    { header: 'Last_Number', key: 'last_number', align: 'right' as const },
    { header: 'Last_Waktu_Akta', key: 'last_waktu_akta', align: 'center' as const },
    { header: 'Updated_At', key: 'updated_at', align: 'center' as const }
  ];
  applySheetStyling(wsCounterRep, repCols);
  populateDataRows(wsCounterRep, snapshot.tables.counter_repertorium || [], repCols);

  // 6. Sheet: Counter_Bulanan
  const wsCounterMonthly = workbook.addWorksheet('Counter_Bulanan');
  const monthlyCols = [
    { header: 'Periode', key: 'periode', align: 'center' as const },
    { header: 'Last_Number', key: 'last_number', align: 'right' as const },
    { header: 'Created_At', key: 'created_at', align: 'center' as const },
    { header: 'Updated_At', key: 'updated_at', align: 'center' as const }
  ];
  applySheetStyling(wsCounterMonthly, monthlyCols);
  populateDataRows(wsCounterMonthly, snapshot.tables.counter_akta_bulanan || [], monthlyCols);

  // 7. Sheet: Profil_Sistem
  const wsProfile = workbook.addWorksheet('Profil_Sistem');
  const profileCols = [
    { header: 'Parameter', key: 'key', align: 'left' as const },
    { header: 'Nilai', key: 'value', align: 'left' as const },
    { header: 'Keterangan', key: 'notes', align: 'left' as const }
  ];
  applySheetStyling(wsProfile, profileCols);
  const profileData = [
    { key: 'Sistem', value: snapshot.metadata.system, notes: 'Sistem Informasi Buku Repertorium Notaris Digital' },
    { key: 'Versi', value: snapshot.metadata.version, notes: 'Versi arsitektur snapshot' },
    { key: 'Kantor_Notaris', value: snapshot.metadata.notaryOffice, notes: 'Identitas Kantor Notaris & PPAT' },
    { key: 'Nama_Notaris', value: snapshot.metadata.notaryName, notes: 'Pejabat Pembuat Akta' },
    { key: 'Waktu_Ekspor', value: snapshot.metadata.exportTimestamp, notes: 'Waktu pembuatan berkas cadangan (ISO 8601)' },
    { key: 'Operator_Ekspor', value: snapshot.metadata.exportedBy, notes: 'Pengguna yang membuat cadangan' },
    { key: 'Peran_Operator', value: snapshot.metadata.exportedRole, notes: 'Hak akses saat pembuatan cadangan' },
    { key: 'Total_Akta_Reguler', value: String(snapshot.metadata.totalRecords.akta), notes: 'Jumlah rekaman tabel public.akta' },
    { key: 'Total_Akta_Khusus', value: String(snapshot.metadata.totalRecords.akta_khusus), notes: 'Jumlah rekaman tabel public.akta_khusus' },
    { key: 'Total_audit_logs', value: String(snapshot.metadata.totalRecords.audit_logs), notes: 'Jumlah rekaman jejak audit sistem' },
    { key: 'Total_Batch_Logs', value: String(snapshot.metadata.totalRecords.batch_logs), notes: 'Jumlah rekaman riwayat impor batch' }
  ];
  populateDataRows(wsProfile, profileData, profileCols);

  // Generate buffer
  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
}

/**
 * Membaca baris-baris dari worksheet menjadi array of object
 */
function readWorksheetRows(worksheet: ExcelJS.Worksheet): Record<string, any>[] {
  const rows: Record<string, any>[] = [];
  const headerMap: Record<number, string> = {};

  worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) {
      // Map headers
      row.eachCell((cell, colNumber) => {
        const val = cell.value !== undefined && cell.value !== null ? String(cell.value).trim().toLowerCase() : '';
        headerMap[colNumber] = val;
      });
    } else {
      const rowObj: Record<string, any> = {};
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        const header = headerMap[colNumber];
        if (header) {
          let cellValue: any = cell.value;
          // Handle object cell values (rich text, formulas, hyperlinks)
          if (cellValue && typeof cellValue === 'object') {
            if ('text' in cellValue) cellValue = cellValue.text;
            else if ('result' in cellValue) cellValue = cellValue.result;
            else if ('richText' in cellValue) {
              cellValue = cellValue.richText.map((t: any) => t.text).join('');
            }
          }
          rowObj[header] = cellValue !== undefined && cellValue !== null ? String(cellValue).trim() : '';
        }
      });
      // Pastikan baris tidak kosong total
      if (Object.values(rowObj).some((v) => v !== '')) {
        rows.push(rowObj);
      }
    }
  });

  return rows;
}

/**
 * Mengimpor berkas Excel multi-sheet (.xlsx) dan mengonversinya menjadi DatabaseSnapshotData utuh
 */
export async function parseExcelBackupFile(arrayBuffer: ArrayBuffer): Promise<DatabaseSnapshotData> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(arrayBuffer);

  const tables: DatabaseSnapshotData['tables'] = {
    akta: [],
    akta_khusus: [],
    audit_logs: [],
    repertorium: [],
    batch_staging: [],
    batch_logs: [],
    counter_repertorium: [],
    counter_akta_bulanan: []
  };

  let exportedBy = 'Administrator';
  let exportedRole = 'NOTARIS';
  let exportTimestamp = new Date().toISOString();
  let notaryOffice = NOTARY_OFFICE_CONFIG.fullName;
  let notaryName = NOTARY_OFFICE_CONFIG.roleTitle;

  // 1. Baca Profil_Sistem jika ada
  const wsProfile = workbook.getWorksheet('Profil_Sistem') || workbook.worksheets.find(ws => ws.name.toLowerCase().includes('profil'));
  if (wsProfile) {
    const profileRows = readWorksheetRows(wsProfile);
    profileRows.forEach(row => {
      const param = String(row['parameter'] || row['kunci'] || '').toLowerCase();
      const val = row['nilai'] || row['value'] || '';
      if (param.includes('waktu_ekspor')) exportTimestamp = val || exportTimestamp;
      if (param.includes('operator')) exportedBy = val || exportedBy;
      if (param.includes('peran')) exportedRole = val || exportedRole;
      if (param.includes('kantor')) notaryOffice = val || notaryOffice;
      if (param.includes('nama_notaris')) notaryName = val || notaryName;
    });
  }

  // 2. Baca Akta_Reguler
  const wsAkta = workbook.getWorksheet('Akta_Reguler') || workbook.worksheets.find(ws => ws.name.toLowerCase().includes('akta_reguler') || ws.name.toLowerCase() === 'akta');
  if (wsAkta) {
    const aktaRows = readWorksheetRows(wsAkta);
    tables.akta = aktaRows.map((r, idx) => {
      const rawId = r['id'] || r['uuid'];
      const id = rawId && rawId.length >= 20 ? rawId : generateUUID();
      const nomorRep = Number(r['no_repertorium'] || r['nomor_repertorium'] || (idx + 1));
      const nomorAkta = Number(r['no_akta'] || r['nomor_akta'] || 1);
      const tanggalAkta = r['tanggal_akta'] || new Date().toISOString().slice(0, 10);
      const jamAkta = r['jam_akta'] || '10:00';
      const status = (r['status'] || 'AKTIF').toUpperCase().includes('BATAL') ? 'BATAL' : 'AKTIF';

      return {
        id,
        nomor_repertorium: nomorRep,
        nomor_akta: nomorAkta,
        periode: r['periode'] || tanggalAkta.slice(0, 7) + '-01',
        tanggal_akta: tanggalAkta,
        jam_akta: jamAkta,
        waktu_akta: r['waktu_akta'] || `${tanggalAkta} ${jamAkta}:00`,
        nama_akta: r['nama_akta'] || 'Akta Notaris',
        jenis_akta: r['jenis_akta'] || 'Akta Notaris',
        para_pihak: r['para_pihak'] || '-',
        sifat_akta: r['sifat_akta'] || 'Peralihan Hak',
        bentuk_dokumen: r['bentuk_dokumen'] || 'Minuta',
        status,
        alasan_pembatalan: r['alasan_pembatalan'] || null,
        created_by_name: r['dibuat_oleh'] || r['created_by_name'] || exportedBy,
        created_at: r['waktu_dibuat'] || r['created_at'] || new Date().toISOString(),
        committed_at: r['waktu_dibuat'] || r['committed_at'] || new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
    });

    // Auto-generate tabel repertorium dari akta
    tables.repertorium = tables.akta.map(a => ({
      id: generateUUID(),
      nomor_repertorium: a.nomor_repertorium,
      akta_id: a.id, // FK wajib menuju public.akta.id
      nomor_akta: a.nomor_akta,
      tanggal_akta: a.tanggal_akta,
      nama_akta: a.nama_akta,
      para_pihak: a.para_pihak,
      status: a.status,
      created_at: a.created_at
    }));
  }

  // 3. Baca Akta_Khusus
  const wsKhusus = workbook.getWorksheet('Akta_Khusus') || workbook.worksheets.find(ws => ws.name.toLowerCase().includes('khusus'));
  if (wsKhusus) {
    const khususRows = readWorksheetRows(wsKhusus);
    tables.akta_khusus = khususRows.map((r, idx) => {
      const rawId = r['id'] || r['uuid'];
      const id = rawId && rawId.length >= 20 ? rawId : generateUUID();
      return {
        id,
        nomor_repertorium: r['no_repertorium'] || r['nomor_repertorium'] || `K-${idx + 1}`,
        nomor_akta: r['no_akta'] || r['nomor_akta'] || '-',
        periode: r['periode'] || new Date().toISOString().slice(0, 7) + '-01',
        tanggal_akta: r['tanggal_akta'] || new Date().toISOString().slice(0, 10),
        jam_akta: r['jam_akta'] || '10:00',
        nama_akta: r['nama_akta'] || 'Akta Khusus',
        jenis_akta: r['jenis_akta'] || 'Akta Khusus',
        para_pihak: r['para_pihak'] || '-',
        sifat_akta: r['sifat_akta'] || '-',
        bentuk_dokumen: r['bentuk_dokumen'] || 'Minuta',
        status: (r['status'] || 'AKTIF').toUpperCase().includes('BATAL') ? 'BATAL' : 'AKTIF',
        alasan_khusus: r['alasan_khusus'] || 'Akta Anomali / Khusus',
        created_by_name: r['dibuat_oleh'] || r['created_by_name'] || exportedBy,
        created_at: r['waktu_dibuat'] || r['created_at'] || new Date().toISOString(),
        committed_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
    });
  }

  // 4. Baca audit_logs
  const wsAudit = workbook.getWorksheet('audit_logs') ||
    workbook.worksheets.find(ws => ws.name.toLowerCase().includes('audit'));

  if (wsAudit) {
    const auditRows = readWorksheetRows(wsAudit);

    tables.audit_logs = auditRows.map(r => ({
      id: r['id'] && r['id'].length >= 20
        ? r['id']
        : generateUUID(),

      actor_id: r['actor_id'] || null,
      actor_name: r['aktor'] || r['actor_name'] || 'System',
      actor_role: r['role'] || r['actor_role'] || 'NOTARIS',
      action: r['aksi'] || r['action'] || 'INSERT',
      table_name: r['tabel'] || r['table_name'] || 'system',

      // record_id wajib UUID
      record_id: r['record_id'] || generateUUID(),

      record_identifier:
        r['identitas_record'] ||
        r['record_identifier'] ||
        null,

      before_state: r['before_state'] || null,
      after_state: r['after_state'] || null,
      test_run_id: r['test_run_id'] || null,

      ip_address: r['ip_address'] || '127.0.0.1',
      created_at:
        r['waktu'] ||
        r['created_at'] ||
        new Date().toISOString()
    }));
  }

  // 5. Baca Batch_Logs
  const wsBatch = workbook.getWorksheet('Batch_Logs') || workbook.worksheets.find(ws => ws.name.toLowerCase().includes('batch'));
  if (wsBatch) {
    const batchRows = readWorksheetRows(wsBatch);
    tables.batch_logs = batchRows.map(r => ({
      id: r['id'] && r['id'].length >= 20 ? r['id'] : generateUUID(),
      created_at: r['waktu'] || r['created_at'] || new Date().toISOString(),
      file_name: r['nama_file'] || r['file_name'] || 'Batch Upload',
      total_rows: Number(r['total_baris'] || r['total_rows'] || 0),
      committed_rows: Number(r['baris_sukses'] || r['committed_rows'] || 0),
      error_rows: Number(r['baris_error'] || r['error_rows'] || 0),
      status: r['status'] || 'SUCCESS',
      actor_name: r['operator'] || r['actor_name'] || exportedBy,
      actor_role: r['role'] || r['actor_role'] || exportedRole
    }));
  }

  // 6. Baca Counter_Repertorium
  const wsCounterRep = workbook.getWorksheet('Counter_Repertorium') || workbook.worksheets.find(ws => ws.name.toLowerCase().includes('counter_rep'));
  if (wsCounterRep) {
    const repRows = readWorksheetRows(wsCounterRep);
    tables.counter_repertorium = repRows.map(r => ({
      id: 1,
      last_number: Number(r['last_number'] || r['last_number_repertorium'] || 0),
      last_waktu_akta: r['last_waktu_akta'] || null,
      updated_at: r['updated_at'] || new Date().toISOString()
    }));
  }

  // 7. Baca Counter_Bulanan
  const wsCounterMonthly = workbook.getWorksheet('Counter_Bulanan') || workbook.worksheets.find(ws => ws.name.toLowerCase().includes('bulanan'));
  if (wsCounterMonthly) {
    const monthlyRows = readWorksheetRows(wsCounterMonthly);
    tables.counter_akta_bulanan = monthlyRows.map(r => ({
      periode: r['periode'] || new Date().toISOString().slice(0, 7) + '-01',
      last_number: Number(r['last_number'] || r['last_number_akta'] || 0),
      created_at: r['created_at'] || r['updated_at'] || exportTimestamp,
      updated_at: r['updated_at'] || exportTimestamp
    }));
  }

  const snapshot: DatabaseSnapshotData = {
    metadata: {
      system: NOTARY_OFFICE_CONFIG.appName,
      version: '2.4.0',
      exportTimestamp,
      notaryOffice,
      notaryName,
      exportedBy,
      exportedRole,
      totalRecords: {
        akta: tables.akta.length,
        akta_khusus: tables.akta_khusus.length,
        audit_logs: tables.audit_logs.length,
        repertorium: tables.repertorium.length,
        batch_staging: tables.batch_staging.length,
        batch_logs: tables.batch_logs.length,
        counter_repertorium: tables.counter_repertorium.length,
        counter_akta_bulanan: tables.counter_akta_bulanan.length
      }
    },
    tables
  };

  return snapshot;
}
