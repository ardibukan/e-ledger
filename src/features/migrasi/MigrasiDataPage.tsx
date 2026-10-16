import React, { useState, useEffect } from 'react';
import { Button } from '../../components/ui/Button';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { useAuth } from '../../context/AuthContext';
import {
  seedInitialMigrationBaseline,
  getStoredCounterRepertorium,
  getStoredMonthlyCounters,
  getStoredDeeds
} from '../../services/migrationService';
import { formatDateIndo, formatDateTimeWIB } from '../../utils/dateFormatter';
import { INITIAL_MIGRATION_BASELINE } from '../../core/config/constants';
import { Database, RefreshCw, CheckCircle2, ShieldCheck, FileCheck, Layers, ArrowRight } from 'lucide-react';

export const MigrasiDataPage: React.FC = () => {
  const { currentUser, activeRole } = useAuth();
  const [repCounter, setRepCounter] = useState(getStoredCounterRepertorium());
  const [monthlyCounters, setMonthlyCounters] = useState(getStoredMonthlyCounters());
  const [deedsCount, setDeedsCount] = useState(0);
  const [isSeeding, setIsSeeding] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const refreshCounters = () => {
    setRepCounter(getStoredCounterRepertorium());
    setMonthlyCounters(getStoredMonthlyCounters());
    const deeds = getStoredDeeds();
    setDeedsCount(deeds.length);
  };

  useEffect(() => {
    refreshCounters();
  }, []);

  const handleReseed = () => {
    if (activeRole !== 'ADMIN') {
      setFeedback({
        type: 'error',
        message: 'Akses ditolak: Hanya Administrator yang berwenang menyemai data migrasi awal (FR-13).'
      });
      return;
    }

    setIsSeeding(true);
    setFeedback(null);
    try {
      const res = seedInitialMigrationBaseline(currentUser.name, activeRole);
      refreshCounters();
      setFeedback({
        type: 'success',
        message: `Penyemaian migrasi September 2026 berhasil! Counter repertorium disetel ke ${res.lastRepNo}, counter September disetel ke ${res.lastAktaNo}. Akta bulan Oktober berikutnya otomatis bernomor akta 1 dan repertorium ${res.lastRepNo + 1}.`
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Gagal menyemai data migrasi awal.'
      });
    } finally {
      setIsSeeding(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Title */}
      <div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 font-display flex items-center gap-2 tracking-tight">
          <span>Migrasi Periode Berjalan & Counter Baseline (FR-13)</span>
          <Database className="w-5 h-5 text-sky-600 dark:text-sky-400" />
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Penyemaian nomor awal buku besar dari periode September 2026 untuk menjamin kesinambungan tanpa celah (gapless continuity).
        </p>
      </div>

      {feedback && <AlertBanner type={feedback.type} message={feedback.message} />}

      {/* Baseline Information Card */}
      <div className="p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Spesifikasi Titik Awal Migrasi (SRS Bagian 2.5 & K-04):</span>
          </div>
          <span className="text-[11px] font-mono font-semibold px-2.5 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 border border-sky-200/70 dark:border-sky-800/60">
            Periode Acuan: {INITIAL_MIGRATION_BASELINE.periodMonth}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-xs">
          <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
            <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Repertorium Terakhir Sept:</span>
            <p className="text-2xl font-extrabold font-display text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
              Rep. {INITIAL_MIGRATION_BASELINE.lastNumberRepertoriumSeptember}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">Disemai ke counter_repertorium</p>
          </div>

          <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
            <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Akta Terakhir Sept:</span>
            <p className="text-2xl font-extrabold font-display text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
              No. {INITIAL_MIGRATION_BASELINE.lastNumberAktaSeptember}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">Total 84 akta tercatat bulan September</p>
          </div>

          <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
            <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Waktu Akta Terakhir Sept:</span>
            <p className="text-sm font-bold font-mono text-slate-800 dark:text-slate-200 mt-1.5 tabular-nums">
              {formatDateTimeWIB(INITIAL_MIGRATION_BASELINE.lastDeedTimestamp)}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">Batas acuan kronologi awal (BR-06)</p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-gradient-to-r from-sky-50/80 to-indigo-50/50 dark:from-sky-950/30 dark:to-indigo-950/20 border border-sky-100 dark:border-sky-900/40 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <p>
            <strong>Mekanisme Transisi ke Periode Oktober 2026:</strong> Akta pertama yang dibuat pada bulan Oktober 2026 secara otomatis akan mendapatkan <strong>Nomor Akta 1</strong> (reset bulanan, BR-01) dan <strong>Nomor Repertorium 1851</strong> (melanjutkan counter kumulatif, BR-02), tanpa memerlukan penyesuaian manual.
          </p>
        </div>
      </div>

      {/* Live Counter States in Database / Engine */}
      <div className="p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 font-display">
          Nilai Counter Saat Ini (Live State Engine)
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
          <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
            <span className="text-[10px] uppercase font-bold text-slate-500">Nilai Counter Repertorium</span>
            <p className="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-1">
              last_number = {repCounter.last_number}
            </p>
            <p className="text-[11px] font-mono text-slate-400 mt-0.5">
              last_waktu_akta = {repCounter.last_waktu_akta || 'null'}
            </p>
          </div>

          <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
            <span className="text-[10px] uppercase font-bold text-slate-500">Total Akta di Ledger</span>
            <p className="text-xl font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">
              {deedsCount} Akta Tersimpan
            </p>
            <p className="text-[11px] font-mono text-slate-400 mt-0.5">
              Counter Sept: {monthlyCounters['2026-09-01'] || 0} · Counter Okt: {monthlyCounters['2026-10-01'] || 0}
            </p>
          </div>
        </div>

        {/* Reseed Action */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            Dapat dijalankan kapan saja untuk mengembalikan status pengujian ke baseline awal September 2026.
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={handleReseed}
            isLoading={isSeeding}
            icon={<RefreshCw className="w-3.5 h-3.5" />}
          >
            Reset / Semai Ulang Data Baseline
          </Button>
        </div>
      </div>
    </div>
  );
};
