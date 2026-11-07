import React, { useState, useRef } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { useAuth } from '../../context/AuthContext';
import {
  downloadDatabaseBackupFile,
  executeDatabaseRestore,
  DatabaseSnapshotData
} from '../../services/backupService';
import { unpackBackupData, EncryptedPayload } from '../../utils/cryptoBackup';
import {
  ShieldAlert,
  Download,
  UploadCloud,
  CheckCircle2,
  Lock,
  KeyRound,
  FileCheck2,
  RefreshCw,
  AlertTriangle,
  Database,
} from 'lucide-react';

interface BackupRecoveryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRestoreSuccess?: () => void;
}

export const BackupRecoveryModal: React.FC<BackupRecoveryModalProps> = ({
  isOpen,
  onClose,
  onRestoreSuccess
}) => {
  const { currentUser, activeRole } = useAuth();
  const [activeTab, setActiveTab] = useState<'backup' | 'restore'>('backup');

  // Backup State
  const [backupPassword, setBackupPassword] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [backupFeedback, setBackupFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Restore State
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadedPackage, setUploadedPackage] = useState<EncryptedPayload | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [restorePassword, setRestorePassword] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [previewSnapshot, setPreviewSnapshot] = useState<DatabaseSnapshotData | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const [restoreConfirmed, setRestoreConfirmed] = useState(false);
  const [restoreFeedback, setRestoreFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Handle Backup Export
  const handleExportBackup = async () => {
    setIsExporting(true);
    setBackupFeedback(null);
    try {
      const result = await downloadDatabaseBackupFile(
        currentUser?.name || 'Administrator',
        activeRole || 'NOTARIS',
        'json',
        backupPassword.trim() || undefined
      );
      setBackupFeedback({
        type: 'success',
        message: `Cadangan berhasil diunduh: "${result.fileName}" (${result.totalAkta} akta dicadangkan). Simpan berkas ini di lokasi yang aman.`
      });
      setBackupPassword('');
    } catch (err: any) {
      setBackupFeedback({
        type: 'error',
        message: `Gagal membuat cadangan: ${err.message || 'Eror tidak dikenal'}`
      });
    } finally {
      setIsExporting(false);
    }
  };

  // Handle File Selection
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadedFileName(file.name);
    setPreviewSnapshot(null);
    setRestoreFeedback(null);
    setRestoreConfirmed(false);

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const parsed = JSON.parse(text) as EncryptedPayload;
        if (!parsed.checksum) {
          throw new Error('Berkas tidak memuat format valid snapshot Rekapta (checksum tidak ditemukan).');
        }
        setUploadedPackage(parsed);
      } catch (err: any) {
        setRestoreFeedback({
          type: 'error',
          message: `Berkas cadangan tidak valid atau rusak: ${err.message}`
        });
        setUploadedPackage(null);
      }
    };
    reader.readAsText(file);
  };

  // Handle Verify & Preview Snapshot
  const handleVerifySnapshot = async () => {
    if (!uploadedPackage) return;
    setIsVerifying(true);
    setRestoreFeedback(null);

    try {
      const unpackResult = await unpackBackupData(uploadedPackage, restorePassword.trim() || undefined);
      if (!unpackResult.success || !unpackResult.plainJson) {
        throw new Error(unpackResult.error || 'Gagal memverifikasi paket data.');
      }

      const snapshot: DatabaseSnapshotData = JSON.parse(unpackResult.plainJson);
      setPreviewSnapshot(snapshot);
      setRestoreFeedback({
        type: 'success',
        message: `Integritas SHA-256 terverifikasi sah! Snapshot tanggal ${new Date(snapshot.metadata.exportTimestamp).toLocaleString('id-ID')} siap dipulihkan.`
      });
    } catch (err: any) {
      setRestoreFeedback({
        type: 'error',
        message: err.message || 'Verifikasi gagal.'
      });
      setPreviewSnapshot(null);
    } finally {
      setIsVerifying(false);
    }
  };

  // Handle Execute Restore
  const handleExecuteRestore = async () => {
    if (!uploadedPackage || !restoreConfirmed) return;
    setIsRestoring(true);
    setRestoreFeedback(null);

    try {
      const result = await executeDatabaseRestore(
        uploadedPackage,
        restorePassword.trim() || undefined,
        currentUser?.name || 'Administrator',
        activeRole || 'NOTARIS'
      );

      if (result.success) {
        setRestoreFeedback({
          type: 'success',
          message: result.message
        });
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
        message: `Kegagalan tak terduga saat pemulihan: ${err.message}`
      });
    } finally {
      setIsRestoring(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Manajemen Cadangan & Pemulihan Bencana (Disaster Recovery)"
      description="Pembuatan snapshot terenkripsi dan pemulihan transaksional dengan rollback otomatis jika terjadi kegagalan sistem."
      maxWidth="4xl"
    >
      <div className="space-y-5">
        {/* Tab Switcher */}
        <div className="flex border-b border-slate-200 dark:border-slate-800">
          <button
            onClick={() => setActiveTab('backup')}
            className={`flex items-center gap-2 px-5 py-3 text-xs font-semibold border-b-2 transition-all ${
              activeTab === 'backup'
                ? 'border-sky-600 text-sky-600 dark:text-sky-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Download className="w-4 h-4" />
            Buat Cadangan Utuh (Full Snapshot)
          </button>
          <button
            onClick={() => setActiveTab('restore')}
            className={`flex items-center gap-2 px-5 py-3 text-xs font-semibold border-b-2 transition-all ${
              activeTab === 'restore'
                ? 'border-rose-600 text-rose-600 dark:text-rose-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <ShieldAlert className="w-4 h-4" />
            Pemulihan Sistem (Restore & Rollback)
          </button>
        </div>

        {/* TAB 1: BUAT CADANGAN */}
        {activeTab === 'backup' && (
          <div className="space-y-4">
            <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-4 border border-slate-200 dark:border-slate-700/60 text-xs text-slate-600 dark:text-slate-300 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
                <Database className="w-4 h-4 text-sky-600" />
                Cakupan Data Cadangan Sistem:
              </div>
              <ul className="list-disc list-inside space-y-1 text-slate-600 dark:text-slate-400 pl-1">
                <li>Seluruh akta reguler (Buku Daftar Akta) & status pembatalan</li>
                <li>Seluruh akta khusus / anomali dan catatan alasan hukum</li>
                <li>Riwayat Jejak Audit (Audit Trail Log) lengkap beserta IP pengguna</li>
                <li>Riwayat berkas unggahan massal (Batch Staging & Batch Logs)</li>
                <li>Nilai counter sekuensial Repertorium Tahunan & Akta Bulanan</li>
              </ul>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Kata Sandi Enkripsi AES-GCM (Opsional):
              </label>
              <div className="relative">
                <input
                  type="password"
                  value={backupPassword}
                  onChange={(e) => setBackupPassword(e.target.value)}
                  placeholder="Masukkan kata sandi untuk mengenkripsi berkas cadangan (opsional)"
                  className="w-full text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 pl-9 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              </div>
              <p className="text-[11px] text-slate-500">
                Jika diisi, berkas cadangan akan dienkripsi dengan standar AES-GCM 256-bit dan memerlukan kata sandi ini saat pemulihan.
              </p>
            </div>

            {backupFeedback && (
              <AlertBanner
                type={backupFeedback.type}
                message={backupFeedback.message}
                onClose={() => setBackupFeedback(null)}
              />
            )}

            <div className="flex justify-end pt-2">
              <Button
                variant="primary"
                onClick={handleExportBackup}
                disabled={isExporting}
                className="gap-2"
              >
                {isExporting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Menghasilkan Snapshot...
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    Unduh Berkas Cadangan (.rekapta-backup)
                  </>
                )}
              </Button>
            </div>
          </div>
        )}

        {/* TAB 2: PEMULIHAN SISTEM */}
        {activeTab === 'restore' && (
          <div className="space-y-4">
            <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 rounded-xl p-3.5 text-xs text-rose-800 dark:text-rose-300 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <div>
                <p className="font-semibold">Peringatan Kritis Pemulihan Bencana:</p>
                <p className="mt-0.5 text-rose-700 dark:text-rose-300">
                  Operasi pemulihan akan merekonstruksi seluruh basis data agar sesuai persis dengan isi snapshot cadangan. Sistem secara otomatis membuat safety snapshot cadangan darurat sebelum eksekusi dimulai untuk menjamin rollback utuh jika terjadi gangguan.
                </p>
              </div>
            </div>

            {/* Upload Area */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Pilih Berkas Cadangan Snapshot:
              </label>
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-sky-500 dark:hover:border-sky-400 rounded-xl p-6 text-center cursor-pointer transition-colors bg-slate-50/50 dark:bg-slate-800/30"
              >
                <UploadCloud className="w-8 h-8 mx-auto text-slate-400 mb-2" />
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {uploadedFileName ? uploadedFileName : 'Klik untuk memilih berkas .rekapta-backup atau .json'}
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Mendukung berkas terenkripsi AES-GCM maupun JSON murni
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".rekapta-backup,.json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            {/* Password input if encrypted */}
            {uploadedPackage?.isEncrypted && (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Kata Sandi Dekripsi Berkas (Diperlukan):
                </label>
                <div className="relative">
                  <input
                    type="password"
                    value={restorePassword}
                    onChange={(e) => setRestorePassword(e.target.value)}
                    placeholder="Masukkan kata sandi berkas cadangan"
                    className="w-full text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 pl-9 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                </div>
              </div>
            )}

            {/* Verify Button */}
            {uploadedPackage && !previewSnapshot && (
              <div className="flex justify-end">
                <Button
                  variant="outline"
                  onClick={handleVerifySnapshot}
                  disabled={isVerifying || (uploadedPackage.isEncrypted && !restorePassword)}
                  className="gap-2"
                >
                  {isVerifying ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Memverifikasi Checksum...
                    </>
                  ) : (
                    <>
                      <FileCheck2 className="w-4 h-4" />
                      Verifikasi & Tampilkan Pratinjau
                    </>
                  )}
                </Button>
              </div>
            )}

            {/* Preview Box */}
            {previewSnapshot && (
              <div className="bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/60 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-semibold text-xs">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Pratinjau Integritas Snapshot Terverifikasi:
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="bg-white dark:bg-slate-800 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                    <span className="text-slate-400 text-[10px] block">Waktu Cadangan:</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {new Date(previewSnapshot.metadata.exportTimestamp).toLocaleDateString('id-ID')}
                    </span>
                  </div>
                  <div className="bg-white dark:bg-slate-800 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                    <span className="text-slate-400 text-[10px] block">Total Akta:</span>
                    <span className="font-semibold text-sky-700 dark:text-sky-300">
                      {previewSnapshot.metadata.totalRecords.akta} akta
                    </span>
                  </div>
                  <div className="bg-white dark:bg-slate-800 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                    <span className="text-slate-400 text-[10px] block">Akta Khusus:</span>
                    <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                      {previewSnapshot.metadata.totalRecords.akta_khusus} akta
                    </span>
                  </div>
                  <div className="bg-white dark:bg-slate-800 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                    <span className="text-slate-400 text-[10px] block">Audit Logs:</span>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {previewSnapshot.metadata.totalRecords.audit_logs} entri
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-emerald-200/60 dark:border-emerald-900/40">
                  <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={restoreConfirmed}
                      onChange={(e) => setRestoreConfirmed(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                    />
                    <span>
                      Saya menyetujui pemulihan data ini secara sadar dan memahami bahwa data saat ini akan digantikan dengan data snapshot cadangan di atas.
                    </span>
                  </label>
                </div>
              </div>
            )}

            {restoreFeedback && (
              <AlertBanner
                type={restoreFeedback.type}
                message={restoreFeedback.message}
                onClose={() => setRestoreFeedback(null)}
              />
            )}

            {/* Execute Restore Button */}
            {previewSnapshot && (
              <div className="flex justify-end pt-2">
                <Button
                  variant="danger"
                  onClick={handleExecuteRestore}
                  disabled={isRestoring || !restoreConfirmed}
                  className="gap-2"
                >
                  {isRestoring ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Memulihkan Seluruh Basis Data...
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="w-4 h-4" />
                      Eksekusi Pemulihan Bencana (Restore & Rollback)
                    </>
                  )}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
