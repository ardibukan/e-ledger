import React, { useState, useEffect, useCallback } from 'react';
import {
  FileText,
  BookOpen,
  Clock,
  FilePlus,
  Layers,
  Lock,
  Hash,
  RefreshCw,
  TrendingUp,
  TrendingDown,
  Search,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ShieldAlert,
  Eye,
  Calendar,
  Loader2,
  ArrowUpRight,
  PieChart,
} from 'lucide-react';
import {
  DashboardSummary,
  fetchDashboardSummary,
  LedgerMetrics
} from '../../services/repertoriumService';
import { fetchPaginatedDeeds } from '../../services/aktaService';
import { Akta } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { formatDateIndo, formatDateTimeWIB } from '../../utils/dateFormatter';
import { Button } from '../../components/ui/Button';
import { formatParaPihakMultilist } from '../../utils/spellNumber';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { DateRangeFilterInput } from '../../components/ui/DateRangeFilter';
import {
  DASHBOARD_GROUP_LABELS,
  ensureDictionarySynced,
  getEffectiveDashboardGroup
} from '../../services/dictionaryService';
import { DashboardGroup } from '../../types/deedCat';
import { Modal } from '../../components/ui/Modal';
import { DeedTrendChart } from './DeedTrendChart';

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

  const [dashboardSummary, setDashboardSummary] = useState<DashboardSummary | null>(null);

  // Quick Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [searchResults, setSearchResults] = useState<Akta[]>([]);
  const [searchTotalCount, setSearchTotalCount] = useState(0);
  const [searchPage, setSearchPage] = useState(1);
  const [searchPageSize, setSearchPageSize] = useState(10);
  const [searchTotalPages, setSearchTotalPages] = useState(1);
  const [isSearching, setIsSearching] = useState(false);
  const [detailAkta, setDetailAkta] = useState<Akta | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setSearchPage(1);
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const hasActiveFilter =
    debouncedSearch.trim() !== '' ||
    categoryFilter !== 'ALL' ||
    Boolean(startDate) ||
    Boolean(endDate);

  const loadQuickSearchResults = useCallback(async () => {
    if (!hasActiveFilter) {
      setSearchResults([]);
      setSearchTotalCount(0);
      setSearchTotalPages(1);
      setIsSearching(false);
      return;
    }

    const isGroupFilter = categoryFilter.startsWith('GROUP:');
    const targetGroup = isGroupFilter
      ? (categoryFilter.replace('GROUP:', '') as DashboardGroup)
      : undefined;

    setIsSearching(true);

    try {
      const result = await fetchPaginatedDeeds({
        page: searchPage,
        pageSize: searchPageSize,
        searchQuery: debouncedSearch,
        dashboardGroup: targetGroup,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        userRole: activeRole
      });

      setSearchResults(result.data);
      setSearchTotalCount(result.totalCount);
      setSearchTotalPages(result.totalPages);
    } catch (error) {
      console.error('Gagal mencari data akta:', error);
      setSearchResults([]);
      setSearchTotalCount(0);
      setSearchTotalPages(1);
    } finally {
      setIsSearching(false);
    }
  }, [
    hasActiveFilter,
    searchPage,
    searchPageSize,
    debouncedSearch,
    categoryFilter,
    startDate,
    endDate,
    activeRole
  ]);

  useEffect(() => {
    loadQuickSearchResults();
  }, [loadQuickSearchResults]);

  const displayedDeeds = hasActiveFilter
    ? searchResults
    : recentDeeds;

  const getSearchPageNumbers = () => {
    const pages: (number | string)[] = [];
    const delta = 1;
    pages.push(1);
    const start = Math.max(2, searchPage - delta);
    const end = Math.min(searchTotalPages - 1, searchPage + delta);
    if (start > 2) pages.push('...');
    for (let i = start; i <= end; i++) {
      pages.push(i);
    }
    if (end < searchTotalPages - 1) pages.push('...');
    if (searchTotalPages > 1) pages.push(searchTotalPages);
    return pages;
  };

  const resetQuickFilters = () => {
    setSearchQuery('');
    setDebouncedSearch('');
    setCategoryFilter('ALL');
    setStartDate('');
    setEndDate('');
    setSearchPage(1);
  };

  const requestDashboardData = useCallback(async () => {
    const [summary, recent] = await Promise.all([
      fetchDashboardSummary(),
      fetchPaginatedDeeds({ page: 1, pageSize: 6, userRole: activeRole })
    ]);
    return { summary, recent: recent.data };
  }, [activeRole]);

  const applyDashboardData = useCallback(({ summary, recent }: Awaited<ReturnType<typeof requestDashboardData>>) => {
    setDashboardSummary(summary);
    setMetrics(summary.metrics);
    setTotalAllDeeds(summary.totalCount);
    setRecentDeeds(recent);
  }, []);

  const loadData = useCallback(async (showRefreshingSpinner = false) => {
    if (showRefreshingSpinner) setIsRefreshing(true);
    try {
      applyDashboardData(await requestDashboardData());
    } catch (err) {
      console.error('Gagal memuat data dashboard:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [applyDashboardData, requestDashboardData]);

  useEffect(() => {
    let cancelled = false;
    requestDashboardData()
      .then(data => {
        if (!cancelled) applyDashboardData(data);
      })
      .catch(error => {
        console.error('Gagal memuat data dashboard:', error);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [applyDashboardData, requestDashboardData]);

  const growthStats = React.useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const elapsedDays = now.getDate();

    const countByDate = (targetYear: number, targetMonth: number, maxDay: number) =>
      (dashboardSummary?.dailyCounts ?? []).reduce((total, item) => {
        const date = new Date(`${item.date}T00:00:00`);
        return date.getFullYear() === targetYear &&
          date.getMonth() === targetMonth &&
          date.getDate() <= maxDay
          ? total + item.count
          : total;
      }, 0);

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
  }, [dashboardSummary]);

  const growthPercentage = growthStats.percentage;

  // Sinkronisasi Dictionary untuk memastikan label kategori terbaru tersedia
  const [isDictReady, setIsDictReady] = useState(false);
  useEffect(() => {
    ensureDictionarySynced().finally(() => setIsDictReady(true));
  }, []);

  const categoryStats = React.useMemo(() => {
    const summary = dashboardSummary;
    if (!summary) {
      return { topSubCategory: null, topCategory: null, isAllTimeFallback: false };
    }

    const currentTotal = summary.categoryCountsThisMonth.reduce((sum, item) => sum + item.count, 0);
    const isAllTimeFallback = currentTotal === 0 && summary.totalCount > 0;
    const targetCategories = isAllTimeFallback
      ? summary.categoryCountsAllTime
      : summary.categoryCountsThisMonth;
    const targetTotal = targetCategories.reduce((sum, item) => sum + item.count, 0);
    if (targetTotal === 0) {
      return { topSubCategory: null, topCategory: null, isAllTimeFallback: false };
    }

    const groupCounts: Record<string, number> = {};
    const subCategoryCounts: Record<string, number> = {};

    targetCategories.forEach((category) => {
      const subName = (category.jenis_akta || 'Lainnya / Umum').trim();
      const group = category.dashboard_group ||
        getEffectiveDashboardGroup({ jenis_akta: subName }) ||
        'OTHER';

      groupCounts[group] = (groupCounts[group] || 0) + category.count;
      subCategoryCounts[subName] = (subCategoryCounts[subName] || 0) + category.count;
    });

    // Sort main category groups
    const [topCode, topGroupCount] = Object.entries(groupCounts)
      .sort((a, b) => b[1] - a[1])[0];
    const topGroupLabel =
      topCode === 'OTHER'
        ? 'Lainnya / Umum'
        : DASHBOARD_GROUP_LABELS[topCode as DashboardGroup] ?? topCode;

    // Sort sub-categories (jenis_akta)
    const [topSubName, topSubCount] = Object.entries(subCategoryCounts).sort((a, b) => b[1] - a[1])[0];

    return {
      isAllTimeFallback,
      topSubCategory: {
        name: topSubName,
        count: topSubCount,
        percentage: Number(((topSubCount / targetTotal) * 100).toFixed(1)),
      },
      topCategory: {
        code: topCode,
        groupName: topGroupLabel,
        count: topGroupCount,
        percentage: Number(((topGroupCount / targetTotal) * 100).toFixed(1)),
      },
    };
  }, [dashboardSummary, isDictReady]);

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
            <span>{metrics && metrics.nomorRepertoriumTerakhir > 0 ? 'No. Urut Indeks Terakhir' : 'Counter bernilai 0'}</span>
          </div>
        </div>

        {/* KPI 5: Integritas Penomoran */}
        {/* <div className="p-3.5 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs hover:shadow-md transition-all duration-200 flex flex-col justify-between">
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
        </div> */}

        {/* KPI 4: Akta & Kategori Dominan */}
        <div className="p-3.5 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs hover:shadow-md transition-all duration-200 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-1 text-slate-500 dark:text-slate-400">
              <span className="text-[10px] sm:text-[11px] font-semibold tracking-wider uppercase truncate">
                Akta Dominan
              </span>
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
                <PieChart className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </div>
            </div>

            {/* Utama: Sub-Kategori Terbanyak & Persentase */}
            <div className="mt-1.5 sm:mt-2">
              <div
                className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate"
                title={categoryStats.topSubCategory?.name}
              >
                {isLoading ? '-' : categoryStats.topSubCategory?.name ?? 'Belum ada data'}
              </div>
              <div className="mt-0.5 flex items-baseline gap-1.5">
                <span className="text-xl sm:text-2xl font-extrabold tabular-nums tracking-tight text-violet-600 dark:text-violet-400">
                  {isLoading ? '-' : `${categoryStats.topSubCategory?.percentage ?? 0}%`}
                </span>
                <span className="text-[11px] sm:text-xs text-slate-400 font-medium truncate">
                  ({categoryStats.topSubCategory?.count ?? 0} akta)
                </span>
              </div>
            </div>
          </div>

          {/* Footer: Ruang maksimal 2 baris */}
          <div className="mt-2 sm:mt-2.5 pt-2 sm:pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-[10px] sm:text-[11px] leading-snug text-slate-500 line-clamp-2">
            {categoryStats.topCategory ? (
              <span
                title={`${categoryStats.topCategory.groupName} (${categoryStats.topCategory.percentage}%)`}
              >
                <span className="font-medium text-slate-600 dark:text-slate-300 truncate">
                  {categoryStats.topCategory.groupName}
                </span>
                <span className="px-1.5 py-0.5 rounded-md bg-violet-50 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300 font-mono tabular-nums font-semibold text-[10px] sm:text-[11px] shrink-0">
                  {categoryStats.topCategory.percentage}%
                </span>
                {categoryStats.isAllTimeFallback ? ' Semua Periode' : ''}
              </span>
            ) : (
              <span>Belum ada data kategori</span>
            )}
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
              {/* <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-900/60 text-sky-800 dark:text-sky-300 font-semibold">
                BR-06
              </span> */}
            </div>
            <div className="font-mono text-[14px] text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
              {metrics?.waktuAktaTerakhir ? formatDateTimeWIB(metrics.waktuAktaTerakhir) : 'Belum ada data akta committed (Kosong)'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 px-3 py-1.5 rounded-xl border border-slate-200/70 dark:border-slate-800 self-start sm:self-auto">
          <Lock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
          <span>Interval Waktu: 5 menit Akta Umum &middot; 2 menit khusus Fidusia</span>
        </div>
      </div>

      {/* Diagram Garis Tren Pembuatan Akta */}
      <DeedTrendChart
        dailyCounts={dashboardSummary?.dailyCounts ?? []}
        isLoading={isLoading}
      />

      {/* Pencarian Cepat & Recent Deeds Section */}
      <div className="space-y-4">
        {/* Filter Toolbar (Sama seperti RepertoriumPage, tanpa Status Filter) */}
        <div className="p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2 pb-1">
            <div className="flex items-center gap-2">
              <Search className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-lg sm:text-xl font-medium text-slate-900 dark:text-white flex items-center gap-2">
                Pencarian Cepat Akta Notaris
              </h2>
            </div>

            {activeRole === 'ADMIN' && (
              <span className="text-[11px] text-amber-700 dark:text-amber-300 font-medium flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                Para Pihak Disamarkan (BR-16)
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-8">
              <Input
                placeholder="Cari nomor akta, repertorium, judul, atau para pihak..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                leftIcon={<Search className="w-4 h-4" />}
                rightElement={
                  searchQuery ? (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                      title="Hapus pencarian"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  ) : undefined
                }
              />
            </div>

            <div className="lg:col-span-4">
              <Select className="text-xs"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setSearchPage(1);
                }}
                options={[
                  { value: 'ALL', label: 'Semua Kategori Akta' },
                  ...(Object.entries(DASHBOARD_GROUP_LABELS) as [DashboardGroup, string][]).map(
                    ([code, label]) => ({
                      value: `GROUP:${code}`,
                      label,
                    })
                  ),

                ]}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs">
            <span className="text-slate-500 font-medium flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" />
              Rentang Tanggal:
            </span>

            <div className="w-72 max-w-full">
              <DateRangeFilterInput
                startDate={startDate}
                endDate={endDate}
                placeholder="Pilih Rentang Tanggal Filter"
                onChange={({ startDate: newStart, endDate: newEnd }) => {
                  setStartDate(newStart);
                  setEndDate(newEnd);
                  setSearchPage(1);
                }}
              />
            </div>

            {(searchQuery || categoryFilter !== 'ALL' || startDate || endDate) && (
              <button
                onClick={resetQuickFilters}
                className="text-xs text-rose-600 hover:text-rose-700 font-medium ml-auto cursor-pointer"
              >
                Reset Seluruh Filter
              </button>
            )}
          </div>
        </div>

        {/* Recent Ledger Entries Table */}
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
          {isSearching && displayedDeeds.length > 0 && (
            <div className="h-0.5 w-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div className="h-full bg-sky-600 animate-pulse w-full" />
            </div>
          )}
          <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-medium text-slate-900 dark:text-white flex items-center gap-2.5 leading-snug text-balance">
                <div className="p-1.5 sm:p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 shrink-0">
                  <BookOpen className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <span className="truncate">
                  {hasActiveFilter ? 'Hasil Pencarian Cepat' : 'Pencatatan Akta Terkini'}
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                {hasActiveFilter
                  ? `Ditemukan ${searchTotalCount} akta sesuai kriteria pencarian`
                  : `Menampilkan ${recentDeeds.length} akta terakhir yang berhasil dialokasikan dalam buku repertorium`}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('repertorium')}
              className="self-start sm:self-center inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-sky-200/80 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/50 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60 transition-colors cursor-pointer shrink-0"
            >
              <span>Lihat Daftar Akta</span>
              <span className="font-mono tabular-nums text-[11px] opacity-80">
                ({totalAllDeeds} Akta)
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>

          <div className="overflow-x-auto">
            {(isLoading && !hasActiveFilter) ||
              (isSearching && displayedDeeds.length === 0) ? (
              <div className="p-12 text-center text-slate-500 dark:text-slate-400 text-sm">
                <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-600" />
                {hasActiveFilter
                  ? 'Mencari akta pada buku repertorium...'
                  : 'Memuat data akta terkini...'}
              </div>
            ) : displayedDeeds.length === 0 ? (
              <div className="p-12 text-center">
                <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto mb-3 text-slate-400">
                  <Search className="w-6 h-6" />
                </div>

                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {hasActiveFilter
                    ? 'Tidak ada akta yang cocok'
                    : 'Belum ada akta yang dicatat'}
                </h3>

                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
                  {hasActiveFilter
                    ? 'Tidak ada akta yang sesuai dengan kata kunci, kategori, atau rentang tanggal yang dipilih.'
                    : 'Belum terdapat data akta dalam buku repertorium.'}
                </p>

                {hasActiveFilter && (
                  <button
                    onClick={resetQuickFilters}
                    className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Reset Seluruh Filter
                  </button>
                )}
              </div>
            ) : (
              <table className="w-full text-center text-xs">
                <thead className="bg-slate-50/70 dark:bg-slate-950/60 border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-medium text-[11px] uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-4 min-w-24">No. Akta</th>
                    <th className="py-3 px-4">Tanggal dan Jam</th>
                    <th className="py-3 px-4 min-w-[240px]">Nama / Judul Akta</th>
                    <th className="py-3 px-4 min-w-[240px]">Para Pihak</th>
                    <th className="py-3 px-4 min-w-[120px]">Status</th>
                    <th className="py-3 px-4 text-center">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {displayedDeeds.map(d => (
                    <tr
                      key={d.id}
                      className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors cursor-default"
                    >
                      <td className="py-3.5 px-4 tabular-nums text-center">
                        <div className="font-mono font-bold text-slate-900 dark:text-slate-100 text-sm">
                          {d.nomor_akta}
                        </div>
                        <div className="text-[11px] font-mono text-amber-600 dark:text-amber-400 mt-0.5">
                          R-{d.nomor_repertorium}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {formatDateIndo(d.tanggal_akta)}
                        </div>
                        <div className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                          {d.jam_akta || '09:00'} WIB
                        </div>
                      </td>

                      <td className="py-3 px-4  text-slate-900 dark:text-slate-100">
                        <div className="flex flex-col font-semibold items-center justify-center gap-0.5">
                          {d.nama_akta}
                        </div>
                        {/* Baris 3: Jenis Akta */}
                        {(() => {
                          const groupCode = getEffectiveDashboardGroup(d);
                          const groupLabel =
                            groupCode !== 'OTHER' ? DASHBOARD_GROUP_LABELS[groupCode] : null;
                          const isLegacyGroupOnly =
                            groupLabel && groupLabel.toLowerCase() === d.jenis_akta.toLowerCase();

                          return (
                            <div className="flex flex-col items-center justify-center gap-1 mt-0.5">
                              {groupLabel && !isLegacyGroupOnly && (
                                <span className="text-[9px] font-medium px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                                  {groupLabel}
                                </span>
                              )}
                            </div>
                          );
                        })()}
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

                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <button
                          onClick={() => setDetailAkta(d)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          title="Lihat Detail Lengkap"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {hasActiveFilter && (
              <div className="px-4 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
                {/* Left: Record Range & Per Page */}
                <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-400">
                  <span>
                    {searchTotalCount === 0 ? (
                      'Tidak ada akta ditemukan'
                    ) : (
                      <>
                        Menampilkan{' '}
                        <strong className="text-slate-900 dark:text-slate-100">
                          {(searchPage - 1) * searchPageSize + 1}
                        </strong>
                        {' - '}
                        <strong className="text-slate-900 dark:text-slate-100">
                          {Math.min(searchPage * searchPageSize, searchTotalCount)}
                        </strong>
                        {' dari '}
                        <strong className="text-slate-900 dark:text-slate-100">
                          {searchTotalCount}
                        </strong>
                        {' akta'}
                      </>
                    )}
                  </span>

                  <div className="flex items-center gap-1.5 pl-2 sm:border-l sm:border-slate-200 dark:sm:border-slate-800">
                    <span className="text-slate-500">Per halaman:</span>
                    <select
                      value={searchPageSize}
                      onChange={(e) => {
                        setSearchPageSize(Number(e.target.value));
                        setSearchPage(1);
                      }}
                      className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-200 font-medium focus:outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer"
                    >
                      <option value={10}>10</option>
                      <option value={20}>20</option>
                      <option value={50}>50</option>
                      <option value={100}>100</option>
                    </select>
                  </div>
                </div>

                {/* Right: Page Navigation */}
                {searchTotalPages > 1 && (
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setSearchPage(1)}
                      disabled={searchPage === 1 || isSearching}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                      title="Halaman Pertama"
                    >
                      <ChevronsLeft className="w-4 h-4" />
                    </button>

                    <button
                      onClick={() => setSearchPage(p => Math.max(1, p - 1))}
                      disabled={searchPage === 1 || isSearching}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                      title="Halaman Sebelumnya"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    <div className="flex items-center gap-1 mx-1">
                      {getSearchPageNumbers().map((pNum, idx) => {
                        if (pNum === '...') {
                          return (
                            <span
                              key={`dots-${idx}`}
                              className="px-1.5 text-slate-400 dark:text-slate-500 font-mono"
                            >
                              ...
                            </span>
                          );
                        }

                        const isCurrent = pNum === searchPage;

                        return (
                          <button
                            key={`page-${pNum}`}
                            onClick={() => setSearchPage(Number(pNum))}
                            disabled={isSearching}
                            className={`min-w-7 h-7 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${isCurrent
                              ? 'bg-sky-600 text-white shadow-xs'
                              : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                          >
                            {pNum}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      onClick={() => setSearchPage(p => Math.min(searchTotalPages, p + 1))}
                      disabled={searchPage === searchTotalPages || isSearching}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                      title="Halaman Selanjutnya"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>

                    <button
                      onClick={() => setSearchPage(searchTotalPages)}
                      disabled={searchPage === searchTotalPages || isSearching}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                      title="Halaman Terakhir"
                    >
                      <ChevronsRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Detail Akta Modal */}
      {
        detailAkta && (
          <Modal
            isOpen={Boolean(detailAkta)}
            onClose={() => setDetailAkta(null)}
            title={`Detail Akta No. ${detailAkta.nomor_akta} / R-${detailAkta.nomor_repertorium}`}
            maxWidth="lg"
          >
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 p-4 bg-slate-50 dark:bg-slate-950/60 rounded-xl border border-slate-200/80 dark:border-slate-800">
                <div>
                  <span className="text-[10px] text-slate-500 uppercase font-bold">Nomor Repertorium:</span>
                  <p className="font-mono font-extrabold text-emerald-600 text-base mt-0.5">R-{detailAkta.nomor_repertorium}</p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 uppercase font-bold">Nomor Akta Bulanan:</span>
                  <p className="font-mono font-extrabold text-slate-900 dark:text-slate-100 text-base mt-0.5">No. {detailAkta.nomor_akta}</p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 uppercase font-bold">Tanggal Akta:</span>
                  <p className="font-mono font-semibold text-slate-800 dark:text-slate-200 mt-0.5">{formatDateIndo(detailAkta.tanggal_akta)}</p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 uppercase font-bold">Jam Akta (WIB):</span>
                  <p className="font-mono font-semibold text-slate-800 dark:text-slate-200 mt-0.5">{detailAkta.jam_akta} WIB</p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 uppercase font-bold">Status Record:</span>
                  <p className="font-bold mt-0.5">{detailAkta.status}</p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 uppercase font-bold">Bentuk Dokumen:</span>
                  <p className="font-semibold mt-0.5">{detailAkta.bentuk_dokumen}</p>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-slate-500 font-semibold">Nama / Judul Akta:</span>
                <p className="p-3 rounded-xl bg-slate-100/70 dark:bg-slate-800/60 font-semibold text-slate-900 dark:text-slate-100">{detailAkta.nama_akta}</p>
              </div>

              <div className="space-y-1.5">
                <span className="text-slate-500 font-semibold">Para Pihak:</span>
                <p className="p-3 rounded-xl bg-slate-100/70 dark:bg-slate-800/60 leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-line font-mono">{detailAkta.para_pihak}</p>
              </div>

              {detailAkta.alasan_pembatalan && (
                <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl space-y-1 text-rose-950 dark:text-rose-200">
                  <span className="font-bold">Alasan Pembatalan Resmi:</span>
                  <p className="leading-relaxed">{detailAkta.alasan_pembatalan}</p>
                  <p className="text-[10px] text-rose-700 dark:text-rose-400 mt-1">
                    Dibatalkan oleh: {detailAkta.cancelled_by_name || 'Notaris'}
                  </p>
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <Button size="sm" variant="outline" onClick={() => setDetailAkta(null)}>
                  Tutup
                </Button>
              </div>
            </div>
          </Modal>
        )
      }
    </div >
  );
};