import React, { useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { useSupabaseConfig } from '../../context/SupabaseConfigContext';
import { Database, CheckCircle2, ShieldCheck, Copy, Check, ExternalLink } from 'lucide-react';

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
  const { url, anonKey, status, statusMessage, saveAndConnect, disconnect, testConnection } = useSupabaseConfig();
  const [inputUrl, setInputUrl] = useState(url);
  const [inputKey, setInputKey] = useState(anonKey);
  const [isLoading, setIsLoading] = useState(false);
  const [localFeedback, setLocalFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Sync state when opened
  React.useEffect(() => {
    if (isOpen) {
      setInputUrl(url);
      setInputKey(anonKey);
      setLocalFeedback(null);
    }
  }, [isOpen, url, anonKey]);

  const handleTestOnly = async () => {
    setIsLoading(true);
    setLocalFeedback(null);
    const res = await testConnection(inputUrl, inputKey);
    setIsLoading(false);
    setLocalFeedback({
      type: res.success ? 'success' : 'error',
      message: res.message
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setLocalFeedback(null);
    const success = await saveAndConnect(inputUrl, inputKey);
    setIsLoading(false);
    if (success) {
      setLocalFeedback({
        type: 'success',
        message: 'Kredensial tersimpan dan berhasil terhubung ke basis data Supabase!'
      });
      setTimeout(() => {
        onClose();
      }, 1000);
    } else {
      setLocalFeedback({
        type: 'error',
        message: 'Gagal terhubung ke host Supabase. Silakan periksa kembali Project URL dan Anon Key.'
      });
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Konfigurasi Basis Data Supabase (PostgreSQL)"
      description="Hubungkan aplikasi secara langsung ke Supabase untuk transaksi penomoran atomik dan row-level locking."
      maxWidth="lg"
    >
      <div className="space-y-4">
        {/* Current status banner */}
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-start gap-3">
          <Database className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Status Koneksi:
              </span>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                  status === 'connected'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                }`}
              >
                {status === 'connected' ? 'TERHUBUNG KE SUPABASE' : 'MODE ENGINE LOKAL (ACID)'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {statusMessage}
            </p>
          </div>
        </div>

        {/* Database setup instructions */}
        <div className="p-3 bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/80 rounded-lg text-xs space-y-1.5 text-slate-700 dark:text-slate-300">
          <p className="font-semibold text-sky-950 dark:text-sky-200 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            Langkah Persiapan Supabase:
          </p>
          <ol className="list-decimal pl-4 space-y-1 text-slate-600 dark:text-slate-400">
            <li>Buka proyek Supabase Anda di <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer" className="text-sky-600 dark:text-sky-400 underline inline-flex items-center gap-0.5">supabase.com <ExternalLink className="w-3 h-3" /></a></li>
            <li>Salin skrip migrasi SQL lengkap dari aplikasi ini dan jalankan pada menu <strong>SQL Editor</strong> Supabase.</li>
            <li>Masukkan Project URL dan Anon Public Key pada formulir di bawah.</li>
          </ol>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSqlModal();
              }}
              className="text-xs font-semibold text-sky-700 dark:text-sky-300 hover:underline flex items-center gap-1"
            >
              &rarr; Buka Skrip SQL Migrasi (Tabel & Stored Procedure catat_akta)
            </button>
          </div>
        </div>

        {localFeedback && (
          <AlertBanner
            type={localFeedback.type}
            message={localFeedback.message}
          />
        )}

        {/* Credentials Form */}
        <form onSubmit={handleSave} className="space-y-3">
          <Input
            label="Supabase Project URL"
            placeholder="https://xyzcompany.supabase.co"
            value={inputUrl}
            onChange={(e) => setInputUrl(e.target.value)}
            helperText="Dapat ditemukan di Project Settings &rarr; API &rarr; Project URL"
            required
          />

          <Input
            label="Supabase Anon Public API Key"
            placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
            type="password"
            value={inputKey}
            onChange={(e) => setInputKey(e.target.value)}
            helperText="Dapat ditemukan di Project Settings &rarr; API &rarr; Project API Keys (anon public)"
            required
          />

          <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
            <div>
              {status === 'connected' && (
                <button
                  type="button"
                  onClick={disconnect}
                  className="text-xs text-rose-600 hover:text-rose-700 font-medium"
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
              >
                Uji Koneksi
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                isLoading={isLoading}
              >
                Simpan & Sambungkan
              </Button>
            </div>
          </div>
        </form>
      </div>
    </Modal>
  );
};
