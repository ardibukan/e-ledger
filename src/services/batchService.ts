import { Akta, AktaInput, AktaClassificationMeta, BatchCommitResult, BatchLog, BatchStagingRow, UserRole } from '../types';
import { validateBatchRows } from '../utils/validationRules';
import { getPeriodeMonth } from '../utils/dateFormatter';
import { saveAuditLog } from './auditService';
import { getSupabaseClient } from '../core/supabase/client';
import { generateUUID } from '../utils/uuid';
import type { SupabaseClient } from '@supabase/supabase-js';
import { classifyNotaryDeed } from '../utils/classifier';
import { DICTIONARY_VERSION, resolveDashboardGroupFromJenisAkta } from './dictionaryService';
import {
  getStoredDeeds,
  saveStoredDeeds,
  getStoredCounterRepertorium,
  saveStoredCounterRepertorium,
  getStoredMonthlyCounters,
  saveStoredMonthlyCounters
} from './migrationService';

const STORAGE_KEY_BATCH_LOGS = 'rekapta_batch_logs';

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
  actorRole: UserRole,
  testRunId?: string,
  options?: { minIntervalMinutes?: number; isFidusia?: boolean }
): {
  batchLog: BatchLog;
  stagingRows: BatchStagingRow[];
  validationReport: {
    isAllValid: boolean;
    validCount: number;
    invalidCount: number;
  };
} {
  // Use RFC 4122 v4 UUID for PostgreSQL UUID compatibility
  const batchId = generateUUID();
  const batchCode = `BATCH-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;

  const counterRep = getStoredCounterRepertorium();
  const validation = validateBatchRows(rawRows, counterRep.last_waktu_akta, options);

  const stagingRows: BatchStagingRow[] = rawRows.map((row, idx) => {
    const rowCheck = validation.rowResults.find((r) => r.rowNo === idx + 1);
    const isValid = rowCheck?.result.valid ?? false;
    return {
      id: generateUUID(),
      batch_id: batchId,
      row_no: idx + 1,
      data: row,
      validation_status: isValid ? 'VALID' : 'INVALID',
      validation_message: isValid ? null : rowCheck?.result.message || 'Data tidak valid'
    };
  });

  const validCount = stagingRows.filter((r) => r.validation_status === 'VALID').length;
  const invalidCount = stagingRows.length - validCount;

  const batchLog: BatchLog = {
    id: batchId,
    batch_code: batchCode,
    filename,
    total_records: rawRows.length,
    valid_records: validCount,
    invalid_records: invalidCount,
    status: validation.isAllValid ? 'VALIDATED' : 'STAGED',
    test_run_id: testRunId || null,
    error_summary: validation.isAllValid
      ? null
      : {
        invalidCount,
        errors: validation.rowResults
          .filter((r) => !r.result.valid)
          .map((r) => ({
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
 * Menyimpan data staging batch_logs dan baris batch_staging secara fisik ke Supabase PostgreSQL
 */
export async function stageBatchToSupabase(
  client: SupabaseClient,
  batchLog: BatchLog,
  stagingRows: BatchStagingRow[]
): Promise<void> {
  // 1. Simpan header batch_logs
  const { error: batchErr } = await client.from('batch_logs').upsert({
    id: batchLog.id,
    batch_code: batchLog.batch_code,
    filename: batchLog.filename,
    total_records: batchLog.total_records,
    valid_records: batchLog.valid_records,
    invalid_records: batchLog.invalid_records,
    status: batchLog.status,
    error_summary: batchLog.error_summary || null,
    test_run_id: batchLog.test_run_id || null,
    uploaded_by_name: batchLog.uploaded_by_name || 'System',
    uploaded_at: batchLog.uploaded_at
  });
  if (batchErr && batchErr.code !== '23505') {
    console.warn('stageBatchToSupabase batch_logs notice:', batchErr.message);
  }

  // 2. Simpan setiap baris batch_staging
  if (stagingRows.length > 0) {
    const rowsToInsert = stagingRows.map((r) => ({
      id: r.id,
      batch_id: batchLog.id,
      row_no: r.row_no,
      data: r.data,
      validation_status: r.validation_status,
      validation_message: r.validation_message || null
    }));
    const { error: stagingErr } = await client.from('batch_staging').upsert(rowsToInsert);
    if (stagingErr) {
      console.warn('stageBatchToSupabase batch_staging notice:', stagingErr.message);
    }
  }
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
  actorRole: UserRole,
  clientOverride?: SupabaseClient
): Promise<BatchCommitResult> {
  const client = clientOverride || getSupabaseClient();

  // Pre-condition: check quota (BR-15 max 100 akta per batch)
  if (stagingRows.length > 100) {
    if (client) {
      await client.from('batch_logs').upsert({
        id: batchLog.id,
        batch_code: batchLog.batch_code,
        filename: batchLog.filename,
        total_records: stagingRows.length,
        valid_records: 0,
        invalid_records: stagingRows.length,
        status: 'REJECTED',
        test_run_id: batchLog.test_run_id || null,
        error_summary: {
          error: 'Kuota melebihi batas maksimal 100 akta per batch (BR-15).'
        },
        uploaded_by_name: actorName,
        uploaded_at: batchLog.uploaded_at || new Date().toISOString()
      });
    }
    return {
      success: false,
      batch_id: batchLog.id,
      batch_code: batchLog.batch_code,
      committed_count: 0,
      message: 'Batch ditolak: Kuota melebihi batas maksimal 100 akta per batch (BR-15).'
    };
  }

  // Pre-condition: verify all rows are valid (BR-08 All-or-Nothing)
  const invalidRow = stagingRows.find((r) => r.validation_status === 'INVALID');
  if (invalidRow) {
    const logs = getStoredBatchLogs();
    const updatedLogs = logs.map((l) =>
      l.id === batchLog.id ? { ...l, status: 'REJECTED' as const } : l
    );
    saveStoredBatchLogs(updatedLogs);

    if (client) {
      await client.from('batch_logs').upsert({
        id: batchLog.id,
        batch_code: batchLog.batch_code,
        filename: batchLog.filename,
        total_records: stagingRows.length,
        valid_records: stagingRows.filter((r) => r.validation_status === 'VALID').length,
        invalid_records: stagingRows.filter((r) => r.validation_status === 'INVALID').length,
        status: 'REJECTED',
        test_run_id: batchLog.test_run_id || null,
        error_summary: {
          invalidCount: stagingRows.filter((r) => r.validation_status === 'INVALID').length,
          errors: stagingRows
            .filter((r) => r.validation_status === 'INVALID')
            .map((r) => ({
              row_no: r.row_no,
              message: r.validation_message || 'Data tidak valid'
            }))
        },
        uploaded_by_name: actorName,
        uploaded_at: batchLog.uploaded_at || new Date().toISOString()
      });
    }

    saveAuditLog(
      actorName,
      actorRole,
      'BATCH_REJECT',
      'batch_logs',
      batchLog.id,
      `Reject Batch ${batchLog.batch_code} (All-or-Nothing)`,
      null,
      { error: invalidRow.validation_message, row_no: invalidRow.row_no }
    );

    return {
      success: false,
      batch_id: batchLog.id,
      batch_code: batchLog.batch_code,
      committed_count: 0,
      message: `Batch ditolak (All-or-Nothing): Baris ${invalidRow.row_no} melanggar aturan (${invalidRow.validation_message}). Tidak ada data yang tersimpan dan counter tidak berubah (BR-08).`,
      errors: [{ row_no: invalidRow.row_no, message: invalidRow.validation_message || '' }]
    };
  }

  // Pre-sort staging rows chronologically before sequential allocation (SRS 3.5)
  const sortedStaging = [...stagingRows].sort((a, b) => {
    const timeA = new Date(`${a.data.tanggal_akta}T${a.data.jam_akta}`).getTime();
    const timeB = new Date(`${b.data.tanggal_akta}T${b.data.jam_akta}`).getTime();
    return timeA - timeB;
  });

  // === SUPABASE ACTIVE PERSISTENCE ===
  if (client) {
    try {
      // 1. Simpan header batch_logs ke Supabase
      const { error: batchInsertErr } = await client.from('batch_logs').upsert({
        id: batchLog.id,
        batch_code: batchLog.batch_code,
        filename: batchLog.filename,
        total_records: sortedStaging.length,
        valid_records: sortedStaging.length,
        invalid_records: 0,
        status: 'STAGED',
        test_run_id: batchLog.test_run_id || null,
        uploaded_by_name: actorName,
        uploaded_at: batchLog.uploaded_at || new Date().toISOString()
      });

      if (batchInsertErr && batchInsertErr.code !== '23505') {
        const isTableMissing =
          batchInsertErr.code === '42P01' ||
          batchInsertErr.message?.toLowerCase().includes('does not exist') ||
          batchInsertErr.message?.toLowerCase().includes('relation');
        const isRlsError =
          batchInsertErr.code === '42501' ||
          batchInsertErr.message?.toLowerCase().includes('permission denied') ||
          batchInsertErr.message?.toLowerCase().includes('row-level security');

        return {
          success: false,
          batch_id: batchLog.id,
          batch_code: batchLog.batch_code,
          committed_count: 0,
          message: isTableMissing
            ? `Tabel 'batch_logs' belum dibuat di basis data Supabase Anda. Buka menu Skrip SQL di bilah atas dan jalankan skrip migrasi lengkap pada SQL Editor Supabase.`
            : isRlsError
              ? `Izin INSERT pada tabel 'batch_logs' diblokir oleh RLS Supabase. Pastikan kebijakan RLS telah dijalankan di SQL Editor Supabase.`
              : `Gagal membuat batch di Supabase: ${batchInsertErr.message} (Kode: ${batchInsertErr.code}).`
        };
      }

      // Pastikan baris batch_staging tersimpan di database
      const stagingToUpsert = sortedStaging.map((r) => ({
        id: r.id,
        batch_id: batchLog.id,
        row_no: r.row_no,
        data: r.data,
        validation_status: r.validation_status,
        validation_message: r.validation_message || null
      }));
      await client.from('batch_staging').upsert(stagingToUpsert);

      // 2. Atomic Batch Commit melalui satu RPC PostgreSQL
      const { data: rpcResult, error: rpcErr } = await client.rpc(
        'catat_akta_batch',
        {
          p_batch_id: batchLog.id,
          p_test_run_id: batchLog.test_run_id ?? null
        }
      );

      // Jika RPC gagal, seluruh transaksi PostgreSQL otomatis rollback
      if (rpcErr || !rpcResult?.success) {
        const errMsg = rpcErr?.message || 'Batch commit gagal di PostgreSQL.';

        console.error('Atomic batch commit failed:', rpcErr);

        return {
          success: false,
          batch_id: batchLog.id,
          batch_code: batchLog.batch_code,
          committed_count: 0,
          message: `Gagal commit batch ${batchLog.batch_code}: ${errMsg}`
        };
      }

      // 3. Bangun data Akta lokal berdasarkan hasil RPC
      const now = new Date().toISOString();

      const committedSupabaseDeeds: Akta[] = rpcResult.results.map((item: any, idx: number) => {
        const stagedData = sortedStaging[idx]?.data || {};
        const data = { ...stagedData, ...(item.data || {}) };
        const classification = data.classification ?? stagedData.classification;
        const fallbackEval = !classification ? classifyNotaryDeed(data.nama_akta || '') : null;
        const resolvedGroup = classification?.dashboard_group
          ?? fallbackEval?.category?.dashboardGroup
          ?? resolveDashboardGroupFromJenisAkta(data.jenis_akta || 'Lainnya / Umum');

        const meta: AktaClassificationMeta = classification ?? {
          category_id: fallbackEval?.category?.id ?? null,
          dashboard_group: resolvedGroup,
          jenis_akta_snapshot: data.jenis_akta || 'Lainnya / Umum',
          status: fallbackEval?.status ?? 'UNKNOWN',
          match_method: fallbackEval?.matchMethod ?? 'NONE',
          confidence: fallbackEval?.confidence ?? 0,
          dictionary_version: DICTIONARY_VERSION,
          is_manual_override:
            Boolean(fallbackEval?.category?.name) &&
            fallbackEval?.category?.name !== data.jenis_akta,
          alasan_koreksi: null,
        };

        return {
          id: item.out_id,
          nomor_akta: item.out_nomor_akta,
          periode: getPeriodeMonth(data.tanggal_akta),
          nomor_repertorium: item.out_nomor_repertorium,
          tanggal_akta: data.tanggal_akta,
          jam_akta: data.jam_akta,
          waktu_akta: item.out_waktu_akta,
          nama_akta: data.nama_akta,
          jenis_akta: data.jenis_akta,
          para_pihak: data.para_pihak,
          sifat_akta: data.sifat_akta || data.nama_akta,
          bentuk_dokumen: data.bentuk_dokumen || 'Minuta',
          classification: meta,
          status: 'AKTIF',
          batch_id: batchLog.id,
          test_run_id: batchLog.test_run_id ?? null,
          created_by: `user-${actorRole.toLowerCase()}`,
          created_by_name: actorName,
          created_at: now,
          committed_at: now,
          updated_at: now
        } as Akta;
      });

      const classificationItems = committedSupabaseDeeds.map((deed) => ({
        akta_id: deed.id,
        category_id: deed.classification?.category_id ?? null,
        dashboard_group: deed.classification?.dashboard_group ?? 'OTHER',
        jenis_akta_snapshot: deed.classification?.jenis_akta_snapshot || deed.jenis_akta,
        status: deed.classification?.status ?? 'UNKNOWN',
        match_method: deed.classification?.match_method ?? 'NONE',
        confidence: deed.classification?.confidence ?? 0,
        dictionary_version: deed.classification?.dictionary_version || DICTIONARY_VERSION,
        is_manual_override: Boolean(deed.classification?.is_manual_override),
        alasan_koreksi: deed.classification?.alasan_koreksi ?? null,
      }));
      const { data: classificationResult, error: classificationError } = await client.rpc(
        'simpan_klasifikasi_akta_batch',
        {
          p_batch_id: batchLog.id,
          p_items: classificationItems,
          p_actor_name: actorName,
        }
      );
      const classificationWarning =
        classificationError ||
        !classificationResult?.success ||
        classificationResult.saved_count !== classificationItems.length
        ? ` Metadata klasifikasi batch belum tersimpan: ${
            classificationError?.message || classificationResult?.message || 'respons RPC tidak valid'
          }.`
        : '';
      if (classificationWarning) {
        console.warn('Failed to save batch classification snapshots:', classificationWarning);
      }

      // 4. Ambil nomor hasil commit dari PostgreSQL
      const firstRep = rpcResult.first_repertorium_no;
      const lastRep = rpcResult.last_repertorium_no;
      const firstAkta = rpcResult.first_akta_no;
      const lastAkta = rpcResult.last_akta_no;

      // 5. Sinkronisasi mirror lokal
      // Kegagalan localStorage tidak boleh dianggap sebagai kegagalan commit,
      // karena transaksi PostgreSQL sudah berhasil.
      let mirrorWarning = '';

      try {
        const existingDeeds = getStoredDeeds();

        saveStoredDeeds([
          ...existingDeeds,
          ...committedSupabaseDeeds
        ]);

        saveStoredCounterRepertorium({
          id: 1,
          last_number: lastRep,
          last_waktu_akta:
            committedSupabaseDeeds[
              committedSupabaseDeeds.length - 1
            ].waktu_akta,
          updated_at: now
        });
      } catch (mirrorErr: any) {
        console.error('Local mirror synchronization failed:', mirrorErr);

        mirrorWarning =
          ' Commit PostgreSQL berhasil, tetapi sinkronisasi data lokal gagal. Silakan muat ulang data dari Supabase.';
      }

      // 6. Hasil commit
      return {
        success: true,
        persistedTo: 'SUPABASE',
        batch_id: batchLog.id,
        batch_code: batchLog.batch_code,
        committed_count: rpcResult.committed_count,
        first_repertorium_no: firstRep,
        last_repertorium_no: lastRep,
        first_akta_no: firstAkta,
        last_akta_no: lastAkta,
        message: `Batch ${batchLog.batch_code} BERHASIL DISIMPAN! Terbit nomor akta No. ${firstAkta} s/d No. ${lastAkta} dan repertorium R-${firstRep} s/d R-${lastRep}.${mirrorWarning}${classificationWarning}`,
        deeds: committedSupabaseDeeds
      };
    } catch (err: any) {
      console.error('Error committing batch to Supabase:', err);
      return {
        success: false,
        batch_id: batchLog.id,
        batch_code: batchLog.batch_code,
        committed_count: 0,
        message: `Terjadi kesalahan saat menyimpan batch ke Supabase: ${err?.message || 'Periksa koneksi database Anda.'}`
      };
    }
  } else {
    // SOT Blockade
    return {
      success: false,
      batch_id: batchLog.id,
      batch_code: batchLog.batch_code,
      committed_count: 0,
      message: 'Komit batch diblokir: Supabase belum terhubung. Sebagai Single Source of Truth (SOT), nomor akta massal wajib dialokasikan langsung oleh PostgreSQL untuk mencegah nomor ganda/race condition. Sambungkan Supabase di menu Basis Data terlebih dahulu.'
    };
  }

  // === LOCAL TRANSACTION ENGINE FALLBACK ===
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
      id: generateUUID(),
      nomor_akta: nextAktaNo,
      periode,
      nomor_repertorium: currentRepNo,
      tanggal_akta: data.tanggal_akta,
      jam_akta: data.jam_akta,
      waktu_akta: waktuAkta,
      nama_akta: data.nama_akta,
      jenis_akta: data.jenis_akta,
      para_pihak: data.para_pihak,
      sifat_akta: data.sifat_akta || data.nama_akta,
      bentuk_dokumen: data.bentuk_dokumen || 'Minuta',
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
  const updatedLogs = logs.map((l) =>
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
    `Commit Batch ${batchLog.batch_code} (${newDeeds.length} Akta, R-${firstRepNo} - R-${currentRepNo})`,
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
    persistedTo: 'LOCAL_STORAGE',
    batch_id: batchLog.id,
    batch_code: batchLog.batch_code,
    committed_count: newDeeds.length,
    first_repertorium_no: firstRepNo,
    last_repertorium_no: currentRepNo,
    first_akta_no: firstAktaNo,
    last_akta_no: lastAktaNo,
    message: `Batch ${batchLog.batch_code} berhasil dicatat di PENYIMPANAN LOKAL BROWSER (ACID Mirror). PERHATIAN: Data belum tersimpan ke Supabase karena kredensial Supabase belum terhubung.`
  };
}

/**
 * Mengambil daftar akta yang tercatat pada batch tertentu langsung dari Supabase
 * dengan fallback ke penyimpanan lokal jika offline.
 */
export async function fetchBatchCommittedDeeds(batchId: string): Promise<Akta[]> {
  const client = getSupabaseClient();
  if (client) {
    try {
      const { data, error } = await client
        .from('akta')
        .select('*, akta_klasifikasi(*)')
        .eq('batch_id', batchId)
        .order('nomor_repertorium', { ascending: true });

      if (!error && data && data.length > 0) {
        return (data as any[]).map((d) => {
          const rawMeta = Array.isArray(d.akta_klasifikasi)
            ? d.akta_klasifikasi[0]
            : d.akta_klasifikasi;
          const { akta_klasifikasi: _omit, ...rest } = d;

          return {
            ...rest,
            classification: rawMeta ?? undefined,
            jam_akta: d.jam_akta ? String(d.jam_akta).substring(0, 5) : '09:00',
            waktu_akta: d.waktu_akta
              ? String(d.waktu_akta).replace(' ', 'T').substring(0, 16)
              : `${d.tanggal_akta}T${d.jam_akta ? String(d.jam_akta).substring(0, 5) : '09:00'}`
          };
        }) as Akta[];
      }
    } catch (err) {
      console.warn('Gagal fetchBatchCommittedDeeds dari Supabase:', err);
    }
  }

  // Fallback ke penyimpanan lokal
  const stored = getStoredDeeds();
  return stored.filter((d) => d.batch_id === batchId);
}