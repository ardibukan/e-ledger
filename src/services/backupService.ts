/**
 * Layanan Pencadangan & Pemulihan Bencana (Backup & Disaster Recovery)
 * Mendukung snapshot lengkap seluruh tabel database, enkripsi AES-GCM, dan pemulihan transaksional.
 */

import { getSupabaseClient } from '../core/supabase/client';
import type { SupabaseClient } from '@supabase/supabase-js';
import { saveAuditLog } from './auditService';
import { packageBackupData, unpackBackupData, EncryptedPayload } from '../utils/cryptoBackup';
import { NOTARY_OFFICE_CONFIG } from '../core/config/constants';
import {
  saveStoredCounterRepertorium,
  saveStoredMonthlyCounters,
  saveStoredDeeds
} from './migrationService';
import { saveStoredAnomalyDeeds } from './aktaKhususService';
import { exportDatabaseToExcel, parseExcelBackupFile } from './backupExcelService';

export { exportDatabaseToExcel, parseExcelBackupFile };

export interface DatabaseSnapshotData {
  metadata: {
    system: string;
    version: string;
    exportTimestamp: string;
    notaryOffice: string;
    notaryName: string;
    exportedBy: string;
    exportedRole: string;
    totalRecords: {
      akta: number;
      akta_khusus: number;
      audit_logs: number;
      repertorium: number;
      batch_staging: number;
      batch_logs: number;
      counter_repertorium: number;
      counter_akta_bulanan: number;
    };
  };
  tables: {
    akta: any[];
    akta_khusus: any[];
    audit_logs: any[];
    repertorium: any[];
    batch_staging: any[];
    batch_logs: any[];
    counter_repertorium: any[];
    counter_akta_bulanan: any[];
  };
}

export interface DatabaseSnapshotSummary {
  totalRecords: DatabaseSnapshotData['metadata']['totalRecords'];
  counterRepertorium: { last_number: number } | null;
  preview: Pick<DatabaseSnapshotData['tables'], 'akta' | 'akta_khusus' | 'audit_logs'>;
}

export interface RestoreResult {
  success: boolean;
  message: string;
  restoredCounts?: {
    akta: number;
    akta_khusus: number;
    audit_logs: number;
    repertorium: number;
    batch_staging: number;
    batch_logs: number;
  };
  safetyBackupJson?: string;
  error?: string;
}

/**
 * Mengambil seluruh data dari tabel Supabase dengan pagination aman (bypass batas 1000 baris)
 */
async function fetchAllRowsFromTable(
  supabase: SupabaseClient,
  tableName: string
): Promise<Record<string, unknown>[]> {
  const allRows: Record<string, unknown>[] = [];
  const pageSize = 1000;
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from(tableName)
      .select('*')
      .range(from, from + pageSize - 1);

    if (error) {
      throw new Error(`Gagal mengambil data penuh dari tabel ${tableName}: ${error.message}`);
    }

    if (!data) {
      throw new Error(`Supabase tidak mengembalikan data tabel ${tableName}.`);
    }

    allRows.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return allRows;
}

export async function fetchDatabaseSnapshotSummary(): Promise<DatabaseSnapshotSummary> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Ringkasan cadangan lengkap memerlukan koneksi Supabase aktif.');
  }

  const { data, error } = await supabase.rpc('get_backup_snapshot_summary');
  if (error) {
    throw new Error(`Gagal memuat ringkasan cadangan: ${error.message}`);
  }

  if (
    !data ||
    typeof data !== 'object' ||
    !('totalRecords' in data) ||
    !('preview' in data)
  ) {
    throw new Error('Format ringkasan cadangan dari database tidak valid.');
  }

  return data as DatabaseSnapshotSummary;
}

/**
 * Membuat snapshot utuh seluruh database Rekapta
 */
export async function createFullDatabaseSnapshot(
  actorName: string,
  actorRole: string
): Promise<DatabaseSnapshotData> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Cadangan database penuh memerlukan koneksi Supabase aktif.');
  }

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

  const [
    aktaData,
    aktaKhususData,
    auditData,
    repertoriumData,
    batchStagingData,
    batchLogsData,
    counterRepData,
    counterMonthlyData
  ] = await Promise.all([
    fetchAllRowsFromTable(supabase, 'akta'),
    fetchAllRowsFromTable(supabase, 'akta_khusus'),
    fetchAllRowsFromTable(supabase, 'audit_logs'),
    fetchAllRowsFromTable(supabase, 'repertorium'),
    fetchAllRowsFromTable(supabase, 'batch_staging'),
    fetchAllRowsFromTable(supabase, 'batch_logs'),
    fetchAllRowsFromTable(supabase, 'counter_repertorium'),
    fetchAllRowsFromTable(supabase, 'counter_akta_bulanan')
  ]);

  tables.akta = aktaData;
  tables.akta_khusus = aktaKhususData;
  tables.audit_logs = auditData;
  tables.repertorium = repertoriumData;
  tables.batch_staging = batchStagingData;
  tables.batch_logs = batchLogsData;
  tables.counter_repertorium = counterRepData;
  tables.counter_akta_bulanan = counterMonthlyData;

  const snapshot: DatabaseSnapshotData = {
    metadata: {
      system: NOTARY_OFFICE_CONFIG.appName,
      version: '2.4.0',
      exportTimestamp: new Date().toISOString(),
      notaryOffice: NOTARY_OFFICE_CONFIG.fullName,
      notaryName: NOTARY_OFFICE_CONFIG.roleTitle,
      exportedBy: actorName || 'System Admin',
      exportedRole: actorRole || 'NOTARIS',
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

  // Catat aksi audit pembuatan cadangan
  try {
    saveAuditLog(
      actorName || 'Admin',
      (actorRole as any) || 'NOTARIS',
      'INSERT',
      'backup_snapshot',
      `backup-${Date.now()}`,
      'Backup Snapshot Penuh',
      null,
      { detail: `Ekspor cadangan penuh sistem (${tables.akta.length} akta, ${tables.akta_khusus.length} akta khusus, ${tables.audit_logs.length} audit logs)` }
    );
  } catch (err) {
    console.warn('Gagal mencatat audit backup:', err);
  }

  return snapshot;
}

/**
 * Mengemas snapshot menjadi berkas cadangan (JSON terenkripsi atau Excel multi-sheet) dan mengunduhnya
 */
export async function downloadDatabaseBackupFile(
  actorName: string,
  actorRole: string,
  format: 'json' | 'excel' = 'json',
  passphrase?: string
): Promise<{ fileName: string; totalAkta: number }> {
  const snapshot = await createFullDatabaseSnapshot(actorName, actorRole);
  const timestampStr = new Date().toISOString().replace('T', '_').replace(/[:.]/g, '-').slice(0, 19);
  
  if (format === 'excel') {
    const blob = await exportDatabaseToExcel(snapshot);
    const fileName = `REKAPTA_BACKUP_${timestampStr}_EXCEL.xlsx`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    return {
      fileName,
      totalAkta: snapshot.metadata.totalRecords.akta + snapshot.metadata.totalRecords.akta_khusus
    };
  }

  // Format JSON (.rekapta-backup)
  const plainJson = JSON.stringify(snapshot, null, 2);
  const packaged = await packageBackupData(plainJson, passphrase);
  const exportPayloadString = JSON.stringify(packaged, null, 2);
  const fileName = `REKAPTA_BACKUP_${timestampStr}_${packaged.isEncrypted ? 'ENCRYPTED' : 'PLAIN'}.rekapta-backup`;

  const blob = new Blob([exportPayloadString], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return {
    fileName,
    totalAkta: snapshot.metadata.totalRecords.akta + snapshot.metadata.totalRecords.akta_khusus
  };
}

/**
 * Melakukan pemulihan bencana (Disaster Recovery & Rollback) dari berkas snapshot (JSON maupun Excel)
 */
export async function executeDatabaseRestore(
  packageData: EncryptedPayload | DatabaseSnapshotData,
  passphrase: string | undefined,
  actorName: string,
  actorRole: string
): Promise<RestoreResult> {
  let snapshot: DatabaseSnapshotData;

  // 1. Periksa apakah packageData sudah berupa objek DatabaseSnapshotData (misal dari parse berkas Excel)
  if ('tables' in packageData && 'metadata' in packageData && packageData.tables && packageData.metadata) {
    snapshot = packageData as DatabaseSnapshotData;
  } else {
    // Berkas berupa EncryptedPayload (JSON .rekapta-backup)
    const unpackResult = await unpackBackupData(packageData as EncryptedPayload, passphrase);
    if (!unpackResult.success || !unpackResult.plainJson) {
      return {
        success: false,
        message: unpackResult.error || 'Gagal membuka paket berkas cadangan.',
        error: unpackResult.error
      };
    }

    try {
      snapshot = JSON.parse(unpackResult.plainJson);
      if (!snapshot.tables || !snapshot.metadata) {
        return {
          success: false,
          message: 'Format struktur data snapshot tidak valid (elemen tabel atau metadata tidak ditemukan).',
          error: 'INVALID_SNAPSHOT_STRUCTURE'
        };
      }
    } catch (e: any) {
      return {
        success: false,
        message: `Gagal membaca isi JSON snapshot: ${e.message}`,
        error: e.message
      };
    }
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    // Mode offline/fallback: Pulihkan data ke mirror lokal jika koneksi Supabase tidak aktif
    try {
      if (snapshot.tables.akta) {
        saveStoredDeeds(snapshot.tables.akta);
      }
      if (snapshot.tables.akta_khusus) {
        saveStoredAnomalyDeeds(snapshot.tables.akta_khusus);
      }
      if (snapshot.tables.counter_repertorium && snapshot.tables.counter_repertorium.length > 0) {
        const highestRep = snapshot.tables.counter_repertorium[0];
        if (highestRep) {
          saveStoredCounterRepertorium({
            id: 1,
            last_number: Number(highestRep.last_number || 0),
            last_waktu_akta: highestRep.last_waktu_akta || null,
            updated_at: new Date().toISOString()
          });
        }
      }
      if (snapshot.tables.counter_akta_bulanan && snapshot.tables.counter_akta_bulanan.length > 0) {
        const monthlyMap: Record<string, number> = {};
        for (const row of snapshot.tables.counter_akta_bulanan) {
          if (row.periode && row.last_number !== undefined) {
            monthlyMap[row.periode] = Number(row.last_number);
          }
        }
        saveStoredMonthlyCounters(monthlyMap);
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('storage'));
      }
      return {
        success: true,
        message: `Pemulihan mode lokal (offline mirror) berhasil diselesaikan (${snapshot.tables.akta?.length || 0} akta dipulihkan).`,
        restoredCounts: {
          akta: snapshot.tables.akta?.length || 0,
          akta_khusus: snapshot.tables.akta_khusus?.length || 0,
          audit_logs: snapshot.tables.audit_logs?.length || 0,
          repertorium: snapshot.tables.repertorium?.length || 0,
          batch_staging: snapshot.tables.batch_staging?.length || 0,
          batch_logs: snapshot.tables.batch_logs?.length || 0
        }
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Gagal memulihkan ke mirror lokal: ${err.message}`,
        error: err.message
      };
    }
  }

  // 2. Buat Pre-Restore Safety Snapshot darurat untuk rollback jika terjadi kegagalan
  let safetyBackupJson: string | undefined = undefined;
  try {
    const safetySnapshot = await createFullDatabaseSnapshot(actorName, actorRole);
    safetyBackupJson = JSON.stringify(safetySnapshot);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      message: `Pemulihan dibatalkan karena safety snapshot gagal dibuat: ${message}`,
      error: message
    };
  }

  // 3. Jalankan proses pemulihan sistem
  try {
    // UTAMA: Coba eksekusi pemulihan atomik sekaligus via Stored Procedure SECURITY DEFINER restore_system_snapshot
    console.info('[DisasterRecovery] Mencoba pemulihan atomik sekaligus via restore_system_snapshot RPC...');
    const { data: rpcResult, error: rpcError } = await supabase.rpc('restore_system_snapshot', {
      p_snapshot: snapshot,
      p_actor_name: actorName || 'Administrator',
      p_actor_role: actorRole || 'NOTARIS'
    });

    if (!rpcError && rpcResult && rpcResult.success === true) {
      console.info('[DisasterRecovery] Pemulihan atomik sekaligus berhasil dieksekusi oleh database:', rpcResult);

      // Sinkronkan seluruh data snapshot ke local storage mirror
      if (snapshot.tables.akta) {
        saveStoredDeeds(snapshot.tables.akta);
      }
      if (snapshot.tables.akta_khusus) {
        saveStoredAnomalyDeeds(snapshot.tables.akta_khusus);
      }
      if (snapshot.tables.counter_repertorium && snapshot.tables.counter_repertorium[0]) {
        saveStoredCounterRepertorium({
          id: 1,
          last_number: Number(snapshot.tables.counter_repertorium[0].last_number || 0),
          last_waktu_akta: snapshot.tables.counter_repertorium[0].last_waktu_akta || null,
          updated_at: new Date().toISOString()
        });
      }
      if (snapshot.tables.counter_akta_bulanan) {
        const monthlyMap: Record<string, number> = {};
        for (const row of snapshot.tables.counter_akta_bulanan) {
          if (row.periode && row.last_number !== undefined) {
            monthlyMap[row.periode] = Number(row.last_number);
          }
        }
        saveStoredMonthlyCounters(monthlyMap);
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('storage'));
      }

      return {
        success: true,
        message: `Pemulihan bencana berhasil diselesaikan secara atomik dalam satu transaksi. Seluruh rekaman sistem, nomor repertorium, dan audit trail telah dipulihkan utuh sesuai kondisi snapshot tanggal ${new Date(snapshot.metadata.exportTimestamp).toLocaleString('id-ID')}.`,
        restoredCounts: rpcResult.restoredCounts || {
          akta: snapshot.tables.akta?.length || 0,
          akta_khusus: snapshot.tables.akta_khusus?.length || 0,
          audit_logs: snapshot.tables.audit_logs?.length || 0,
          repertorium: snapshot.tables.repertorium?.length || 0,
          batch_staging: snapshot.tables.batch_staging?.length || 0,
          batch_logs: snapshot.tables.batch_logs?.length || 0
        },
        safetyBackupJson
      };
    }

    // JIKA RPC restore_system_snapshot belum terpasang di PostgreSQL server, lakukan jalur fallback terpadu:
    if (rpcError) {
      console.error(
        '[DisasterRecovery] RPC restore_system_snapshot gagal:',
        rpcError
      );

      return {
        success: false,
        message: `Pemulihan database ditolak atau gagal: ${rpcError.message}`,
        error: rpcError.message,
        safetyBackupJson
      };
    }

    if (!rpcResult || rpcResult.success !== true) {
      return {
        success: false,
        message: 'RPC restore tidak mengembalikan status keberhasilan.',
        error: 'INVALID_RESTORE_RESPONSE',
        safetyBackupJson
      };
    }

    // A. Bersihkan tabel-tabel transaksi via RPC SECURITY DEFINER clean slate
    const { error: resetError } = await supabase.rpc('reset_database_to_zero');
    if (resetError) {
      await supabase.rpc('reset_database_clean_slate', {
        p_baseline_rep: 0,
        p_baseline_waktu: null,
        p_actor_role: actorRole || 'NOTARIS'
      });
    }

    // Bersihkan tabel akta_khusus
    try {
      await supabase.from('akta_khusus').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    } catch (khususDelErr) {
      console.warn('[DisasterRecovery] Peringatan pembersihan akta_khusus:', khususDelErr);
    }

    // B. Masukkan data akta utama secara batch via RPC migrasi_batch_akta
    const chunkSize = 50;
    if (snapshot.tables.akta && snapshot.tables.akta.length > 0) {
      const sortedAkta = [...snapshot.tables.akta].sort(
        (a, b) => Number(a.nomor_repertorium || 0) - Number(b.nomor_repertorium || 0)
      );

      for (let i = 0; i < sortedAkta.length; i += chunkSize) {
        const chunk = sortedAkta.slice(i, i + chunkSize);
        const formattedDeeds = chunk.map((row) => {
          let normTanggal = String(row.tanggal_akta || '').trim();
          if (!/^\d{4}-\d{2}-\d{2}$/.test(normTanggal)) {
            normTanggal = new Date().toISOString().slice(0, 10);
          }
          let rawJam = String(row.jam_akta || '12:00').trim().replace(/\./g, ':');
          if (rawJam.length === 5) rawJam += ':00';
          if (!/^\d{2}:\d{2}(:\d{2})?$/.test(rawJam)) {
            rawJam = '12:00:00';
          }

          return {
            nomor_repertorium: Number(row.nomor_repertorium) || (i + 1),
            nomor_akta: Number(row.nomor_akta) || 1,
            tanggal_akta: normTanggal,
            jam_akta: rawJam,
            nama_akta: row.nama_akta || 'Akta Notaris Restorasi',
            para_pihak: row.para_pihak || '-',
            sifat_akta: row.sifat_akta || '',
            status: row.status || 'AKTIF'
          };
        });

        const { error: batchErr } = await supabase.rpc('migrasi_batch_akta', {
          p_deeds: formattedDeeds,
          p_actor_name: actorName || 'Administrator',
          p_actor_role: actorRole || 'NOTARIS'
        });

        if (batchErr) {
          throw new Error(`Gagal memulihkan tabel akta (batch ${i + 1}-${i + chunk.length}): ${batchErr.message}`);
        }
      }
    }

    // C. Masukkan data akta khusus
    if (snapshot.tables.akta_khusus && snapshot.tables.akta_khusus.length > 0) {
      for (let i = 0; i < snapshot.tables.akta_khusus.length; i += chunkSize) {
        const chunk = snapshot.tables.akta_khusus.slice(i, i + chunkSize);
        await supabase.from('akta_khusus').insert(chunk);
      }
    }

    // D. Pulihkan counter_repertorium sesuai snapshot
    if (snapshot.tables.counter_repertorium && snapshot.tables.counter_repertorium.length > 0) {
      for (const row of snapshot.tables.counter_repertorium) {
        try {
          await supabase.from('counter_repertorium').upsert(row, { onConflict: 'id' });
        } catch (cErr) {
          console.warn('Peringatan upsert counter_repertorium:', cErr);
        }
      }
      const highestRep = snapshot.tables.counter_repertorium[0];
      if (highestRep) {
        saveStoredCounterRepertorium({
          id: 1,
          last_number: Number(highestRep.last_number || 0),
          last_waktu_akta: highestRep.last_waktu_akta || null,
          updated_at: new Date().toISOString()
        });
      }
    }

    // E. Pulihkan counter_akta_bulanan sesuai snapshot
    if (snapshot.tables.counter_akta_bulanan && snapshot.tables.counter_akta_bulanan.length > 0) {
      const monthlyMap: Record<string, number> = {};
      for (const row of snapshot.tables.counter_akta_bulanan) {
        try {
          await supabase.from('counter_akta_bulanan').upsert(row, { onConflict: 'periode' });
        } catch (mErr) {
          console.warn('Peringatan upsert counter_akta_bulanan:', mErr);
        }
        if (row.periode && row.last_number !== undefined) {
          monthlyMap[row.periode] = Number(row.last_number);
        }
      }
      saveStoredMonthlyCounters(monthlyMap);
    }

    // F. Pulihkan batch_logs
    if (snapshot.tables.batch_logs && snapshot.tables.batch_logs.length > 0) {
      try {
        await supabase.from('batch_logs').insert(snapshot.tables.batch_logs);
      } catch (bErr) {
        console.warn('Catatan restore batch_logs:', bErr);
      }
    }

    // G. Pulihkan audit_logs historis
    if (snapshot.tables.audit_logs && snapshot.tables.audit_logs.length > 0) {
      try {
        const validAuditLogs = snapshot.tables.audit_logs.filter(a => a.action && a.table_name);
        if (validAuditLogs.length > 0) {
          for (let i = 0; i < validAuditLogs.length; i += chunkSize) {
            await supabase.from('audit_logs').insert(validAuditLogs.slice(i, i + chunkSize));
          }
        }
      } catch (aErr) {
        console.warn('Catatan restore audit_logs:', aErr);
      }
    }

    // H. Sinkronkan seluruh data snapshot ke local storage mirror
    if (snapshot.tables.akta) {
      saveStoredDeeds(snapshot.tables.akta);
    }
    if (snapshot.tables.akta_khusus) {
      saveStoredAnomalyDeeds(snapshot.tables.akta_khusus);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('storage'));
    }

    // I. Catat audit pemulihan sukses dengan identitas definitif
    try {
      saveAuditLog(
        actorName,
        (actorRole as any) || 'NOTARIS',
        'INSERT',
        'disaster_recovery',
        `restore-${Date.now()}`,
        `Pemulihan Bencana Sistem Snapshot (${snapshot.metadata.exportTimestamp})`,
        null,
        {
          event: 'DISASTER_RECOVERY_RESTORE',
          detail: `Pemulihan bencana berhasil: ${snapshot.tables.akta?.length || 0} akta reguler, ${snapshot.tables.akta_khusus?.length || 0} akta khusus dipulihkan dari cadangan tanggal ${snapshot.metadata.exportTimestamp}`
        }
      );
    } catch (e) {
      console.warn('Gagal mencatat audit restore:', e);
    }

    return {
      success: true,
      message: `Pemulihan sistem berhasil diselesaikan. Seluruh data berhasil dipulihkan sesuai kondisi cadangan tanggal ${new Date(snapshot.metadata.exportTimestamp).toLocaleString('id-ID')}.`,
      restoredCounts: {
        akta: snapshot.tables.akta?.length || 0,
        akta_khusus: snapshot.tables.akta_khusus?.length || 0,
        audit_logs: snapshot.tables.audit_logs?.length || 0,
        repertorium: snapshot.tables.repertorium?.length || 0,
        batch_staging: snapshot.tables.batch_staging?.length || 0,
        batch_logs: snapshot.tables.batch_logs?.length || 0
      },
      safetyBackupJson
    };
  } catch (err: any) {
    console.error('Terjadi kegagalan kritis saat proses pemulihan restore:', err);

    let rollbackStatus = '';
    if (safetyBackupJson) {
      rollbackStatus = ' Berkas cadangan darurat (safety backup) otomatis telah dibuat sesaat sebelum restore dimulai.';
    }

    return {
      success: false,
      message: `Kegagalan saat pemulihan: ${err.message}. Operasi dihentikan.${rollbackStatus}`,
      error: err.message,
      safetyBackupJson
    };
  }
}
