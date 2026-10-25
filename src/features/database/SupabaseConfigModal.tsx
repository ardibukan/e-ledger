import React, { useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { useSupabaseConfig } from '../../context/SupabaseConfigContext';
import { ConnectionTestResult } from '../../core/supabase/client';
import {
  Database,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  ExternalLink,
  Zap,
  Check,
  Server,
  Lock,
  RefreshCw,
  FileCode2,
  RotateCcw
} from 'lucide-react';

interface SupabaseConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenSqlModal: () => void;
}

export const SupabaseConfigModal: React.FC<SupabaseConfigModalProps> = ({
  isOpen,
  onClose,
  onOpenSqlModal
}) => {
  const {
    url,
    anonKey,
    status,
    statusMessage,
    lastTestResult,
    testConnection,
    purgeAndRefresh
  } = useSupabaseConfig();

  const [isLoading, setIsLoading] = useState(false);
  const [isPurging, setIsPurging] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(lastTestResult);
  const [localFeedback, setLocalFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Sync state when opened
  React.useEffect(() => {
    if (isOpen) {
      setTestResult(lastTestResult);
      setLocalFeedback(null);
    }
  }, [isOpen, lastTestResult]);

  const handleRunConnectionTest = async () => {
    setIsLoading(true);
    setLocalFeedback(null);
    try {
      const res = await testConnection(url, anonKey);
      setTestResult(res);
      setLocalFeedback({
        type: res.success ? 'success' : 'error',
        message: res.message
      });
    } catch (err: any) {
      setLocalFeedback({
        type: 'error',
        message: err?.message || 'Gagal menjalankan uji koneksi ke host Supabase.'
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handlePurgeAndRefresh = async () => {
    setIsPurging(true);
    setLocalFeedback(null);
    try {
      await purgeAndRefresh();
      setLocalFeedback({
        type: 'success',
        message: 'Cache database lokal berhasil dibersihkan! Dashboard kini tersinkronisasi penuh dengan environment VITE terbaru.'
      });
    } catch (err: any) {
      setLocalFeedback({
        type: 'error',
        message: err?.message || 'Gagal membersihkan cache lokal.'
      });
    } finally {
      setIsPurging(false);
    }
  };

  const maskedUrl = url ? url.replace(/^(https?:\/\/[^.]+).*/, '$1.supabase.co') : 'Belum Dikonfigurasi di Environment';
  const hasKey = Boolean(anonKey);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Uji Koneksi Basis Data Supabase (PostgreSQL Cloud)"
      description="Pemeriksaan status konektivitas, RLS, integritas 7 tabel inti, dan ketersediaan stored procedure."
      maxWidth="xl"
    >
      <div className="space-y-4">
        {/* Status banner */}
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-start gap-3">
          <Database className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Status Penyimpanan Aktif:
              </span>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                  status === 'connected'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                }`}
              >
                {status === 'connected' ? 'SUPABASE CLOUD TERHUBUNG' : 'MODE ENGINE LOKAL (ACID)'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {statusMessage}
            </p>
          </div>
        </div>

        {/* Security Best-Practice Info (No manual URL/token inputs in UI) */}
        <div className="p-3 rounded-xl border border-emerald-200/90 dark:border-emerald-800/80 bg-emerald-50/50 dark:bg-emerald-950/20 text-xs space-y-2">
          <div className="flex items-center gap-2 font-semibold text-emerald-900 dark:text-emerald-300">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Konfigurasi Aman (Sesuai Best Practice Keamanan Data)</span>
          </div>
          <p className="text-slate-600 dark:text-slate-400 text-[11px] leading-relaxed">
            Kredensial URL &amp; Public Anon Key Supabase dikelola secara aman melalui environment variable (
            <code className="px-1 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono text-[10px]">.env / .env.example</code>
            ). Tidak ada inputan teks token/kredensial pada antarmuka peramban untuk mencegah kebocoran data.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 font-mono text-[11px]">
            <div className="p-2 rounded-lg bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800">
              <span className="block text-[10px] text-slate-400 uppercase font-sans font-semibold mb-0.5">Project Host URL:</span>
              <span className="text-slate-800 dark:text-slate-200 font-medium truncate block">
                {maskedUrl}
              </span>
            </div>
            <div className="p-2 rounded-lg bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800">
              <span className="block text-[10px] text-slate-400 uppercase font-sans font-semibold mb-0.5">Anon Public Key:</span>
              <span className="text-slate-800 dark:text-slate-200 font-medium flex items-center gap-1.5">
                <Lock className="w-3 h-3 text-emerald-500" />
                {hasKey ? 'Terkonfigurasi Aman (VITE_SUPABASE_ANON_KEY)' : 'Belum Dikonfigurasi'}
              </span>
            </div>
          </div>
        </div>

        {/* Live Test Diagnostic Results */}
        {testResult && (
          <div
            className={`p-3.5 rounded-xl border text-xs space-y-2.5 ${
              testResult.success
                ? 'bg-emerald-50/70 border-emerald-300 dark:bg-emerald-950/30 dark:border-emerald-800 text-emerald-950 dark:text-emerald-100'
                : 'bg-rose-50/70 border-rose-300 dark:bg-rose-950/30 dark:border-rose-800 text-rose-950 dark:text-rose-100'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-xs">
                {testResult.success ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                )}
                <span>
                  {testResult.success ? 'Hasil Uji Koneksi Live: Berhasil Terhubung' : 'Hasil Uji Koneksi Live: Ditemukan Kendala'}
                </span>
              </div>
              {testResult.latencyMs !== undefined && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/70 dark:bg-slate-900/80 border border-current font-bold">
                  Latency: {testResult.latencyMs} ms
                </span>
              )}
            </div>

            <p className="leading-relaxed">{testResult.message}</p>

            {/* Checklist of 8 tables */}
            {testResult.tables && testResult.tables.length > 0 && (
              <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-1.5">
                <span className="font-semibold text-[11px] block uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Pemeriksaan Tabel Database &amp; Skema:
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {testResult.tables.map((t) => (
                    <div
                      key={t.tableName}
                      className="flex items-center justify-between px-2.5 py-1 rounded bg-white/80 dark:bg-slate-900/80 border border-slate-200/60 dark:border-slate-800 text-[11px]"
                    >
                      <span className="font-mono">{t.tableName}</span>
                      {t.exists && t.accessible ? (
                        <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-semibold">
                          <Check className="w-3 h-3" /> OK
                        </span>
                      ) : t.exists && t.rlsSecured ? (
                        <span className="text-amber-600 dark:text-amber-400 flex items-center gap-1 font-medium text-[10px]" title="Tabel aktif & diamankan RLS untuk user login">
                          <ShieldCheck className="w-3 h-3" /> Terproteksi RLS
                        </span>
                      ) : (
                        <span className="text-rose-600 dark:text-rose-400 font-bold">
                          {!t.exists ? 'Tidak Ada' : 'Akses Ditolak'}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Stored procedure catat_akta() status */}
            <div className="pt-1 flex items-center justify-between text-[11px]">
              <span className="text-slate-600 dark:text-slate-400">
                Stored Procedure <code className="font-mono">catat_akta()</code>:
              </span>
              <span
                className={`font-semibold ${
                  testResult.rpcAvailable
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {testResult.rpcAvailable ? '✓ Terpasang & Siap Eksekusi' : '✗ Belum Terpasang'}
              </span>
            </div>
          </div>
        )}

        {localFeedback && !testResult && (
          <AlertBanner type={localFeedback.type} message={localFeedback.message} />
        )}

        {/* Modal Actions */}
        <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSqlModal();
            }}
            className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-1.5 cursor-pointer"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>Lihat Skrip SQL Migrasi (7 Tabel &amp; RLS)</span>
          </button>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handlePurgeAndRefresh}
              isLoading={isPurging}
              icon={<RotateCcw className={`w-3.5 h-3.5 ${isPurging ? 'animate-spin' : ''}`} />}
              title="Bersihkan cache lokal dan muat ulang kredensial environment (.env / secrets)"
            >
              Sinkronkan &amp; Bersihkan Cache
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
            >
              Tutup
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handleRunConnectionTest}
              isLoading={isLoading}
              icon={<RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />}
            >
              Uji Koneksi Supabase Sekarang
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
};