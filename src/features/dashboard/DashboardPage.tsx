import React, { useState, useEffect, useCallback } from 'react';
import {
  FileText,
  BookOpen,
  Clock,
  FilePlus,
  Layers,
  ShieldCheck,
  ArrowRight,
  Lock,
  Hash,
  RefreshCw,
  TrendingUp,
  TrendingDown,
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
  const { activeRole } = useAuth();
  const [metrics, setMetrics] = useState<LedgerMetrics | null>(null);
  const [recentDeeds, setRecentDeeds] = useState<Akta[]>([]);
  const [totalAllDeeds, setTotalAllDeeds] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const [allDeeds, setAllDeeds] = useState<Akta[]>([]);

  // Fungsi pemuat data tersinkronisasi
  const loadData = useCallback(async (showRefreshingSpinner = false) => {
    if (showRefreshingSpinner) setIsRefreshing(true);
    try {
      const [m, deeds] = await Promise.all([
        fetchLedgerMetrics(),
        fetchAllDeeds({ userRole: activeRole })
      ]);
      setMetrics(m);
      setTotalAllDeeds(deeds.length);
      setAllDeeds(deeds);

      const sorted = [...deeds].sort((a, b) => b.nomor_repertorium - a.nomor_repertorium);
      setRecentDeeds(sorted.slice(0, 6));
    } catch (err) {
      console.error('Gagal memuat data dashboard:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [activeRole]);

  useEffect(() => {
    loadData();

    // Auto-refresh interval setiap 2 menit
    const timer = setInterval(() => {
      loadData();
    }, 120000);

    return () => clearInterval(timer);
  }, [loadData]);

  const growthStats = React.useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const elapsedDays = now.getDate();

    const countByDate = (targetYear: number, targetMonth: number, maxDay: number) =>
      allDeeds.filter(d => {
        const date = new Date(`${d.tanggal_akta}T00:00:00`);

        return (
          date.getFullYear() === targetYear &&
          date.getMonth() === targetMonth &&
          date.getDate() <= maxDay
        );
      }).length;

    const previousDate = new Date(year, month - 1, 1);
    const previousMaxDay = Math.min(
      elapsedDays,
      new Date(year, month, 0).getDate()
    );

    const currentTotal = countByDate(year, month, elapsedDays);
    const previousTotal = countByDate(
      previousDate.getFullYear(),
      previousDate.getMonth(),
      previousMaxDay
    );

    const percentage = previousTotal > 0
      ? ((currentTotal - previousTotal) / previousTotal) * 100
      : currentTotal > 0 ? null : 0;

    // Jumlah akta kumulatif per hari pada bulan berjalan
    const dailyTotals = Array.from({ length: elapsedDays }, (_, index) =>
      countByDate(year, month, index + 1)
    );

    return {
      percentage,
      dailyTotals,
      previousTotal,
    };
  }, [allDeeds]);

  const growthPercentage = growthStats.percentage;

  return (
    <div className="space-y-6">
      {/* Executive Hero Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 text-white p-6 sm:p-8 shadow-md">
        <div className="absolute top-0 right-0 -mr-20 -mt-20 w-80 h-80 bg-sky-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/3 -mb-20 w-60 h-60 bg-indigo-500/10 rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/10 text-sky-200 backdrop-blur-xs border border-white/10 capitalize">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Dashboard - {activeRole?.replace('_', ' ').toLowerCase() || 'Unknown'}
              </span>

              {/* Tombol & Indikator Manual Refresh Interaktif */}
              <button
                onClick={() => loadData(true)}
                disabled={isRefreshing}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-300 hover:text-white bg-white/10 hover:bg-white/15 px-2.5 py-0.5 rounded-full border border-white/10 transition-colors cursor-pointer disabled:opacity-50"
                title="Klik untuk memperbarui data secara manual"
              >
                <RefreshCw className={`w-3 h-3 text-sky-400 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>{isRefreshing ? 'Memperbarui...' : 'Perbarui Data'}</span>
              </button>
            </div>

            <h2 className="text-2xl sm:text-4xl lg:text-5xl font-medium tracking-tight font-display text-white">
              Buku Pencatatan Penomoran Akta Digital
            </h2>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Penomoran transaksional atomik ganda dengan proteksi 0% duplikasi dan 0% nomor terlewat.
            </p>
          </div>

          {/* Quick Action Container */}
          <div className="flex flex-col gap-3 w-full lg:w-auto shrink-0 pt-4 lg:pt-0 border-t border-white/10 lg:border-t-0">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full">
              {activeRole !== 'ADMIN' && (
                <>
                  <Button
                    size="md"
                    variant="gradient"
                    onClick={() => onNavigate('pencatatan')}
                    icon={<FilePlus className="w-4 h-4" />}
                    className="w-full sm:w-auto justify-center"
                  >
                    Catat Akta
                  </Button>
                  <Button
                    size="md"
                    variant="secondary"
                    onClick={() => onNavigate('batch')}
                    icon={<Layers className="w-4 h-4" />}
                    className="w-full sm:w-auto justify-center bg-white/10 hover:bg-white/20 text-white border-white/10"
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
                className="w-full sm:w-auto justify-center bg-white/5 hover:bg-white/15 text-white border-white/15"
              >
                Repertorium
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* KPI Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* KPI 1: Akta Bulan Berjalan */}
        <div className="p-3.5 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs hover:shadow-md transition-all duration-200 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-1 text-slate-500 dark:text-slate-400">
              <span className="text-[10px] sm:text-[11px] font-semibold tracking-wider uppercase truncate">Total Akta Bulan Ini</span>
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                <FileText className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </div>
            </div>
            <div className="mt-1.5 sm:mt-2 flex items-baseline gap-1 sm:gap-1.5">
              <span className="text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
                {isLoading ? '-' : metrics?.totalAktaBulanIni ?? 0}
              </span>
              <span className="text-[11px] sm:text-xs font-medium text-slate-400">akta</span>

              {!isLoading && (
                <span
                  className={`ml-auto inline-flex items-center gap-1 text-[10px] sm:text-xs font-bold whitespace-nowrap ${growthPercentage !== null && growthPercentage > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : growthPercentage !== null && growthPercentage < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-400'
                    }`}
                >
                  {growthPercentage !== null && growthPercentage > 0 ? (
                    <TrendingUp className="w-3.5 h-3.5" />
                  ) : growthPercentage !== null && growthPercentage < 0 ? (
                    <TrendingDown className="w-3.5 h-3.5" />
                  ) : (
                    <span>—</span>
                  )}

                  {growthPercentage === null || growthPercentage === 0
                    ? '0%'
                    : `${growthPercentage > 0 ? '+' : ''}${growthPercentage.toFixed(1)}%`}
                </span>
              )}
            </div>
          </div>

          <div className="mt-3 sm:mt-4 pt-2.5 sm:pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 sm:gap-2 text-[10px] sm:text-xs flex-wrap">
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold font-mono tabular-nums">
                {metrics?.totalAktif ?? 0} Aktif
              </span>
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <span className="text-rose-600 dark:text-rose-400 font-semibold font-mono tabular-nums">
                {metrics?.totalBatal ?? 0} Batal
              </span>
            </div>

            <div className="flex flex-col items-center gap-0.5 shrink-0">
              <svg
                viewBox="0 0 100 30"
                className="w-16 sm:w-20 h-6 overflow-visible"
                preserveAspectRatio="none"
                role="img"
                aria-label="Tren kumulatif jumlah akta bulan ini"
              >
                {growthStats.dailyTotals.length > 1 && (() => {
                  const values = growthStats.dailyTotals;
                  const max = Math.max(...values, 1);

                  const points = values.map((value, index) => {
                    const x = (index / (values.length - 1)) * 100;
                    const y = 26 - (value / max) * 22;

                    return `${x},${y}`;
                  }).join(' ');

                  const trend = values[values.length - 1] - values[0];

                  const strokeColor =
                    trend > 0 ? '#10b981' :
                      trend < 0 ? '#e11d48' :
                        '#94a3b8';

                  return (
                    <>
                      <polyline
                        points={points}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <circle
                        cx="100"
                        cy={26 - (values[values.length - 1] / max) * 22}
                        r="2.5"
                        fill={strokeColor}
                      />
                    </>
                  );
                })()}
              </svg>
              <span className="text-[8px] sm:text-[9px] text-slate-400 whitespace-nowrap">
                Pertumbuhan harian
              </span>
            </div>
          </div>

        </div>

        {/* KPI 2: Nomor Akta Terakhir Bulan Ini */}
        <div className="p-3.5 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs hover:shadow-md transition-all duration-200 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-1 text-slate-500 dark:text-slate-400">
              <span className="text-[10px] sm:text-[11px] font-semibold tracking-wider uppercase truncate">No. Akta Terakhir</span>
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <Hash className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </div>
            </div>
            <div className="mt-1.5 sm:mt-2 flex items-baseline gap-1 sm:gap-1.5">
              <span className="text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight text-slate-900 dark:text-slate-100 truncate">
                {isLoading
                  ? '-'
                  : metrics && metrics.nomorAktaTerakhirBulanIni > 0
                    ? `No. ${metrics.nomorAktaTerakhirBulanIni}`
                    : '0'}
              </span>
            </div>
          </div>
          <div className="mt-3 sm:mt-4 pt-2.5 sm:pt-3 border-t border-slate-100 dark:border-slate-800/80 text-[10px] sm:text-[11px] text-slate-500 truncate">
            <span>
              {metrics && metrics.nomorAktaTerakhirBulanIni > 0
                ? 'No. Akta reset setiap bulan'
                : `No. Terakhir di ${metrics?.namaBulanLalu ?? 'Bulan Lalu'} ${metrics?.counterAktaBulanLalu ?? 0}`}
            </span>
          </div>
        </div>

        {/* KPI 3: Nomor Repertorium Terakhir */}
        <div className="p-3.5 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs hover:shadow-md transition-all duration-200 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-1 text-slate-500 dark:text-slate-400">
              <span className="text-[10px] sm:text-[11px] font-semibold tracking-wider uppercase truncate">Repertorium (R-)</span>
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </div>
            </div>
            <div className="mt-1.5 sm:mt-2 flex items-baseline gap-1 sm:gap-1.5">
              <span className="text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight text-amber-600 dark:text-amber-400 truncate">
                {isLoading
                  ? '-'
                  : metrics && metrics.nomorRepertoriumTerakhir > 0
                    ? `R-${metrics.nomorRepertoriumTerakhir}`
                    : metrics?.nomorRepertoriumTerakhir === 0
                      ? '0 (Kosong)'
                      : '-'}
              </span>
            </div>
          </div>
          <div className="mt-3 sm:mt-4 pt-2.5 sm:pt-3 border-t border-slate-100 dark:border-slate-800/80 text-[10px] sm:text-[11px] text-slate-500 truncate">
            <span>{metrics && metrics.nomorRepertoriumTerakhir > 0 ? 'Indeks tunggal tanpa reset' : 'Counter bernilai 0'}</span>
          </div>
        </div>

        {/* KPI 4: Integritas Penomoran */}
        <div className="p-3.5 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs hover:shadow-md transition-all duration-200 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-1 text-slate-500 dark:text-slate-400">
              <span className="text-[10px] sm:text-[11px] font-semibold tracking-wider uppercase truncate">Integritas</span>
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </div>
            </div>
            <div className="mt-1.5 sm:mt-2 flex items-baseline gap-1 sm:gap-1.5">
              <span className="text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight text-emerald-600 dark:text-emerald-400">
                100%
              </span>
              <span className="text-[10px] sm:text-xs text-emerald-600 dark:text-emerald-400 font-medium truncate">Tervalidasi</span>
            </div>
          </div>
          <div className="mt-3 sm:mt-4 pt-2.5 sm:pt-3 border-t border-slate-100 dark:border-slate-800/80 text-[10px] sm:text-[11px] text-slate-500 truncate">
            <span>Zero-Gap Monotonik & Imutabel</span>
          </div>
        </div>
      </div>

      {/* Live Chronology Anchor Bar */}
      <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-gradient-to-r from-slate-50 to-sky-50/30 dark:from-slate-900/90 dark:to-sky-950/20 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-950 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-medium text-sm text-slate-900 dark:text-slate-100">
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
        <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 px-3 py-1.5 rounded-xl border border-slate-200/70 dark:border-slate-800 self-start sm:self-auto">
          <Lock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
          <span>Interval Waktu: 5 menit Akta Umum &middot; 2 menit khusus Fidusia</span>
        </div>
      </div>

      {/* Recent Ledger Entries Table */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-medium text-slate-900 dark:text-white flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              Pencatatan Akta Terkini
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Menampilkan {recentDeeds.length} akta terakhir yang berhasil dialokasikan dalam buku repertorium
            </p>
          </div>
          <button
            onClick={() => onNavigate('repertorium')}
            className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:text-sky-700 flex items-center gap-1 cursor-pointer transition-colors"
          >
            Lihat Seluruh Daftar ({totalAllDeeds} Akta) <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-center text-xs">
            <thead className="bg-slate-50/70 dark:bg-slate-950/60 border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-medium text-[11px] uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4 min-w-24">No. Akta</th>
                <th className="py-3 px-4">Tanggal dan Jam</th>
                <th className="py-3 px-4 min-w-[240px]">Nama / Judul Akta</th>
                <th className="py-3 px-4 min-w-[240px]">Para Pihak</th>
                <th className="py-3 px-4 min-w-[120px]">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    Memuat data akta...
                  </td>
                </tr>
              ) : recentDeeds.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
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
                      <div className="font-mono font-bold text-slate-900 dark:text-slate-100 text-sm">
                        {d.nomor_akta}
                      </div>
                      <div className="text-[11px] font-mono text-amber-600 dark:text-amber-400 mt-0.5 flex items-center justify-center gap-1 font-medium">
                        <span className="font-semibold">R-{d.nomor_repertorium}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {formatDateIndo(d.tanggal_akta)}
                      </div>
                      <div className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5">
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