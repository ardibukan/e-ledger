import React, { useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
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
  AlertTriangle,
  Server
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
    saveAndConnect,
    disconnect,
    testConnection
  } = useSupabaseConfig();

  const [inputUrl, setInputUrl] = useState(url);
  const [inputKey, setInputKey] = useState(anonKey);
  const [isLoading, setIsLoading] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(lastTestResult);
  const [localFeedback, setLocalFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Sync state when opened
  React.useEffect(() => {
    if (isOpen) {
      setInputUrl(url);
      setInputKey(anonKey);
      setTestResult(lastTestResult);
      setLocalFeedback(null);
    }
  }, [isOpen, url, anonKey, lastTestResult]);

  const handleTestOnly = async () => {
    if (!inputUrl.trim() || !inputKey.trim()) {
      setLocalFeedback({
        type: 'error',
        message: 'Mohon isi Supabase Project URL dan Anon Public API Key terlebih dahulu.'
      });
      return;
    }

    setIsLoading(true);
    setLocalFeedback(null);
    const res = await testConnection(inputUrl, inputKey);
    setIsLoading(false);
    setTestResult(res);

    setLocalFeedback({
      type: res.success ? 'success' : 'error',
      message: res.message
    });
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputUrl.trim() || !inputKey.trim()) {
      setLocalFeedback({
        type: 'error',
        message: 'Mohon isi Project URL dan Anon Key.'
      });
      return;
    }

    setIsLoading(true);
    setLocalFeedback(null);
    const success = await saveAndConnect(inputUrl, inputKey);
    setIsLoading(false);

    if (success) {
      setLocalFeedback({
        type: 'success',
        message: 'Kredensial berhasil disimpan dan koneksi Supabase Cloud aktif!'
      });
      setTimeout(() => {
        onClose();
      }, 1000);
    } else {
      setLocalFeedback({
        type: 'error',
        message: 'Gagal terhubung ke host Supabase. Silakan periksa Project URL dan Anon Key.'
      });
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Konfigurasi Basis Data Supabase (PostgreSQL Cloud)"
      description="Hubungkan aplikasi secara live ke Supabase untuk nomor akta, nomor repertorium R-, dan batch commit atomik."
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

        {/* Database setup instructions */}
        <div className="p-3 bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/80 rounded-xl text-xs space-y-1.5 text-slate-700 dark:text-slate-300">
          <p className="font-semibold text-sky-950 dark:text-sky-200 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            Langkah Cepat Setup Supabase:
          </p>
          <ol className="list-decimal pl-4 space-y-1 text-slate-600 dark:text-slate-400">
            <li>
              Buka proyek Supabase Anda di{' '}
              <a
                href="https://supabase.com/dashboard"
                target="_blank"
                rel="noreferrer"
                className="text-sky-600 dark:text-sky-400 underline inline-flex items-center gap-0.5 font-medium"
              >
                supabase.com/dashboard <ExternalLink className="w-3 h-3" />
              </a>
            </li>
            <li>
              Jalankan skrip migrasi SQL lengkap pada menu <strong>SQL Editor</strong> di Supabase (wajib mencakup 7 tabel &amp; stored procedure).
            </li>
            <li>Salin Project URL dan Anon Public Key ke formulir di bawah.</li>
          </ol>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSqlModal();
              }}
              className="text-xs font-semibold text-sky-700 dark:text-sky-300 hover:underline flex items-center gap-1 cursor-pointer"
            >
              &rarr; Buka Skrip SQL Migrasi Lengkap (7 Tabel, RLS, &amp; catat_akta)
            </button>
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
                  {testResult.success ? 'Hasil Uji Koneksi Live: Lolos Penuh' : 'Hasil Uji Koneksi Live: Ditemukan Masalah'}
                </span>
              </div>
              {testResult.latencyMs !== undefined && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/70 dark:bg-slate-900/80 border border-current font-bold">
                  Latency: {testResult.latencyMs} ms
                </span>
              )}
            </div>

            <p className="leading-relaxed">{testResult.message}</p>

            {/* Checklist of 7 tables */}
            {testResult.tables && testResult.tables.length > 0 && (
              <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-1.5">
                <span className="font-semibold text-[11px] block uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Pemeriksaan 7 Tabel Database:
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
                      ) : (
                        <span className="text-rose-600 dark:text-rose-400 font-bold">
                          {!t.exists ? 'Tidak Ada' : 'Diblokir RLS'}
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

            {/* 1-Click Save if tested successfully */}
            {testResult.success && status !== 'connected' && (
              <div className="pt-2 border-t border-emerald-300 dark:border-emerald-800 flex justify-end">
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => handleSave()}
                  isLoading={isLoading}
                  icon={<Zap className="w-3.5 h-3.5" />}
                >
                  Simpan &amp; Terapkan Koneksi Sekarang
                </Button>
              </div>
            )}
          </div>
        )}

        {localFeedback && !testResult && (
          <AlertBanner type={localFeedback.type} message={localFeedback.message} />
        )}

        {/* Credentials Form */}
        <form onSubmit={handleSave} className="space-y-3">
          <Input
            label="Supabase Project URL"
            placeholder="https://xyzcompany.supabase.co"
            value={inputUrl}
            onChange={(e) => setInputUrl(e.target.value)}
            helperText="Temukan di Supabase: Project Settings &rarr; API &rarr; Project URL"
            required
          />

          <Input
            label="Supabase Anon Public API Key"
            placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
            type="password"
            value={inputKey}
            onChange={(e) => setInputKey(e.target.value)}
            helperText="Temukan di Supabase: Project Settings &rarr; API &rarr; Project API Keys (anon public)"
            required
          />

          <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
            <div>
              {status === 'connected' && (
                <button
                  type="button"
                  onClick={disconnect}
                  className="text-xs text-rose-600 hover:text-rose-700 font-medium cursor-pointer"
                >
                  Putus Sambungan
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleTestOnly}
                isLoading={isLoading}
                icon={<Server className="w-3.5 h-3.5" />}
              >
                Uji Koneksi
              </Button>
              <Button type="submit" variant="primary" size="sm" isLoading={isLoading}>
                Simpan &amp; Sambungkan
              </Button>
            </div>
          </div>
        </form>
      </div>
    </Modal>
  );
};