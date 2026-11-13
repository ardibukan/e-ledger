import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldAlert,
  Database,
  Download,
  Upload,
  Lock,
  Unlock,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  FileSpreadsheet,
  FileText,
  Layers,
  Eye,
  FileCheck,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import {
  createFullDatabaseSnapshot,
  downloadDatabaseBackupFile,
  executeDatabaseRestore,
  DatabaseSnapshotData,
  RestoreResult
} from '../../services/backupService';
import {
  parseExcelBackupFile
} from '../../services/backupExcelService';
import { unpackBackupData, EncryptedPayload } from '../../utils/cryptoBackup';
import { formatDateTimeWIB } from '../../utils/dateFormatter';
import { useAuth } from '../../context/AuthContext';

interface BackupRecoverySectionProps {
  onRestoreSuccess?: () => void;
}

export const BackupRecoverySection: React.FC<BackupRecoverySectionProps> = ({ onRestoreSuccess }) => {
  const { currentUser, activeRole } = useAuth();

  // Active Tab: 'backup' | 'restore'
  const [activeTab, setActiveTab] = useState<'backup' | 'restore'>('backup');

  // Live Database State (for pre-backup preview)
  const [liveSnapshot, setLiveSnapshot] = useState<DatabaseSnapshotData | null>(null);
  const [isLoadingLiveStats, setIsLoadingLiveStats] = useState<boolean>(false);
  const [selectedBackupPreviewTab, setSelectedBackupPreviewTab] = useState<'akta' | 'khusus' | 'audit' | 'counters' | 'batch'>('akta');

  // Backup configuration state
  const [backupFormat, setBackupFormat] = useState<'json' | 'excel'>('excel');
  const [backupPassword, setBackupPassword] = useState<string>('');
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportFeedback, setExportFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Restore configuration state
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [uploadedFileType, setUploadedFileType] = useState<'json' | 'excel' | null>(null);
  const [uploadedPayload, setUploadedPayload] = useState<EncryptedPayload | null>(null);
  const [, setUploadedExcelBuffer] = useState<ArrayBuffer | null>(null);
  const [restorePassword, setRestorePassword] = useState<string>('');
  const [isVerifyingFile, setIsVerifyingFile] = useState<boolean>(false);
  const [previewSnapshot, setPreviewSnapshot] = useState<DatabaseSnapshotData | null>(null);
  const [selectedRestorePreviewTab, setSelectedRestorePreviewTab] = useState<'akta' | 'khusus' | 'audit' | 'counters'>('akta');
  const [restoreConfirmed, setRestoreConfirmed] = useState<boolean>(false);
  const [isRestoring, setIsRestoring] = useState<boolean>(false);
  const [restoreFeedback, setRestoreFeedback] = useState<{ type: 'success' | 'error'; message: string; counts?: any } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Memuat live data database untuk pratinjau sebelum backup
  const fetchLiveDatabaseStats = async () => {
    setIsLoadingLiveStats(true);
    setExportFeedback(null);
    try {
      const snap = await createFullDatabaseSnapshot(
        currentUser?.name || 'Administrator',
        activeRole || 'NOTARIS'
      );
      setLiveSnapshot(snap);
    } catch (err: any) {
      console.error('Gagal mengambil status database terkini:', err);
      setExportFeedback({
        type: 'error',
        message: `Gagal membaca live data database: ${err.message}`
      });
    } finally {
      setIsLoadingLiveStats(false);
    }
  };

  useEffect(() => {
    fetchLiveDatabaseStats();
  }, []);

  // Handle Download Backup
  const handleDownloadBackup = async () => {
    setIsExporting(true);
    setExportFeedback(null);
    try {
      const result = await downloadDatabaseBackupFile(
        currentUser?.name || 'Administrator',
        activeRole || 'NOTARIS',
        backupFormat,
        backupPassword.trim() || undefined
      );

      setExportFeedback({
        type: 'success',
        message: `Berkas cadangan "${result.fileName}" (${result.totalAkta} akta) berhasil dibuat dan diunduh ke perangkat Anda.`
      });
    } catch (err: any) {
      setExportFeedback({
        type: 'error',
        message: `Gagal membuat cadangan: ${err.message}`
      });
    } finally {
      setIsExporting(false);
    }
  };

  // Handle File Upload for Restore
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadedFile(file);
    setRestoreFeedback(null);
    setPreviewSnapshot(null);
    setRestoreConfirmed(false);

    const isExcel = file.name.endsWith('.xlsx') || file.name.endsWith('.xls');
    const isJson = file.name.endsWith('.rekapta-backup') || file.name.endsWith('.json');

    if (!isExcel && !isJson) {
      setRestoreFeedback({
        type: 'error',
        message: 'Format berkas tidak didukung. Harap pilih berkas .xlsx (Excel) atau .rekapta-backup (JSON).'
      });
      setUploadedFile(null);
      return;
    }

    if (isExcel) {
      setUploadedFileType('excel');
      setUploadedPayload(null);
      // Baca ArrayBuffer untuk Excel
      const reader = new FileReader();
      reader.onload = async (evt) => {
        try {
          const buffer = evt.target?.result as ArrayBuffer;
          setUploadedExcelBuffer(buffer);
          setIsVerifyingFile(true);
          const parsed = await parseExcelBackupFile(buffer);
          setPreviewSnapshot(parsed);
          setRestoreFeedback({
            type: 'success',
            message: `Berkas Excel "${file.name}" sah! Terdeteksi ${parsed.tables.akta.length} akta reguler, ${parsed.tables.akta_khusus.length} akta khusus, dan ${parsed.tables.audit_logs.length} audit logs siap dipulihkan.`
          });
        } catch (err: any) {
          setRestoreFeedback({
            type: 'error',
            message: `Gagal membaca isi berkas Excel: ${err.message}`
          });
          setPreviewSnapshot(null);
        } finally {
          setIsVerifyingFile(false);
        }
      };
      reader.readAsArrayBuffer(file);
    } else {
      setUploadedFileType('json');
      setUploadedExcelBuffer(null);
      // Baca teks untuk JSON .rekapta-backup
      const reader = new FileReader();
      reader.onload = async (evt) => {
        try {
          const text = evt.target?.result as string;
          const parsed = JSON.parse(text) as EncryptedPayload;
          if (!parsed.checksum || (!parsed.ciphertext && !parsed.payloadJson)) {
            throw new Error('Berkas tidak memuat format snapshot Rekapta yang valid.');
          }
          setUploadedPayload(parsed);

          // Coba verifikasi otomatis jika tidak ada password
          if (!parsed.isEncrypted) {
            setIsVerifyingFile(true);
            const unpack = await unpackBackupData(parsed);
            if (unpack.success && unpack.plainJson) {
              const snap: DatabaseSnapshotData = JSON.parse(unpack.plainJson);
              setPreviewSnapshot(snap);
              setRestoreFeedback({
                type: 'success',
                message: `Integritas SHA-256 terverifikasi sah! Terdeteksi ${snap.metadata.totalRecords.akta} akta reguler dan ${snap.metadata.totalRecords.akta_khusus} akta khusus.`
              });
            }
          }
        } catch (err: any) {
          setRestoreFeedback({
            type: 'error',
            message: `Berkas cadangan tidak valid: ${err.message}`
          });
          setPreviewSnapshot(null);
        } finally {
          setIsVerifyingFile(false);
        }
      };
      reader.readAsText(file);
    }
  };

  // Handle Verify Protected JSON
  const handleVerifyJsonWithPassword = async () => {
    if (!uploadedPayload) return;
    setIsVerifyingFile(true);
    setRestoreFeedback(null);
    try {
      const unpack = await unpackBackupData(uploadedPayload, restorePassword.trim() || undefined);
      if (!unpack.success || !unpack.plainJson) {
        throw new Error(unpack.error || 'Kata sandi salah atau paket data rusak.');
      }
      const snap: DatabaseSnapshotData = JSON.parse(unpack.plainJson);
      setPreviewSnapshot(snap);
      setRestoreFeedback({
        type: 'success',
        message: `Dekripsi berhasil! Integritas SHA-256 sah. Snapshot tanggal ${new Date(snap.metadata.exportTimestamp).toLocaleString('id-ID')} siap dipulihkan.`
      });
    } catch (err: any) {
      setRestoreFeedback({
        type: 'error',
        message: err.message || 'Verifikasi gagal.'
      });
      setPreviewSnapshot(null);
    } finally {
      setIsVerifyingFile(false);
    }
  };

  // Handle Execute Total Restore
  const handleExecuteRestore = async () => {
    if (!previewSnapshot || !restoreConfirmed) return;
    setIsRestoring(true);
    setRestoreFeedback(null);

    try {
      let result: RestoreResult;
      if (uploadedFileType === 'excel') {
        result = await executeDatabaseRestore(
          previewSnapshot,
          undefined,
          currentUser?.name || 'Administrator',
          activeRole || 'NOTARIS'
        );
      } else if (uploadedPayload) {
        result = await executeDatabaseRestore(
          uploadedPayload,
          restorePassword.trim() || undefined,
          currentUser?.name || 'Administrator',
          activeRole || 'NOTARIS'
        );
      } else {
        result = await executeDatabaseRestore(
          previewSnapshot,
          undefined,
          currentUser?.name || 'Administrator',
          activeRole || 'NOTARIS'
        );
      }

      if (result.success) {
        setRestoreFeedback({
          type: 'success',
          message: result.message,
          counts: result.restoredCounts
        });
        // Refresh live stats & trigger parent callback
        fetchLiveDatabaseStats();
        if (onRestoreSuccess) {
          setTimeout(() => {
            onRestoreSuccess();
          }, 1500);
        }
      } else {
        setRestoreFeedback({
          type: 'error',
          message: result.message
        });
      }
    } catch (err: any) {
      setRestoreFeedback({
        type: 'error',
        message: `Terjadi kegagalan saat proses pemulihan: ${err.message}`
      });
    } finally {
      setIsRestoring(false);
    }
  };

  return (
    <div id="section-backup-recovery" className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
      {/* Section Header */}
      <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Pencadangan & Pemulihan Sistem (Backup & Disaster Recovery)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Pengelolaan snapshot database transaksional (format Excel .xlsx 7 sheet & JSON .rekapta-backup)
              </p>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg border border-slate-200/80 dark:border-slate-700/60 self-start md:self-auto">
          <button
            onClick={() => { setActiveTab('backup'); setRestoreFeedback(null); }}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'backup'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            Pencadangan
          </button>
          <button
            onClick={() => { setActiveTab('restore'); setExportFeedback(null); }}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'restore'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            Pemulihan
          </button>
        </div>
      </div>

      {/* TAB 1: PENCADANGAN SISTEM (BACKUP) */}
      {activeTab === 'backup' && (
        <div className="p-5 space-y-6">
          {/* Live Data Summary Cards */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                Kondisi Database Live yang Akan Dicadangkan
              </span>
              <button
                onClick={fetchLiveDatabaseStats}
                disabled={isLoadingLiveStats}
                className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${isLoadingLiveStats ? 'animate-spin' : ''}`} />
                Segarkan Status
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Akta Reguler</span>
                <span className="text-xl font-bold font-mono text-slate-900 dark:text-white tabular-nums">
                  {isLoadingLiveStats ? '...' : liveSnapshot?.tables.akta.length ?? 0}
                </span>
                <span className="text-[10px] text-slate-400 block">public.akta</span>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Akta Khusus</span>
                <span className="text-xl font-bold font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                  {isLoadingLiveStats ? '...' : liveSnapshot?.tables.akta_khusus.length ?? 0}
                </span>
                <span className="text-[10px] text-slate-400 block">public.akta_khusus</span>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Riwayat Audit</span>
                <span className="text-xl font-bold font-mono text-blue-600 dark:text-blue-400 tabular-nums">
                  {isLoadingLiveStats ? '...' : liveSnapshot?.tables.audit_logs.length ?? 0}
                </span>
                <span className="text-[10px] text-slate-400 block">public.audit_logs</span>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Riwayat Batch</span>
                <span className="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {isLoadingLiveStats ? '...' : liveSnapshot?.tables.batch_logs.length ?? 0}
                </span>
                <span className="text-[10px] text-slate-400 block">public.batch_logs</span>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Counter Repertorium</span>
                <span className="text-xl font-bold font-mono text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {isLoadingLiveStats ? '...' : `R-${liveSnapshot?.tables.counter_repertorium[0]?.last_number ?? 0}`}
                </span>
                <span className="text-[10px] text-slate-400 block">Kumulatif Tahunan</span>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Counter Bulanan</span>
                <span className="text-xl font-bold font-mono text-purple-600 dark:text-purple-400 tabular-nums">
                  {isLoadingLiveStats ? '...' : liveSnapshot?.tables.counter_akta_bulanan.length ?? 0}
                </span>
                <span className="text-[10px] text-slate-400 block">Matriks Periode</span>
              </div>
            </div>
          </div>

          {/* Tabulasi Pratinjau Sampel Data Sebelum Backup */}
          {liveSnapshot && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="bg-slate-50 dark:bg-slate-800/60 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <Eye className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>Pratinjau Sampel Data Snapshot (5 Baris Teratas):</span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setSelectedBackupPreviewTab('akta')}
                    className={`px-2.5 py-1 text-xs rounded-md transition-colors cursor-pointer ${
                      selectedBackupPreviewTab === 'akta'
                        ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 font-semibold shadow-xs'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    Akta ({liveSnapshot.tables.akta.length})
                  </button>
                  <button
                    onClick={() => setSelectedBackupPreviewTab('khusus')}
                    className={`px-2.5 py-1 text-xs rounded-md transition-colors cursor-pointer ${
                      selectedBackupPreviewTab === 'khusus'
                        ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 font-semibold shadow-xs'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    Akta Khusus ({liveSnapshot.tables.akta_khusus.length})
                  </button>
                  <button
                    onClick={() => setSelectedBackupPreviewTab('audit')}
                    className={`px-2.5 py-1 text-xs rounded-md transition-colors cursor-pointer ${
                      selectedBackupPreviewTab === 'audit'
                        ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 font-semibold shadow-xs'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    Audit ({liveSnapshot.tables.audit_logs.length})
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto max-h-56">
                {selectedBackupPreviewTab === 'akta' && (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100/60 dark:bg-slate-800/40 text-slate-600 dark:text-slate-400">
                      <tr>
                        <th className="py-2 px-3">No. Rep</th>
                        <th className="py-2 px-3">No. Akta</th>
                        <th className="py-2 px-3">Tanggal dan Jam</th>
                        <th className="py-2 px-3">Nama Akta</th>
                        <th className="py-2 px-3">Para Pihak</th>
                        <th className="py-2 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {liveSnapshot.tables.akta.slice(0, 5).map((row, idx) => (
                        <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                          <td className="py-2 px-3 font-mono font-bold text-amber-600 dark:text-amber-400">R-{row.nomor_repertorium}</td>
                          <td className="py-2 px-3 font-mono">No. {row.nomor_akta}</td>
                          <td className="py-2 px-3 whitespace-nowrap">{row.tanggal_akta} {row.jam_akta}</td>
                          <td className="py-2 px-3 truncate max-w-xs">{row.nama_akta}</td>
                          <td className="py-2 px-3 truncate max-w-xs text-slate-500">{row.para_pihak}</td>
                          <td className="py-2 px-3">
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              row.status === 'BATAL' ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                            }`}>
                              {row.status || 'AKTIF'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {selectedBackupPreviewTab === 'khusus' && (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100/60 dark:bg-slate-800/40 text-slate-600 dark:text-slate-400">
                      <tr>
                        <th className="py-2 px-3">No. Rep</th>
                        <th className="py-2 px-3">No. Akta</th>
                        <th className="py-2 px-3">Tanggal</th>
                        <th className="py-2 px-3">Nama Akta</th>
                        <th className="py-2 px-3">Alasan Khusus</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {liveSnapshot.tables.akta_khusus.length === 0 ? (
                        <tr><td colSpan={5} className="py-4 text-center text-slate-400 italic">Belum ada rekaman akta khusus</td></tr>
                      ) : (
                        liveSnapshot.tables.akta_khusus.slice(0, 5).map((row, idx) => (
                          <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                            <td className="py-2 px-3 font-mono font-bold text-amber-600">{row.nomor_repertorium}</td>
                            <td className="py-2 px-3 font-mono">{row.nomor_akta}</td>
                            <td className="py-2 px-3">{row.tanggal_akta}</td>
                            <td className="py-2 px-3 truncate max-w-xs">{row.nama_akta}</td>
                            <td className="py-2 px-3 text-slate-500">{row.alasan_khusus}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                )}

                {selectedBackupPreviewTab === 'audit' && (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100/60 dark:bg-slate-800/40 text-slate-600 dark:text-slate-400">
                      <tr>
                        <th className="py-2 px-3">Waktu</th>
                        <th className="py-2 px-3">Aktor</th>
                        <th className="py-2 px-3">Aksi</th>
                        <th className="py-2 px-3">Tabel</th>
                        <th className="py-2 px-3">Identitas Record</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {liveSnapshot.tables.audit_logs.length === 0 ? (
                        <tr><td colSpan={5} className="py-4 text-center text-slate-400 italic">Belum ada jejak audit</td></tr>
                      ) : (
                        liveSnapshot.tables.audit_logs.slice(0, 5).map((row, idx) => (
                          <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                            <td className="py-2 px-3 whitespace-nowrap text-slate-500">{row.created_at ? formatDateTimeWIB(row.created_at) : '-'}</td>
                            <td className="py-2 px-3 font-medium">{row.actor_name} ({row.actor_role})</td>
                            <td className="py-2 px-3"><span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-[10px] font-mono">{row.action}</span></td>
                            <td className="py-2 px-3 font-mono">{row.table_name}</td>
                            <td className="py-2 px-3 truncate max-w-xs">{row.record_identifier}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* Opsi Ekspor & Download */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-4">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider block">
              Pilihan Format Berkas Cadangan
            </span>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Option 1: Excel Multi-Sheet */}
              <div
                onClick={() => setBackupFormat('excel')}
                className={`p-4 rounded-xl border-2 transition-all cursor-pointer ${
                  backupFormat === 'excel'
                    ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/30'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400">
                    <FileSpreadsheet className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Buku Kerja Excel (.xlsx) 7 Sheet
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Setiap tabel dipisahkan rapi: Akta_Reguler, Akta_Khusus, audit_logs, Batch_Logs, Counter
                    </p>
                  </div>
                </div>
              </div>

              {/* Option 2: JSON .rekapta-backup */}
              <div
                onClick={() => setBackupFormat('json')}
                className={`p-4 rounded-xl border-2 transition-all cursor-pointer ${
                  backupFormat === 'json'
                    ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/30'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-lg bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Snapshot JSON Terenkripsi (.rekapta-backup)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Format terproteksi AES-GCM 256-bit dan checksum SHA-256 untuk pemulihan transaksional
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Password input for JSON */}
            {backupFormat === 'json' && (
              <div className="pt-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Kata Sandi Enkripsi (Opsional):
                </label>
                <Input
                  type="password"
                  value={backupPassword}
                  onChange={(e) => setBackupPassword(e.target.value)}
                  placeholder="Kosongkan jika ingin berkas verifikasi plain SHA-256..."
                  className="max-w-md text-xs"
                />
              </div>
            )}

            {/* Action Download Button */}
            <div className="pt-2 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                Semua data diekspor langsung dari sumber kebenaran tunggal (*Single Source of Truth*).
              </span>

              <Button
                onClick={handleDownloadBackup}
                variant='gradient'
                disabled={isExporting || isLoadingLiveStats}
                icon={isExporting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs px-5 py-2.5 shadow-sm"
              >
                {isExporting ? 'Membuat Cadangan...' : `Unduh Cadangan (${backupFormat.toUpperCase()})`}
              </Button>
            </div>

            {/* Feedback Message */}
            {exportFeedback && (
              <div
                className={`p-3 rounded-lg text-xs flex items-center gap-2 ${
                  exportFeedback.type === 'success'
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                    : 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                }`}
              >
                {exportFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{exportFeedback.message}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PEMULIHAN BENCANA (RESTORE) */}
      {activeTab === 'restore' && (
        <div className="p-5 space-y-6">
          {/* Warning Banner */}
          <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900 dark:text-amber-200 space-y-1">
              <strong className="block font-semibold">Protokol Pemulihan Total (Clean Slate & Atomic Restore)</strong>
              <p>
                Pemulihan akan menggantikan total seluruh tabel transaksi (akta, akta khusus, buku repertorium, jejak audit, counter kumulatif)
                secara atomik dalam 1 transaksi PostgreSQL. Berkas cadangan darurat (*safety backup*) akan dibuat otomatis sesaat sebelum proses dimulai.
              </p>
            </div>
          </div>

          {/* File Upload Dropzone */}
          <div
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-500 dark:hover:border-indigo-400 rounded-xl p-8 text-center cursor-pointer transition-colors bg-slate-50/50 dark:bg-slate-800/20"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.rekapta-backup,.json"
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="w-12 h-12 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto mb-3">
              <Upload className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {uploadedFile ? uploadedFile.name : 'Pilih atau Tarik Berkas Cadangan ke Sini'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Mendukung berkas Excel multi-sheet (<strong>.xlsx</strong>) atau berkas JSON Rekapta (<strong>.rekapta-backup</strong>)
            </p>
            {uploadedFile && (
              <span className="inline-block mt-3 px-3 py-1 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-xs font-semibold">
                Ukuran: {(uploadedFile.size / 1024).toFixed(1)} KB · Format: {uploadedFileType?.toUpperCase()}
              </span>
            )}
          </div>

          {/* Password Prompt for Encrypted JSON */}
          {uploadedPayload && uploadedPayload.isEncrypted && !previewSnapshot && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                <Lock className="w-4 h-4 text-amber-500" />
                <span>Berkas ini dilindungi enkripsi AES-GCM 256-bit. Masukkan kata sandi notaris:</span>
              </div>
              <div className="flex items-center gap-2 max-w-md">
                <Input
                  type="password"
                  value={restorePassword}
                  onChange={(e) => setRestorePassword(e.target.value)}
                  placeholder="Kata sandi berkas..."
                  className="text-xs"
                />
                <Button
                  onClick={handleVerifyJsonWithPassword}
                  disabled={isVerifyingFile || !restorePassword.trim()}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs whitespace-nowrap"
                >
                  {isVerifyingFile ? <RefreshCw className="w-3.5 h-3.5 animate-spin mr-1" /> : <Unlock className="w-3.5 h-3.5 mr-1" />}
                  Buka Kunci
                </Button>
              </div>
            </div>
          )}

          {/* Comprehensive Pre-Restore Preview */}
          {previewSnapshot && (
            <div className="space-y-4 border border-slate-200 dark:border-slate-800 rounded-xl p-5 bg-white dark:bg-slate-900">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <FileCheck className="w-4 h-4 text-emerald-600" />
                    Pratinjau Lengkap Data yang Akan Dipulihkan
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Snapshot tanggal: <strong>{formatDateTimeWIB(previewSnapshot.metadata.exportTimestamp)}</strong> · Diekspor oleh: <strong>{previewSnapshot.metadata.exportedBy} ({previewSnapshot.metadata.exportedRole})</strong>
                  </p>
                </div>

                <div className="text-right">
                  <span className="text-[11px] text-slate-400 block">Kantor Notaris:</span>
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">{previewSnapshot.metadata.notaryOffice}</span>
                </div>
              </div>

              {/* Total Records Metrics Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                <div className="p-3 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/60">
                  <span className="text-[11px] text-indigo-700 dark:text-indigo-300 block">Akta Reguler</span>
                  <span className="text-lg font-bold font-mono text-indigo-950 dark:text-white">
                    {previewSnapshot.tables.akta.length} akta
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-100 dark:border-amber-900/60">
                  <span className="text-[11px] text-amber-700 dark:text-amber-300 block">Akta Khusus</span>
                  <span className="text-lg font-bold font-mono text-amber-950 dark:text-white">
                    {previewSnapshot.tables.akta_khusus.length} akta
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/60">
                  <span className="text-[11px] text-blue-700 dark:text-blue-300 block">Audit Logs</span>
                  <span className="text-lg font-bold font-mono text-blue-950 dark:text-white">
                    {previewSnapshot.tables.audit_logs.length} entri
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900/60">
                  <span className="text-[11px] text-emerald-700 dark:text-emerald-300 block">Batch Logs</span>
                  <span className="text-lg font-bold font-mono text-emerald-950 dark:text-white">
                    {previewSnapshot.tables.batch_logs.length} sesi
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                  <span className="text-[11px] text-slate-500 block">Repertorium Akhir</span>
                  <span className="text-lg font-bold font-mono text-slate-800 dark:text-slate-200">
                    R-{previewSnapshot.tables.counter_repertorium[0]?.last_number ?? 0}
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                  <span className="text-[11px] text-slate-500 block">Periode Bulanan</span>
                  <span className="text-lg font-bold font-mono text-slate-800 dark:text-slate-200">
                    {previewSnapshot.tables.counter_akta_bulanan.length} periode
                  </span>
                </div>
              </div>

              {/* Sample Tabular Viewer for Uploaded File */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                <div className="bg-slate-50 dark:bg-slate-800/60 px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Sampel Baris Data Berkas (5 Baris Teratas):
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setSelectedRestorePreviewTab('akta')}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                        selectedRestorePreviewTab === 'akta' ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-xs' : 'text-slate-500'
                      }`}
                    >
                      Akta ({previewSnapshot.tables.akta.length})
                    </button>
                    <button
                      onClick={() => setSelectedRestorePreviewTab('khusus')}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                        selectedRestorePreviewTab === 'khusus' ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-xs' : 'text-slate-500'
                      }`}
                    >
                      Akta Khusus ({previewSnapshot.tables.akta_khusus.length})
                    </button>
                    <button
                      onClick={() => setSelectedRestorePreviewTab('audit')}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                        selectedRestorePreviewTab === 'audit' ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-xs' : 'text-slate-500'
                      }`}
                    >
                      Audit ({previewSnapshot.tables.audit_logs.length})
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto max-h-48 text-xs">
                  {selectedRestorePreviewTab === 'akta' && (
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-100/60 dark:bg-slate-800/40 text-slate-500">
                        <tr>
                          <th className="p-2">No. Rep</th>
                          <th className="p-2">No. Akta</th>
                          <th className="p-2">Tanggal</th>
                          <th className="p-2">Nama Akta</th>
                          <th className="p-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {previewSnapshot.tables.akta.slice(0, 5).map((row, i) => (
                          <tr key={i}>
                            <td className="p-2 font-mono font-bold text-amber-600">R-{row.nomor_repertorium}</td>
                            <td className="p-2 font-mono">No. {row.nomor_akta}</td>
                            <td className="p-2">{row.tanggal_akta}</td>
                            <td className="p-2 truncate max-w-xs">{row.nama_akta}</td>
                            <td className="p-2">
                              <span className={`px-1.5 py-0.5 rounded text-[10px] ${row.status === 'BATAL' ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>
                                {row.status || 'AKTIF'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}

                  {selectedRestorePreviewTab === 'khusus' && (
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-100/60 dark:bg-slate-800/40 text-slate-500">
                        <tr>
                          <th className="p-2">No. Rep</th>
                          <th className="p-2">No. Akta</th>
                          <th className="p-2">Tanggal</th>
                          <th className="p-2">Nama Akta</th>
                          <th className="p-2">Alasan Khusus</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {previewSnapshot.tables.akta_khusus.length === 0 ? (
                          <tr><td colSpan={5} className="p-3 text-center text-slate-400 italic">Tidak ada akta khusus</td></tr>
                        ) : (
                          previewSnapshot.tables.akta_khusus.slice(0, 5).map((row, i) => (
                            <tr key={i}>
                              <td className="p-2 font-mono font-bold text-amber-600">{row.nomor_repertorium}</td>
                              <td className="p-2 font-mono">{row.nomor_akta}</td>
                              <td className="p-2">{row.tanggal_akta}</td>
                              <td className="p-2 truncate max-w-xs">{row.nama_akta}</td>
                              <td className="p-2 text-slate-500">{row.alasan_khusus}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  )}

                  {selectedRestorePreviewTab === 'audit' && (
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-100/60 dark:bg-slate-800/40 text-slate-500">
                        <tr>
                          <th className="p-2">Waktu</th>
                          <th className="p-2">Aktor</th>
                          <th className="p-2">Aksi</th>
                          <th className="p-2">Identitas Record</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {previewSnapshot.tables.audit_logs.length === 0 ? (
                          <tr><td colSpan={4} className="p-3 text-center text-slate-400 italic">Tidak ada rekaman audit</td></tr>
                        ) : (
                          previewSnapshot.tables.audit_logs.slice(0, 5).map((row, i) => (
                            <tr key={i}>
                              <td className="p-2 text-slate-500 whitespace-nowrap">{row.created_at ? formatDateTimeWIB(row.created_at) : '-'}</td>
                              <td className="p-2">{row.actor_name}</td>
                              <td className="p-2"><span className="px-1 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-[10px] font-mono">{row.action}</span></td>
                              <td className="p-2 truncate max-w-xs">{row.record_identifier}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              {/* Checkbox Confirmation & Execute Button */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-4">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={restoreConfirmed}
                    onChange={(e) => setRestoreConfirmed(e.target.checked)}
                    className="mt-0.5 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-300">
                    Saya menyetujui pemulihan sistem secara atomik dan memahami bahwa seluruh database saat ini akan digantikan utuh sesuai berkas snapshot ini.
                  </span>
                </label>

                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">
                    Eksekusi dijalankan via prosedur database transaksional (Single-shot ACID Restore).
                  </span>

                  <Button
                    onClick={handleExecuteRestore}
                    variant="gradient"
                    disabled={isRestoring || !restoreConfirmed}
                    icon={isRestoring ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ShieldAlert className="w-4 h-4" />}
                    className="bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs px-6 py-2.5 shadow-sm disabled:opacity-50"
                  >
                    {isRestoring ? 'Memulihkan Database...' : 'Pulihkan Sekarang'}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Feedback Message */}
          {restoreFeedback && (
            <div
              className={`p-4 rounded-xl text-xs flex items-start gap-3 ${
                restoreFeedback.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800'
                  : 'bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200 border border-rose-200 dark:border-rose-800'
              }`}
            >
              {restoreFeedback.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <span className="font-semibold block">{restoreFeedback.message}</span>
                {restoreFeedback.counts && (
                  <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300 pt-1">
                    Hasil: {restoreFeedback.counts.akta} akta reguler, {restoreFeedback.counts.akta_khusus} akta khusus, {restoreFeedback.counts.audit_logs} audit logs dipulihkan.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
