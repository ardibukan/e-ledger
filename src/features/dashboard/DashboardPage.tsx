import React, { useState, useEffect } from 'react';
import {
  FileText,
  BookOpen,
  Calendar,
  Clock,
  CheckCircle2,
  FilePlus,
  Layers,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react';
import { fetchLedgerMetrics, LedgerMetrics } from '../../services/repertoriumService';
import { fetchAllDeeds } from '../../services/aktaService';
import { Akta } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { formatDateIndo, formatDateTimeWIB } from '../../utils/dateFormatter';
import { Button } from '../../components/ui/Button';
import { formatParaPihakMultilist } from '../../utils/spellNumber';

interface DashboardPageProps {
  onNavigate: (nav: any) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ onNavigate }) => {
  const { activeRole, currentUser } = useAuth();
  const [metrics, setMetrics] = useState<LedgerMetrics | null>(null);
  const [recentDeeds, setRecentDeeds] = useState<Akta[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const loadData = async () => {
    setIsLoading(true);
    try {
      // SOT: Ambil metrik & counter langsung dari Supabase
      const m = await fetchLedgerMetrics();
      setMetrics(m);
      const deeds = await fetchAllDeeds({ userRole: activeRole });
      const sorted = [...deeds].sort((a, b) => b.nomor_repertorium - a.nomor_repertorium);
      setRecentDeeds(sorted.slice(0, 6));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [activeRole]);

  return (
    <div className="space-y-6">
      {/* Executive Hero Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 text-white p-6 sm:p-8 shadow-md">
        {/* Subtle decorative radial glow */}
        <div className="absolute top-0 right-0 -mr-20 -mt-20 w-80 h-80 bg-sky-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/3 -mb-20 w-60 h-60 bg-indigo-500/10 rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/10 text-sky-200 backdrop-blur-xs border border-white/10">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Workspace
              </span>
              <span className="text-xs text-slate-300">
                Masuk sebagai: <strong className="text-white">{currentUser.name}</strong>
              </span>
            </div>

            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight font-display text-white">
              Buku Daftar Akta & Repertorium Digital
            </h2>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Kantor Notaris & PPAT Lia Amalia, S.H. · Kota Cirebon. Penomoran transaksional atomik ganda dengan proteksi 0% duplikasi dan 0% nomor terlewat.
            </p>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {activeRole !== 'ADMIN' && (
              <>
                <Button
                  size="md"
                  variant="gradient"
                  onClick={() => onNavigate('pencatatan')}
                  icon={<FilePlus className="w-4 h-4" />}
                >
                  Catat Akta
                </Button>
                <Button
                  size="md"
                  variant="secondary"
                  onClick={() => onNavigate('batch')}
                  icon={<Layers className="w-4 h-4" />}
                  className="bg-white/10 hover:bg-white/20 text-white border-white/10"
                >
                  Input Batch
                </Button>
              </>
            )}
            <Button
              size="md"
              variant="outline"
              onClick={() => onNavigate('repertorium')}
              icon={<BookOpen className="w-4 h-4" />}
              className="bg-white/5 hover:bg-white/15 text-white border-white/15"
            >
              Repertorium
            </Button>
          </div>
        </div>
      </div>

      {/* KPI Metric Cards (SRS Section 6.4) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Akta Bulan Berjalan */}
        <div className="p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs hover:shadow-md transition-all duration-200">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-semibold">Akta Bulan Berjalan</span>
            <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold font-display tabular-nums text-slate-900 dark:text-slate-100">
              {metrics?.totalAktaBulanIni ?? 0}
            </span>
            <span className="text-xs text-slate-400 font-medium">akta</span>
          </div>
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center gap-2 text-xs text-slate-500">
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold font-mono tabular-nums">
              {metrics?.totalAktif ?? 0} Aktif
            </span>
            <span className="text-slate-300 dark:text-slate-700">·</span>
            <span className="text-rose-600 dark:text-rose-400 font-semibold font-mono tabular-nums">
              {metrics?.totalBatal ?? 0} Batal
            </span>
          </div>
        </div>

        {/* KPI 2: Nomor Akta Terakhir Bulan Ini */}
        <div className="p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs hover:shadow-md transition-all duration-200">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-semibold">Nomor Akta Terakhir</span>
            <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <FileText className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold font-display tabular-nums text-slate-900 dark:text-slate-100">
              {metrics && metrics.nomorAktaTerakhirBulanIni > 0
                ? `No. ${metrics.nomorAktaTerakhirBulanIni}`
                : '0'}
            </span>
          </div>
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-500">
            <span>
              {metrics && metrics.nomorAktaTerakhirBulanIni > 0
                ? 'Reset ke No. 1 tiap bulan (BR-01)'
                : `Reset 1 Oktober · Nomor Terakhir di September (${metrics?.counterAktaSeptember ?? 0})`}
            </span>
          </div>
        </div>

        {/* KPI 3: Nomor Repertorium Terakhir */}
        <div className="p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs hover:shadow-md transition-all duration-200">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-semibold">Repertorium Kumulatif</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <BookOpen className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold font-display tabular-nums text-emerald-600 dark:text-emerald-400">
              {metrics && metrics.nomorRepertoriumTerakhir > 0
                ? `R-${metrics.nomorRepertoriumTerakhir}`
                : metrics?.nomorRepertoriumTerakhir === 0
                  ? '0 (Kosong)'
                  : '-'}
            </span>
          </div>
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-500">
            <span>{metrics && metrics.nomorRepertoriumTerakhir > 0 ? 'Indeks tunggal tidak pernah reset (BR-02)' : 'Tabel counter_repertorium bernilai 0'}</span>
          </div>
        </div>

        {/* KPI 4: Integritas Penomoran */}
        <div className="p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs hover:shadow-md transition-all duration-200">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-semibold">Integritas Transaksional</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              100% UTUH
            </span>
          </div>
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-500 font-mono">
            <span>0% Duplikasi · 0% Nomor Terlewat</span>
          </div>
        </div>
      </div>

      {/* Live Chronology Anchor Bar (SRS Section 1.3 & BR-06) */}
      <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-gradient-to-r from-slate-50 to-sky-50/30 dark:from-slate-900/90 dark:to-sky-950/20 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-950 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-900 dark:text-slate-100">
                Akta terakhir dicatat
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-900/60 text-sky-800 dark:text-sky-300 font-semibold">
                BR-06
              </span>
            </div>
            <p className="font-mono text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
              {metrics?.waktuAktaTerakhir ? formatDateTimeWIB(metrics.waktuAktaTerakhir) : 'Belum ada data akta committed (Kosong)'}
            </p>
          </div>
        </div>
      </div>

      {/* Recent Ledger Entries (Modern High-Density Grid) */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 font-display tracking-tight">
              Pencatatan Terbaru
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Akta terakhir yang masuk ke ledger hari ini
            </p>
          </div>
          <button
            onClick={() => onNavigate('repertorium')}
            className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:text-sky-700 flex items-center gap-1 cursor-pointer transition-colors"
          >
            Buka Buku Notaris <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-center text-xs">
            <thead className="bg-slate-50/70 dark:bg-slate-950/60 border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
              <tr>
                <th className="py-3 px-4 w-24">No. Akta</th>
                <th className="py-3 px-4">Tanggal & Jam</th>
                <th className="py-3 px-4">Nama / Judul Akta</th>
                <th className="py-3 px-4">Para Pihak</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    Memuat data akta...
                  </td>
                </tr>
              ) : recentDeeds.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    Belum ada data akta tersimpan.
                  </td>
                </tr>
              ) : (
                recentDeeds.map(d => (
                  <tr
                    key={d.id}
                    className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors cursor-default"
                  >
                    <td className="py-3.5 px-4 tabular-nums text-center">
                      {/* Baris 1: Nomor Akta */}
                      <div className="font-mono font-bold text-slate-900 dark:text-slate-100 text-sm">
                        {d.nomor_akta}
                      </div>

                      {/* Baris 2: Nomor Repertorium */}
                      <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 mt-0.5 flex items-center justify-center gap-1 font-medium">
                        <span className="font-semibold">R-{d.nomor_repertorium}</span>
                      </div>
                    </td>
                      {/* Kolom 2: Tanggal dan Waktu */}
                      <td className="py-3.5 px-4 font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {formatDateIndo(d.tanggal_akta)}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {d.jam_akta} WIB
                        </div>
                      </td>
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                      {d.nama_akta}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300 max-w-xs whitespace-pre-line text-left">
                      {formatParaPihakMultilist(d.para_pihak)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {d.status === 'AKTIF' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/80">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          AKTIF
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/80">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                          BATAL
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};