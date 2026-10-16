import { Akta, AktaInput, BatchCommitResult, BatchLog, BatchStagingRow, UserRole } from '../types';
import { validateBatchRows } from '../utils/validationRules';
import { getPeriodeMonth } from '../utils/dateFormatter';
import { saveAuditLog } from './auditService';
import {
  getStoredDeeds,
  saveStoredDeeds,
  getStoredCounterRepertorium,
  saveStoredCounterRepertorium,
  getStoredMonthlyCounters,
  saveStoredMonthlyCounters
} from './migrationService';

const STORAGE_KEY_BATCH_LOGS = 'rekapta_batch_logs';
const STORAGE_KEY_BATCH_STAGING = 'rekapta_batch_staging';

export function getStoredBatchLogs(): BatchLog[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BATCH_LOGS);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function saveStoredBatchLogs(logs: BatchLog[]): void {
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY_BATCH_LOGS, JSON.stringify(logs));
  }
}

export function createBatchStaging(
  filename: string,
  rawRows: AktaInput[],
  actorName: string,
  actorRole: UserRole
): {
  batchLog: BatchLog;
  stagingRows: BatchStagingRow[];
  validationReport: {
    isAllValid: boolean;
    validCount: number;
    invalidCount: number;
  };
} {
  const batchId = `batch-${Date.now()}`;
  const batchCode = `BATCH-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;

  const counterRep = getStoredCounterRepertorium();
  const validation = validateBatchRows(rawRows, counterRep.last_waktu_akta);

  const stagingRows: BatchStagingRow[] = rawRows.map((row, idx) => {
    const rowCheck = validation.rowResults.find(r => r.rowNo === idx + 1);
    const isValid = rowCheck?.result.valid ?? false;
    return {
      id: `stage-${batchId}-${idx + 1}`,
      batch_id: batchId,
      row_no: idx + 1,
      data: row,
      validation_status: isValid ? 'VALID' : 'INVALID',
      validation_message: isValid ? null : (rowCheck?.result.message || 'Data tidak valid')
    };
  });

  const validCount = stagingRows.filter(r => r.validation_status === 'VALID').length;
  const invalidCount = stagingRows.length - validCount;

  const batchLog: BatchLog = {
    id: batchId,
    batch_code: batchCode,
    filename,
    total_records: rawRows.length,
    valid_records: validCount,
    invalid_records: invalidCount,
    status: validation.isAllValid ? 'VALIDATED' : 'STAGED',
    error_summary: validation.isAllValid ? null : {
      invalidCount,
      errors: validation.rowResults.filter(r => !r.result.valid).map(r => ({
        row_no: r.rowNo,
        message: r.result.message
      }))
    },
    uploaded_by: `user-${actorRole.toLowerCase()}`,
    uploaded_by_name: actorName,
    uploaded_at: new Date().toISOString()
  };

  const logs = getStoredBatchLogs();
  saveStoredBatchLogs([batchLog, ...logs]);

  return {
    batchLog,
    stagingRows,
    validationReport: {
      isAllValid: validation.isAllValid,
      validCount,
      invalidCount
    }
  };
}

/**
 * Stage 3: Atomic Commit (FR-06, BR-08)
 * All-or-nothing: if 1 row has validation violation, entire batch is rejected
 * without partial commit to ledger or counter increments.
 */
export async function commitBatch(
  batchLog: BatchLog,
  stagingRows: BatchStagingRow[],
  actorName: string,
  actorRole: UserRole
): Promise<BatchCommitResult> {
  // Check if any row is invalid
  const invalidRow = stagingRows.find(r => r.validation_status === 'INVALID');
  if (invalidRow) {
    // Mark batch rejected
    const logs = getStoredBatchLogs();
    const updatedLogs = logs.map(l => 
      l.id === batchLog.id ? { ...l, status: 'REJECTED' as const } : l
    );
    saveStoredBatchLogs(updatedLogs);

    saveAuditLog(
      actorName,
      actorRole,
      'BATCH_REJECT',
      'batch_logs',
      batchLog.id,
      `Batch ${batchLog.batch_code} Ditolak (Pelanggaran Baris ${invalidRow.row_no})`,
      null,
      { error: invalidRow.validation_message, row: invalidRow.row_no }
    );

    return {
      success: false,
      batch_id: batchLog.id,
      batch_code: batchLog.batch_code,
      committed_count: 0,
      message: `Batch ditolak (all-or-nothing): Baris ${invalidRow.row_no} melanggar aturan (${invalidRow.validation_message}). Tidak ada data yang tersimpan dan counter tidak berubah (BR-08).`,
      errors: [{ row_no: invalidRow.row_no, message: invalidRow.validation_message || '' }]
    };
  }

  // Pre-sort staging rows chronologically before sequential allocation (SRS 3.5)
  const sortedStaging = [...stagingRows].sort((a, b) => {
    const timeA = new Date(`${a.data.tanggal_akta}T${a.data.jam_akta}`).getTime();
    const timeB = new Date(`${b.data.tanggal_akta}T${b.data.jam_akta}`).getTime();
    return timeA - timeB;
  });

  const counterRep = getStoredCounterRepertorium();
  const monthlyCounters = getStoredMonthlyCounters();
  const existingDeeds = getStoredDeeds();

  const newDeeds: Akta[] = [];
  let currentRepNo = counterRep.last_number;
  let lastCommittedTimeStr = counterRep.last_waktu_akta;

  const firstRepNo = currentRepNo + 1;
  let firstAktaNo = 0;
  let lastAktaNo = 0;

  for (let i = 0; i < sortedStaging.length; i++) {
    const item = sortedStaging[i];
    const data = item.data;
    const periode = getPeriodeMonth(data.tanggal_akta);

    // Calculate monthly akta number
    const currentMonthlyCount = monthlyCounters[periode] || 0;
    const nextAktaNo = currentMonthlyCount + 1;
    monthlyCounters[periode] = nextAktaNo;

    if (i === 0) firstAktaNo = nextAktaNo;
    lastAktaNo = nextAktaNo;

    // Cumulative repertorium
    currentRepNo += 1;
    const waktuAkta = `${data.tanggal_akta}T${data.jam_akta.length === 5 ? data.jam_akta + ':00' : data.jam_akta}`;
    lastCommittedTimeStr = waktuAkta;

    const akta: Akta = {
      id: `akta-${batchLog.id}-${i + 1}`,
      nomor_akta: nextAktaNo,
      periode,
      nomor_repertorium: currentRepNo,
      tanggal_akta: data.tanggal_akta,
      jam_akta: data.jam_akta,
      waktu_akta: waktuAkta,
      nama_akta: data.nama_akta,
      jenis_akta: data.jenis_akta,
      para_pihak: data.para_pihak,
      sifat_akta: data.sifat_akta,
      bentuk_dokumen: data.bentuk_dokumen,
      status: 'AKTIF',
      batch_id: batchLog.id,
      created_by: `user-${actorRole.toLowerCase()}`,
      created_by_name: actorName,
      created_at: new Date().toISOString(),
      committed_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    newDeeds.push(akta);
  }

  // ATOMIC COMMIT: Save all simultaneously
  saveStoredDeeds([...existingDeeds, ...newDeeds]);
  saveStoredMonthlyCounters(monthlyCounters);
  saveStoredCounterRepertorium({
    ...counterRep,
    last_number: currentRepNo,
    last_waktu_akta: lastCommittedTimeStr,
    updated_at: new Date().toISOString()
  });

  // Update batch log status
  const logs = getStoredBatchLogs();
  const updatedLogs = logs.map(l =>
    l.id === batchLog.id
      ? {
          ...l,
          status: 'COMMITTED' as const,
          committed_at: new Date().toISOString()
        }
      : l
  );
  saveStoredBatchLogs(updatedLogs);

  // Record audit log
  saveAuditLog(
    actorName,
    actorRole,
    'BATCH_COMMIT',
    'batch_logs',
    batchLog.id,
    `Commit Batch ${batchLog.batch_code} (${newDeeds.length} Akta, Rep. ${firstRepNo} - ${currentRepNo})`,
    null,
    {
      batch_code: batchLog.batch_code,
      count: newDeeds.length,
      first_repertorium_no: firstRepNo,
      last_repertorium_no: currentRepNo,
      first_akta_no: firstAktaNo,
      last_akta_no: lastAktaNo
    }
  );

  return {
    success: true,
    batch_id: batchLog.id,
    batch_code: batchLog.batch_code,
    committed_count: newDeeds.length,
    first_repertorium_no: firstRepNo,
    last_repertorium_no: currentRepNo,
    first_akta_no: firstAktaNo,
    last_akta_no: lastAktaNo,
    message: `Batch ${batchLog.batch_code} berhasil dicatat! Terbit nomor akta ${firstAktaNo} s/d ${lastAktaNo} dan repertorium ${firstRepNo} s/d ${currentRepNo}.`
  };
}
