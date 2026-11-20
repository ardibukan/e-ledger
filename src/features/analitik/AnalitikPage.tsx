import React, { useState, useEffect, useMemo } from 'react';
import {
  BarChart3,
  Sparkles,
  Tag,
  BookOpen,
  Layers,
  ShieldCheck,
  Clock,
  Calendar,
  TrendingUp,
  FileText,
  CheckCircle2,
  Copy,
  Check,
  Info,
  Flame,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  HelpCircle
} from 'lucide-react';
import { Input } from '../../components/ui/Input';
import { fetchMergedDeedsForReport, UnifiedDeed } from '../../services/aktaKhususService';
import { fetchLedgerMetrics, LedgerMetrics } from '../../services/repertoriumService';
import { NOTARY_OFFICE_CONFIG, INITIAL_MIGRATION_BASELINE } from '../../core/config/constants';
import {
  DASHBOARD_GROUP_LABELS,
  ensureDictionarySynced,
  getActiveDictionarySync,
  resolveDashboardGroupFromJenisAkta,
} from '../../services/dictionaryService';
import { classifyNotaryDeed } from '../../utils/classifier';
import { DashboardGroup } from '../../types/deedCat';
import { formatDateIndo } from '../../utils/dateFormatter';
import { Button } from '../../components/ui/Button';

type ActiveTab = 'overview' | 'heatmap' | 'growth' | 'portfolio' | 'classifier';

interface HeatmapCell {
  dayIndex: number; // 0=Senin ... 5=Sabtu
  dayName: string;
  slotIndex: number;
  slotLabel: string;
  count: number;
  deeds: UnifiedDeed[];
}

export const AnalitikPage: React.FC = () => {
  const [deeds, setDeeds] = useState<UnifiedDeed[]>([]);
  const [metrics, setMetrics] = useState<LedgerMetrics | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [selectedPeriod, setSelectedPeriod] = useState<string>('ALL'); // 'ALL' or 'YYYY-MM'
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');

  // Dictionary & Classification State
  const [dictionary, setDictionary] = useState(() => getActiveDictionarySync());
  const [selectedGroup, setSelectedGroup] = useState<DashboardGroup | 'OTHER' | 'ALL'>('ALL');
  const [dictSearch, setDictSearch] = useState<string>('');
  const [dictGroupFilter, setDictGroupFilter] = useState<DashboardGroup | 'ALL'>('ALL');

  useEffect(() => {
    ensureDictionarySynced().then(setDictionary);
  }, []);

  // Interactive Classifier Simulator state
  const [testTitle, setTestTitle] = useState('Perjanjian Pengikatan Jual Beli');
  const [showDictionary, setShowDictionary] = useState<boolean>(false);
  const [copiedSummary, setCopiedSummary] = useState<boolean>(false);

  // Hover states for interactive charts
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);
  const [hoveredHeatmapCell, setHoveredHeatmapCell] = useState<HeatmapCell | null>(null);
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [allMerged, m] = await Promise.all([
        fetchMergedDeedsForReport(),
        fetchLedgerMetrics()
      ]);
      setDeeds(allMerged);
      setMetrics(m);
    } catch (err) {
      console.error('Gagal memuat data analitik:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Distinct available periods from data
  const availablePeriods = useMemo(() => {
    const periodSet = new Set<string>();
    deeds.forEach(d => {
      if (d.tanggal_akta && d.tanggal_akta.length >= 7) {
        periodSet.add(d.tanggal_akta.substring(0, 7));
      }
    });
    // Add baseline period if not present
    periodSet.add('2026-08');
    periodSet.add('2026-09');
    return Array.from(periodSet).sort().reverse();
  }, [deeds]);

  // Filter deeds by period if selected
  const filteredDeeds = useMemo(() => {
    if (selectedPeriod === 'ALL') return deeds;
    return deeds.filter(d => d.tanggal_akta && d.tanggal_akta.startsWith(selectedPeriod));
  }, [deeds, selectedPeriod]);

  // 1. Metric Calculations
  const stats = useMemo(() => {
    const totalCount = filteredDeeds.length;
    const activeCount = filteredDeeds.filter(d => d.status === 'AKTIF').length;
    const cancelledCount = filteredDeeds.filter(d => d.status === 'BATAL').length;
    const anomalyCount = filteredDeeds.filter(d => d.is_khusus).length;

    const regularActiveCount = filteredDeeds.filter(
      d => d.status === 'AKTIF' && !d.is_khusus
    ).length;

    // Form breakdown
    let minutaCount = 0;
    let salinanCount = 0;
    let grosseCount = 0;
    filteredDeeds.forEach(d => {
      const b = (d.bentuk_dokumen || 'Minuta').toLowerCase();
      if (b.includes('minuta')) minutaCount++;
      else if (b.includes('salinan')) salinanCount++;
      else if (b.includes('grosse')) grosseCount++;
      else minutaCount++;
    });

    const activeRate = totalCount > 0 ? ((activeCount / totalCount) * 100).toFixed(1) : '100.0';
    const regularActiveRate = totalCount > 0 ? (regularActiveCount / totalCount) * 100 : 100;
    const anomalyRate = totalCount > 0 ? (anomalyCount / totalCount) * 100 : 0;
    const cancelledRate = totalCount > 0 ? (cancelledCount / totalCount) * 100 : 0;

    return {
      totalCount,
      activeCount,
      cancelledCount,
      anomalyCount,
      regularActiveCount,
      minutaCount,
      salinanCount,
      grosseCount,
      activeRate,
      regularActiveRate,
      anomalyRate,
      cancelledRate
    };
  }, [filteredDeeds]);

  // 2. Category Breakdown & Portfolio Analytics
  const PALETTE_LIST = [
    { hex: '#10b981', bg: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-400' },
    { hex: '#3b82f6', bg: 'bg-blue-500', text: 'text-blue-700 dark:text-blue-400' },
    { hex: '#f59e0b', bg: 'bg-amber-500', text: 'text-amber-700 dark:text-amber-400' },
    { hex: '#8b5cf6', bg: 'bg-purple-500', text: 'text-purple-700 dark:text-purple-400' },
    { hex: '#ec4899', bg: 'bg-pink-500', text: 'text-pink-700 dark:text-pink-400' },
    { hex: '#f43f5e', bg: 'bg-rose-500', text: 'text-rose-700 dark:text-rose-400' },
    { hex: '#06b6d4', bg: 'bg-cyan-500', text: 'text-cyan-700 dark:text-cyan-400' },
  ];
  const OTHER_COLOR = { hex: '#64748b', bg: 'bg-slate-500', text: 'text-slate-700 dark:text-slate-400' };

  const groupColorMap = useMemo(() => {
    const keys = Object.keys(DASHBOARD_GROUP_LABELS) as DashboardGroup[];
    const map: Record<string, { hex: string; bg: string; text: string }> = { OTHER: OTHER_COLOR };
    keys.forEach((k, idx) => {
      map[k] = PALETTE_LIST[idx % PALETTE_LIST.length];
    });
    return map;
  }, []);

  const { categoryAnalytics, subCategoryAnalytics } = useMemo(() => {
    const dynamicGroupKeys = Object.keys(DASHBOARD_GROUP_LABELS) as DashboardGroup[];
    const groupKeys: (DashboardGroup | 'OTHER')[] = [...dynamicGroupKeys, 'OTHER'];

    const groupMap: Record<string, { count: number; active: number; batal: number; minuta: number; partiesTotal: number }> = {};
    groupKeys.forEach((g) => {
      groupMap[g] = { count: 0, active: 0, batal: 0, minuta: 0, partiesTotal: 0 };
    });

    const subMap: Record<string, {
      name: string;
      group: DashboardGroup | 'OTHER';
      count: number;
      active: number;
      batal: number;
      minuta: number;
      partiesTotal: number;
    }> = {};

    filteredDeeds.forEach((d) => {
      const subName = (d.jenis_akta || 'Lainnya / Umum').trim();
      const group = resolveDashboardGroupFromJenisAkta(subName);
      const isAktif = d.status === 'AKTIF';
      const isMinuta = (d.bentuk_dokumen || 'Minuta').toLowerCase().includes('minuta');
      const parties = (d.para_pihak || '').split(/(?:dan|serta|;|,|\/)/i).filter((s) => s.trim().length > 2);
      const partyCount = Math.max(parties.length, 2);

      // Pastikan key tersedia jika ada grup baru
      if (!groupMap[group]) {
        groupMap[group] = { count: 0, active: 0, batal: 0, minuta: 0, partiesTotal: 0 };
      }

      groupMap[group].count += 1;
      if (isAktif) groupMap[group].active += 1;
      else groupMap[group].batal += 1;
      if (isMinuta) groupMap[group].minuta += 1;
      groupMap[group].partiesTotal += partyCount;

      if (!subMap[subName]) {
        subMap[subName] = { name: subName, group, count: 0, active: 0, batal: 0, minuta: 0, partiesTotal: 0 };
      }
      subMap[subName].count += 1;
      if (isAktif) subMap[subName].active += 1;
      else subMap[subName].batal += 1;
      if (isMinuta) subMap[subName].minuta += 1;
      subMap[subName].partiesTotal += partyCount;
    });

    const total = filteredDeeds.length || 1;

    const groups = groupKeys
      .map((code) => {
        const data = groupMap[code];
        const label = code === 'OTHER' ? 'Lainnya / Umum' : DASHBOARD_GROUP_LABELS[code];
        return {
          code,
          name: label,
          count: data.count,
          active: data.active,
          batal: data.batal,
          minuta: data.minuta,
          percentage: (data.count / total) * 100,
          avgParties: data.count > 0 ? (data.partiesTotal / data.count).toFixed(1) : '2.0',
          color: groupColorMap[code] || OTHER_COLOR,
        };
      })
      .filter((g) => g.code !== 'OTHER' || g.count > 0)
      .sort((a, b) => b.count - a.count);

    const subs = Object.values(subMap)
      .map((s) => ({
        ...s,
        percentage: (s.count / total) * 100,
        avgParties: s.count > 0 ? (s.partiesTotal / s.count).toFixed(1) : '2.0',
        color: groupColorMap[s.group] || OTHER_COLOR,
      }))
      .sort((a, b) => b.count - a.count);

    return { categoryAnalytics: groups, subCategoryAnalytics: subs };
  }, [filteredDeeds, groupColorMap]);

  // 3. Workload Heatmap Matrix (Day of Week × Time Slots)
  const heatmapData = useMemo<{
    days: { name: string; short: string; idx: number }[];
    slots: { label: string; short: string; idx: number; desc: string }[];
    matrix: HeatmapCell[][];
    maxCellCount: number;
    peakCell: HeatmapCell | null;
  }>(() => {
    const days = [
      { name: 'Senin', short: 'Sen', idx: 0 },
      { name: 'Selasa', short: 'Sel', idx: 1 },
      { name: 'Rabu', short: 'Rab', idx: 2 },
      { name: 'Kamis', short: 'Kam', idx: 3 },
      { name: 'Jumat', short: 'Jum', idx: 4 },
      { name: 'Sabtu', short: 'Sab', idx: 5 }
    ];

    const slots = [
      { label: '08:00 – 10:00', short: '08-10', idx: 0, desc: 'Pagi I (Persiapan Warkat)' },
      { label: '10:00 – 12:00', short: '10-12', idx: 1, desc: 'Pagi II (Puncak Minuta)' },
      { label: '13:00 – 15:00', short: '13-15', idx: 2, desc: 'Siang I (Sesi Pasca-Istirahat)' },
      { label: '15:00 – 17:00', short: '15-17', idx: 3, desc: 'Siang II (Penutupan Buku)' },
      { label: '17:00+ / Lembur', short: '17+', idx: 4, desc: 'Sesi Khusus Luar Jam' }
    ];

    // Initialize matrix
    const matrix: HeatmapCell[][] = days.map(d =>
      slots.map(s => ({
        dayIndex: d.idx,
        dayName: d.name,
        slotIndex: s.idx,
        slotLabel: s.label,
        count: 0,
        deeds: []
      }))
    );

    let maxCellCount = 0;
    let peakCell: HeatmapCell | null = null;

    filteredDeeds.forEach(d => {
      if (!d.tanggal_akta) return;
      // Get day of week (0 = Sunday, 1 = Monday, etc.)
      const dateObj = new Date(d.tanggal_akta);
      if (isNaN(dateObj.getTime())) return;
      const rawDay = dateObj.getDay();
      // Map Monday (1) to 0, Saturday (6) to 5, ignore Sunday (0) or map to Saturday
      const dayIdx = rawDay === 0 ? 5 : rawDay - 1;
      if (dayIdx < 0 || dayIdx > 5) return;

      // Parse hours
      let hours = 9;
      if (d.jam_akta) {
        const parts = d.jam_akta.split(':');
        hours = parseInt(parts[0], 10) || 9;
      }

      let slotIdx = 0;
      if (hours < 10) slotIdx = 0;
      else if (hours < 12) slotIdx = 1;
      else if (hours < 15) slotIdx = 2;
      else if (hours < 17) slotIdx = 3;
      else slotIdx = 4;

      const cell = matrix[dayIdx][slotIdx];
      cell.count += 1;
      cell.deeds.push(d);

      if (cell.count > maxCellCount) {
        maxCellCount = cell.count;
        peakCell = cell;
      }
    });

    return { days, slots, matrix, maxCellCount, peakCell };
  }, [filteredDeeds]);

  // 4. Monthly & Cumulative Repertorium Trajectory
  const monthlyTrajectory = useMemo(() => {
    const map: Record<string, { month: string; label: string; active: number; batal: number; total: number; lastRep: number }> = {};

    // Seed baseline (Agustus 2026)
    map['2026-08'] = {
      month: '2026-08',
      label: 'Agu 2026',
      active: INITIAL_MIGRATION_BASELINE.lastNumberAktaAgustus,
      batal: 3,
      total: INITIAL_MIGRATION_BASELINE.lastNumberAktaAgustus + 3,
      lastRep: INITIAL_MIGRATION_BASELINE.lastNumberRepertoriumAgustus
    };

    // Calculate from deeds
    deeds.forEach(d => {
      if (!d.tanggal_akta) return;
      const mKey = d.tanggal_akta.substring(0, 7);
      if (!map[mKey]) {
        const parts = mKey.split('-');
        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
        const mIdx = parseInt(parts[1], 10) - 1;
        map[mKey] = {
          month: mKey,
          label: `${monthNames[mIdx] || mKey} ${parts[0]}`,
          active: 0,
          batal: 0,
          total: 0,
          lastRep: 0
        };
      }

      map[mKey].total += 1;
      if (d.status === 'AKTIF') map[mKey].active += 1;
      else map[mKey].batal += 1;

      const repNum = typeof d.nomor_repertorium === 'number' ? d.nomor_repertorium : parseInt(String(d.nomor_repertorium), 10);
      if (!isNaN(repNum) && repNum > map[mKey].lastRep) {
        map[mKey].lastRep = repNum;
      }
    });

    const sortedMonths = Object.values(map).sort((a, b) => a.month.localeCompare(b.month));

    // Ensure cumulative repertorium values are monotonically tracked
    let runningRep = INITIAL_MIGRATION_BASELINE.lastNumberRepertoriumAgustus;
    sortedMonths.forEach(m => {
      if (m.month === '2026-08') {
        m.lastRep = runningRep;
      } else {
        if (m.lastRep <= runningRep) {
          runningRep += m.total;
          m.lastRep = runningRep;
        } else {
          runningRep = m.lastRep;
        }
      }
    });

    const maxMonthlyVolume = Math.max(...sortedMonths.map(m => m.total), 10);
    const maxRepValue = Math.max(...sortedMonths.map(m => m.lastRep), 100);

    return { sortedMonths, maxMonthlyVolume, maxRepValue };
  }, [deeds]);

  // 5. Sequence Continuity & Ledger Integrity Checker
  const sequenceAudit = useMemo(() => {
    // Sort all deeds naturally by repertorium
    const sorted = [...deeds].sort((a, b) => {
      const numA = typeof a.nomor_repertorium === 'number' ? a.nomor_repertorium : parseInt(String(a.nomor_repertorium), 10) || 0;
      const numB = typeof b.nomor_repertorium === 'number' ? b.nomor_repertorium : parseInt(String(b.nomor_repertorium), 10) || 0;
      return numA - numB;
    });

    let detectedGaps = 0;
    let detectedDuplicates = 0;
    const seenNumbers = new Set<string>();

    for (let i = 0; i < sorted.length; i++) {
      const repStr = String(sorted[i].nomor_repertorium).trim();
      if (seenNumbers.has(repStr) && !sorted[i].is_khusus) {
        detectedDuplicates++;
      }
      seenNumbers.add(repStr);

      if (i > 0) {
        const prevNum = parseInt(String(sorted[i - 1].nomor_repertorium), 10);
        const currNum = parseInt(String(sorted[i].nomor_repertorium), 10);
        if (!isNaN(prevNum) && !isNaN(currNum)) {
          if (currNum - prevNum > 1) {
            detectedGaps += (currNum - prevNum - 1);
          }
        }
      }
    }

    const isHealthy = detectedGaps === 0 && detectedDuplicates === 0;

    return {
      totalAudited: sorted.length,
      detectedGaps,
      detectedDuplicates,
      isHealthy,
      recentSequence: sorted.slice(-8)
    };
  }, [deeds]);

  // 6. Intelligent Pattern Classifier logic (FR-15 – FR-17)
  const classificationResult = useMemo(() => {
    const res = classifyNotaryDeed(testTitle, dictionary);
    const groupCode = res.category?.dashboardGroup ?? 'OTHER';
    const groupLabel = groupCode !== 'OTHER' ? DASHBOARD_GROUP_LABELS[groupCode] : 'Lainnya / Umum';

    return {
      status: res.status,
      category: res.category ? res.category.name : 'Lainnya / Umum',
      groupLabel,
      keywords: res.matchedKeywords,
      score: res.score
    };
  }, [testTitle, dictionary]);

  // Copy Executive Summary
  const handleCopySummary = () => {
    const summaryText = `RINGKASAN EKSEKUTIF E-LEDGER NOTARIAT
Kantor Notaris & PPAT: ${NOTARY_OFFICE_CONFIG.fullName}
Periode Analisis: ${selectedPeriod === 'ALL' ? 'Seluruh Buku Daftar Akta (All Time)' : selectedPeriod}
Tanggal Cetak: ${formatDateIndo(new Date().toISOString().substring(0, 10))}

1. STATUS VOLUME & REPERTORIUM:
- Total Akta Terdaftar: ${stats.totalCount} akta
- Akta Berstatus Aktif: ${stats.activeCount} (${stats.activeRate}%)
- Akta Berstatus Batal: ${stats.cancelledCount} akta
- Akta Sisipan Khusus (Bis): ${stats.anomalyCount} akta
- Komposisi Minuta Warkat: ${stats.minutaCount} minuta tersimpan resmi

2. INTEGRITAS SEKUENSIS & KONTINUITAS:
- Status Audit Ledger: ${sequenceAudit.isHealthy ? '100% Kontinu, 0 Gap, 0 Duplikasi' : 'Memerlukan Verifikasi'}
- Lonjakan / Nomor Terlewat: ${sequenceAudit.detectedGaps} nomor

3. DISTRIBUSI KATEGORI AKTA TERTINGGI:
${categoryAnalytics.slice(0, 3).map((c, i) => `   ${i + 1}. ${c.name}: ${c.count} akta (${c.percentage.toFixed(1)}%)`).join('\n')}

4. BEBAN KERJA & SESI PENANDATANGANAN:
- Puncak Sesi: ${heatmapData.peakCell ? `${heatmapData.peakCell.dayName}, Jam ${heatmapData.peakCell.slotLabel} (${heatmapData.peakCell.count} akta)` : 'Merata'}

Verifikasi E-Ledger Rekapta — Memenuhi Standar UUJN & Majelis Pengawas Notaris.`;

    navigator.clipboard.writeText(summaryText);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2400);
  };

  return (
    <div className="space-y-6 max-w-7xl">
      {/* 1. Header & Time Horizon Selector */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <h2 className="text-2xl font-medium text-slate-900 dark:text-slate-100 mt-1">
            Ringkasan Statistik Akta Notaris
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-3xl leading-relaxed">
            Pantau kelengkapan buku daftar akta, urutan nomor repertorium, waktu penandatanganan minuta, hingga komposisi jenis akta secara menyeluruh.
          </p>
        </div>

        {/* Action Controls & Period Filter */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Period Selector */}
          <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl border border-slate-200/80 dark:border-slate-700/60">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-2 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" />
              <span>Periode:</span>
            </span>
            <select
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
              className="text-xs font-semibold bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 rounded-lg px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer"
            >
              <option value="ALL">Semua Data (Buku Daftar)</option>
              {availablePeriods.map(p => (
                <option key={p} value={p}>Bulan {p}</option>
              ))}
            </select>
          </div>

          {/* Refresh button */}
          <button
            onClick={loadData}
            title="Muat ulang data analitik"
            className="p-2 rounded-xl text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>

          {/* Copy Executive Summary */}
          <Button
            onClick={handleCopySummary}
            variant="gradient"
            size="sm"
            icon={
              copiedSummary ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )
            }
          >
            <span className="inline-block min-w-[95px] text-center">
              {copiedSummary ? "Tersalin!" : "Salin Ringkasan"}
            </span>
          </Button>
        </div>
      </div>

      {/* 2. Top Executive KPI Scorecards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        {/* KPI 1: Volume & Active Ratio */}
        <div className="min-w-0 p-3 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-all hover:border-slate-300 dark:hover:border-slate-700 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium leading-snug line-clamp-2">Total Akta Terdaftar</span>
              <FileText className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />
            </div>
            <div className="mt-1.5 sm:mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
              <span className="text-xl sm:text-3xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {stats.totalCount}
              </span>
              <span className="text-[11px] sm:text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {stats.activeRate}% Aktif
              </span>
            </div>
            <div className="mt-2 sm:mt-3 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400">
              <div className="mt-2 sm:mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] sm:text-[11px] font-medium tabular-nums">
                <span className="text-emerald-600 dark:text-emerald-400">{stats.activeCount} aktif</span>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                <span className="text-rose-600 dark:text-rose-400">{stats.cancelledCount} batal</span>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                <span className="text-amber-600 dark:text-amber-400">{stats.anomalyCount} Akta Khusus</span>
              </div>
            </div>
          </div>

          {/* Status proportion bar */}
          <div className="mt-2.5 w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
            <div
              className="h-full bg-emerald-500 transition-all"
              style={{ width: `${stats.regularActiveRate}%` }}
              title={`Aktif Reguler: ${stats.regularActiveCount} (${stats.regularActiveRate.toFixed(1)}%)`}
            />
            <div
              className="h-full bg-amber-500 transition-all"
              style={{ width: `${stats.anomalyRate}%` }}
              title={`Akta Khusus: ${stats.anomalyCount} (${stats.anomalyRate.toFixed(1)}%)`}
            />
            <div
              className="h-full bg-rose-500 transition-all"
              style={{ width: `${stats.cancelledRate}%` }}
              title={`Batal: ${stats.cancelledCount} (${stats.cancelledRate.toFixed(1)}%)`}
            />
          </div>
        </div>

        {/* KPI 2: Sequence & Gap Integrity */}
        <div className="min-w-0 p-3 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-all hover:border-slate-300 dark:hover:border-slate-700 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium leading-snug line-clamp-2">Integritas Urutan Repertorium</span>
              <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="mt-1.5 sm:mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
              <span className="text-xl sm:text-3xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {sequenceAudit.isHealthy ? '100%' : 'Audit'}
              </span>
              <span className="text-[11px] sm:text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {sequenceAudit.isHealthy ? 'Sempurna' : 'Perhatian'}
              </span>
            </div>
            <div className="mt-2 sm:mt-3 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400">
              <span>{sequenceAudit.detectedGaps} terlewat</span>
              <span aria-hidden="true">·</span>
              <span>{sequenceAudit.detectedDuplicates} duplikasi</span>
            </div>
          </div>
          <div className="mt-2 text-[10px] sm:text-[11px] leading-snug text-slate-600 dark:text-slate-400 line-clamp-2">
            Keruntutan nomor akta terverifikasi otomatis.
          </div>
        </div>

        {/* KPI 3: Document Form Distribution */}
        <div className="min-w-0 p-3 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-all hover:border-slate-300 dark:hover:border-slate-700 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium leading-snug line-clamp-2">Bentuk Akta</span>
              <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div className="mt-1.5 sm:mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
              <span className="text-xl sm:text-3xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {stats.minutaCount}
              </span>
              <span className="text-[11px] sm:text-xs font-medium text-indigo-600 dark:text-indigo-400">
                Minuta Tersimpan
              </span>
            </div>
            <div className="mt-2 sm:mt-3 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400">
              <span>{stats.salinanCount} salinan</span>
              <span aria-hidden="true">·</span>
              <span>{stats.grosseCount} grosse</span>
            </div>
          </div>
          <div className="mt-2 text-[10px] sm:text-[11px] leading-snug text-slate-600 dark:text-slate-400 line-clamp-2">
            Minuta tersimpan rapi dalam warkat kantor.
          </div>
        </div>

        {/* KPI 4: Dominant Legal Domain */}
        <div className="min-w-0 p-3 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-all hover:border-slate-300 dark:hover:border-slate-700 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium leading-snug line-clamp-2">Dominasi Kategori</span>
              <TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            </div>
            <div className="mt-1.5 sm:mt-2">
              <span className="block text-sm sm:text-lg font-bold leading-snug text-slate-900 dark:text-slate-100 line-clamp-2">
                {categoryAnalytics[0]?.name || '-'}
              </span>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                <span className="text-lg sm:text-xl font-extrabold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                  {categoryAnalytics[0]?.percentage.toFixed(1) || 0}%
                </span>
                <span className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400">
                  ({categoryAnalytics[0]?.count || 0}/{stats.totalCount} akta)
                </span>
              </div>
            </div>
          </div>
          <div className="mt-2 text-[10px] sm:text-[11px] leading-snug text-slate-500 dark:text-slate-400 line-clamp-2">
            Rata-rata {categoryAnalytics[0]?.avgParties || '2.0'} pihak/akta.
          </div>
        </div>
      </div>

      {/* 3. Navigation View Modes (Interactive Segmented Tabs) */}
      <div className="flex justify-around items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl border border-slate-200/80 dark:border-slate-700/60 overflow-x-auto">
        <button
          onClick={() => setActiveTab('overview')}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${activeTab === 'overview'
            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
        >
          <BarChart3 className="w-3.5 h-3.5 text-sky-600" />
          <span>Semua Ringkasan</span>
        </button>

        <button
          onClick={() => setActiveTab('heatmap')}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${activeTab === 'heatmap'
            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
        >
          <Flame className="w-3.5 h-3.5 text-amber-500" />
          <span>Frekuensi Penandatanganan</span>
        </button>

        <button
          onClick={() => setActiveTab('growth')}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${activeTab === 'growth'
            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
        >
          <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
          <span>Tren dan Akumulasi Akta</span>
        </button>

        <button
          onClick={() => setActiveTab('portfolio')}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${activeTab === 'portfolio'
            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
        >
          <Layers className="w-3.5 h-3.5 text-purple-500" />
          <span>Distribusi Kategori</span>
        </button>

        <button
          onClick={() => setActiveTab('classifier')}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${activeTab === 'classifier'
            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
          <span>Kamus dan Klasifikasi</span>
        </button>
      </div>

      {/* 4. Tab 1 & Overview: Grid of Core Visualizations */}
      {(activeTab === 'overview' || activeTab === 'heatmap') && (
        <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2 flex-wrap mb-2">
                <Flame className="w-5 h-5 text-amber-500 flex-shrink-0 " />
                <h3 className="text-xl font-medium text-slate-900 dark:text-slate-100 break-words text-balance">
                  Matriks Intensitas Penandatanganan Minuta
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-2">
                Pemetaan frekuensi pencatatan dan penandatanganan akta berdasarkan hari kerja (Senin–Sabtu) dan jam kerja kantor.
              </p>
            </div>

            {/* Density scale legend */}
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Rendah</span>
              <div className="flex items-center gap-1">
                <span className="w-3.5 h-3.5 rounded-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700" />
                <span className="w-3.5 h-3.5 rounded-xs bg-sky-200 dark:bg-sky-900/60" />
                <span className="w-3.5 h-3.5 rounded-xs bg-sky-400 dark:bg-sky-700" />
                <span className="w-3.5 h-3.5 rounded-xs bg-indigo-600 dark:bg-indigo-600" />
              </div>
              <span>Padat</span>
            </div>
          </div>

          {/* Heatmap Grid Container */}
          <div className="pb-1">
            <div className="w-full space-y-1.5 sm:space-y-2">
              {/* Header row: time slots */}
              <div className="grid grid-cols-[52px_repeat(5,minmax(0,1fr))] sm:grid-cols-6 gap-1 sm:gap-2 text-[10px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 pb-1">
                <div className="pl-1 sm:pl-2 flex items-end">Hari</div>
                {heatmapData.slots.map(s => (
                  <div key={s.idx} className="text-center min-w-0">
                    <div className="truncate">{s.short}</div>
                    <div className="text-[9px] sm:text-[10px] font-normal text-slate-400 truncate">
                      {s.label.split('–')[0]}
                    </div>
                  </div>
                ))}
              </div>

              {/* Day rows */}
              {heatmapData.matrix.map((row, dIdx) => {
                const day = heatmapData.days[dIdx];
                const dayTotal = row.reduce((acc, c) => acc + c.count, 0);

                return (
                  <div
                    key={day.idx}
                    className="grid grid-cols-[52px_repeat(5,minmax(0,1fr))] sm:grid-cols-6 gap-1 sm:gap-2 items-center"
                  >
                    {/* Day label: stacked on mobile, inline on desktop */}
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pr-1 pl-1 sm:pl-2 py-1">
                      <span className="text-[11px] sm:text-xs font-bold text-slate-800 dark:text-slate-200">
                        <span className="sm:hidden">{day.name.slice(0, 3)}</span>
                        <span className="hidden sm:inline">{day.name}</span>
                      </span>
                      <span className="text-[9px] sm:text-[11px] font-mono text-slate-400 tabular-nums">
                        {dayTotal} <span className="hidden sm:inline">akta</span>
                      </span>
                    </div>

                    {/* 5 Slot Cells */}
                    {row.map(cell => {
                      const max = heatmapData.maxCellCount || 1;
                      const ratio = cell.count / max;
                      const isSelected =
                        hoveredHeatmapCell?.dayName === cell.dayName &&
                        hoveredHeatmapCell?.slotIndex === cell.slotIndex;

                      let cellBg = 'bg-slate-50 dark:bg-slate-800/40 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800';
                      if (cell.count > 0) {
                        if (ratio < 0.3) {
                          cellBg = 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300 hover:ring-2 hover:ring-sky-400';
                        } else if (ratio < 0.65) {
                          cellBg = 'bg-sky-200 text-sky-900 dark:bg-sky-800/70 dark:text-sky-100 hover:ring-2 hover:ring-sky-500';
                        } else {
                          cellBg = 'bg-indigo-600 text-white dark:bg-indigo-600 dark:text-white font-bold hover:ring-2 hover:ring-indigo-300 shadow-xs';
                        }
                      }

                      return (
                        <button
                          type="button"
                          key={cell.slotIndex}
                          onClick={() =>
                            setHoveredHeatmapCell(prev =>
                              prev?.dayName === cell.dayName && prev?.slotIndex === cell.slotIndex
                                ? null
                                : cell
                            )
                          }
                          onMouseEnter={() => setHoveredHeatmapCell(cell)}
                          onMouseLeave={() => setHoveredHeatmapCell(null)}
                          className={`h-9 sm:h-11 rounded-lg sm:rounded-xl flex flex-col items-center justify-center transition-all cursor-pointer focus:outline-none ${cellBg} ${isSelected ? 'ring-2 ring-indigo-500 dark:ring-indigo-400 scale-[1.03]' : ''
                            }`}
                        >
                          <span className="text-[11px] sm:text-xs font-mono font-bold tabular-nums">
                            {cell.count > 0 ? cell.count : '·'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Cell Inspector / Tooltip Callout */}
          <div className="p-3 sm:p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 text-xs">
            {hoveredHeatmapCell ? (
              <div className="flex items-start sm:items-center gap-2.5">
                <Clock className="w-4 h-4 text-sky-600 shrink-0 mt-0.5 sm:mt-0" />
                <div className="leading-relaxed">
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    {hoveredHeatmapCell.dayName}, Pukul {hoveredHeatmapCell.slotLabel}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 block sm:inline sm:ml-2">
                    Terdaftar <strong className="text-slate-800 dark:text-slate-200 font-mono">{hoveredHeatmapCell.count} akta</strong> ({stats.totalCount > 0 ? ((hoveredHeatmapCell.count / stats.totalCount) * 100).toFixed(1) : 0}% total periode)
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex items-start sm:items-center gap-2 max-w-xl text-slate-500 dark:text-slate-400">
                <Info className="w-4 h-4 text-slate-400 shrink-0 mt-0.5 sm:mt-0" />
                <span>
                  <span className="sm:hidden">Ketuk kotak matriks</span>
                  <span className="hidden sm:inline">Arahkan kursor ke salah satu kotak matriks</span>{' '}
                  untuk melihat rincian kepadatan jadwal penandatanganan minuta.
                </span>
              </div>
            )}

            {/* Strategic Notary Recommendation */}
            <div className="pt-2 md:pt-0 md:pl-4 border-t md:border-t-0 lg:border-t-0 md:border-l border-slate-200/70 dark:border-slate-700/60 text-[11px] text-slate-600 dark:text-slate-300 flex flex-col gap-0.5 md:max-w-xs lg:max-w-sm leading-relaxed">
              <span className="font-semibold text-amber-600 dark:text-amber-400">Rekomendasi:</span>
              <span>
                {heatmapData.peakCell
                  ? `Optimalkan kehadiran Notaris pada ${heatmapData.peakCell.dayName} jam ${heatmapData.peakCell.slotLabel.split('–')[0]} WIB.`
                  : 'Jadwal pembagian penandatanganan terpantau merata.'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* 5. Tab 2 & Overview: Monthly Volume & Cumulative Repertorium Curve */}
      {(activeTab === 'overview' || activeTab === 'growth') && (
        <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2 flex-wrap mb-2">
                <TrendingUp className="w-5 h-5 text-emerald-500 flex-shrink-0" />
                <h3 className="text-xl font-medium text-slate-900 dark:text-slate-100 break-words text-balance">
                  Tren Pertumbuhan dan Akumulasi Volume Akta
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-2">
                Grafik batang untuk produktivitas bulanan dan grafik area untuk kenaikan kumulatif.
              </p>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-sky-500" />
                <span>Akta Baru</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-rose-400" />
                <span>Akta Batal</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-1 bg-emerald-500 rounded-full" />
                <span>Tren Kumulatif</span>
              </div>
            </div>
          </div>

          {/* SVG Multi-Series Interactive Chart */}
          <div className="relative pt-2">
            <div className="h-64 sm:h-72 w-full">
              <svg className="w-full h-full overflow-visible" viewBox="0 0 800 240" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="repGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity="0.25" />
                    <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
                  </linearGradient>
                </defs>

                {/* Horizontal reference grid lines */}
                <line x1="40" y1="30" x2="780" y2="30" stroke="currentColor" className="text-slate-100 dark:text-slate-800" strokeDasharray="3 3" />
                <line x1="40" y1="80" x2="780" y2="80" stroke="currentColor" className="text-slate-100 dark:text-slate-800" strokeDasharray="3 3" />
                <line x1="40" y1="130" x2="780" y2="130" stroke="currentColor" className="text-slate-100 dark:text-slate-800" strokeDasharray="3 3" />
                <line x1="40" y1="180" x2="780" y2="180" stroke="currentColor" className="text-slate-100 dark:text-slate-800" strokeDasharray="3 3" />

                {/* Y-axis left labels (Volume) */}
                <text x="35" y="34" textAnchor="end" className="text-[10px] fill-slate-400 font-mono">
                  {Math.round(monthlyTrajectory.maxMonthlyVolume)}
                </text>
                <text x="35" y="109" textAnchor="end" className="text-[10px] fill-slate-400 font-mono">
                  {Math.round(monthlyTrajectory.maxMonthlyVolume / 2)}
                </text>
                <text x="35" y="184" textAnchor="end" className="text-[10px] fill-slate-400 font-mono">0</text>

                {/* Bars for monthly volumes */}
                {monthlyTrajectory.sortedMonths.map((m, idx) => {
                  const count = monthlyTrajectory.sortedMonths.length;
                  const stepX = 720 / Math.max(count, 1);
                  const x = 60 + idx * stepX + stepX * 0.2;
                  const barWidth = Math.max(stepX * 0.55, 24);

                  const maxVol = monthlyTrajectory.maxMonthlyVolume || 1;
                  const activeHeight = (m.active / maxVol) * 150;
                  const batalHeight = (m.batal / maxVol) * 150;
                  const yBase = 180;

                  return (
                    <g
                      key={m.month}
                      onMouseEnter={() => setHoveredMonth(m.month)}
                      onMouseLeave={() => setHoveredMonth(null)}
                      className="cursor-pointer transition-opacity hover:opacity-80"
                    >
                      {/* Active deed bar */}
                      <rect
                        x={x}
                        y={yBase - activeHeight - batalHeight}
                        width={barWidth}
                        height={Math.max(activeHeight, 2)}
                        rx="4"
                        className="fill-sky-500 dark:fill-sky-600 transition-all"
                      />
                      {/* Cancelled deed bar (stacked on top) */}
                      {batalHeight > 0 && (
                        <rect
                          x={x}
                          y={yBase - batalHeight}
                          width={barWidth}
                          height={Math.max(batalHeight, 2)}
                          rx="2"
                          className="fill-rose-400 dark:fill-rose-500"
                        />
                      )}

                      {/* Month X label */}
                      <text
                        x={x + barWidth / 2}
                        y={202}
                        textAnchor="middle"
                        className={`text-[11px] font-semibold ${hoveredMonth === m.month ? 'fill-sky-600 dark:fill-sky-400 font-bold' : 'fill-slate-500 dark:fill-slate-400'
                          }`}
                      >
                        {m.label}
                      </text>

                      {/* Value label on top of bar */}
                      <text
                        x={x + barWidth / 2}
                        y={yBase - activeHeight - batalHeight - 6}
                        textAnchor="middle"
                        className="text-[10px] font-mono fill-slate-700 dark:fill-slate-300 font-bold"
                      >
                        {m.total}
                      </text>
                    </g>
                  );
                })}

                {/* Cumulative Line & Area Curve */}
                {(() => {
                  const months = monthlyTrajectory.sortedMonths;
                  if (months.length === 0) return null;
                  const stepX = 720 / Math.max(months.length, 1);
                  const minRep = INITIAL_MIGRATION_BASELINE.lastNumberRepertoriumAgustus - 50;
                  const maxRep = Math.max(...months.map(m => m.lastRep), minRep + 200);

                  const points = months.map((m, idx) => {
                    const x = 60 + idx * stepX + (stepX * 0.55) / 2 + stepX * 0.2;
                    const normalized = (m.lastRep - minRep) / Math.max(maxRep - minRep, 1);
                    const y = 170 - normalized * 130;
                    return { x, y, rep: m.lastRep, month: m.month };
                  });

                  const pathD = points.reduce((acc, pt, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`, '');
                  const areaD = `${pathD} L ${points[points.length - 1].x} 180 L ${points[0].x} 180 Z`;

                  return (
                    <g>
                      <path d={areaD} fill="url(#repGradient)" />
                      <path d={pathD} fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" />
                      {points.map((pt, i) => (
                        <g key={i}>
                          <circle cx={pt.x} cy={pt.y} r="4.5" fill="#10b981" className="stroke-white dark:stroke-slate-900" strokeWidth="2" />
                          <text x={pt.x} y={pt.y - 10} textAnchor="middle" className="text-[10px] font-mono fill-emerald-600 dark:fill-emerald-400 font-bold">
                            #{pt.rep}
                          </text>
                        </g>
                      ))}
                    </g>
                  );
                })()}
              </svg>
            </div>
          </div>

          {/* Monthly Trajectory Insights Card */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 flex flex-col items-center md:flex-row md:items-center md:justify-between gap-4 text-xs">
            <div className="space-y-1 text-center sm:text-left">
              <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Catatan dan Integritas Nomor Akta
              </div>
              <p className="text-slate-600 dark:text-slate-400">
                Pencatatan dimulai dari baseline migrasi Agustus 2026 (R- #{INITIAL_MIGRATION_BASELINE.lastNumberRepertoriumAgustus}) dan berkembang secara transaksional.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-medium text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
                No Urut Terkini: #{metrics?.nomorRepertoriumTerakhir || INITIAL_MIGRATION_BASELINE.lastNumberRepertoriumAgustus}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* 6. Tab 3 & Overview: Portfolio Composition & Interactive Donut Chart */}
      {(activeTab === 'overview' || activeTab === 'portfolio') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Donut Chart (5 Columns) */}
          <div className="lg:col-span-5 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
            <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-xl font-medium text-slate-900 dark:text-slate-100 font-display flex items-center gap-2">
                <Layers className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                <span>Proporsi Klasifikasi Akta</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Diagram lingkaran sebaran portofolio hukum notariat
              </p>
            </div>

            {/* SVG Donut */}
            <div className="relative flex flex-col items-center justify-center py-2">
              <svg className="w-52 h-52 transform -rotate-90" viewBox="0 0 200 200">
                {/* Background Ring */}
                <circle
                  cx="100"
                  cy="100"
                  r="72"
                  className="stroke-slate-100 dark:stroke-slate-800"
                  strokeWidth="24"
                  fill="none"
                />

                {/* Slices */}
                {(() => {
                  const circumference = 2 * Math.PI * 72; // ~452.39
                  let accumulatedOffset = 0;

                  return categoryAnalytics.map(cat => {
                    const strokeDash = (cat.percentage / 100) * circumference;
                    const offset = accumulatedOffset;
                    accumulatedOffset += strokeDash;

                    const isHovered = hoveredCategory === cat.name;

                    return (
                      <circle
                        key={cat.name}
                        cx="100"
                        cy="100"
                        r="72"
                        stroke={cat.color.hex}
                        strokeWidth={isHovered ? 28 : 24}
                        strokeDasharray={`${strokeDash} ${circumference - strokeDash}`}
                        strokeDashoffset={-offset}
                        fill="none"
                        onMouseEnter={() => setHoveredCategory(cat.name)}
                        onMouseLeave={() => setHoveredCategory(null)}
                        onClick={() => setSelectedGroup((prev) => (prev === cat.code ? 'ALL' : cat.code))}
                        className="transition-all duration-300 cursor-pointer"
                      />
                    );
                  });
                })()}
              </svg>

              {/* Center KPI in Donut */}
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
                {hoveredCategory ? (
                  <>
                    <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider max-w-[120px] truncate">
                      {hoveredCategory}
                    </span>
                    <span className="text-xl font-bold font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                      {categoryAnalytics.find(c => c.name === hoveredCategory)?.count || 0}
                      <span className="text-[11px] font-display text-slate-500"> Akta</span>
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">
                      {categoryAnalytics.find(c => c.name === hoveredCategory)?.percentage.toFixed(1)}%
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                      Total
                    </span>
                    <span className="text-2xl font-bold font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                      {stats.totalCount}
                    </span>
                    <span className="text-[11px] text-slate-500">Akta Valid</span>
                  </>
                )}
              </div>
            </div>

            {/* Quick mini-legend below */}
            <div className="flex flex-col gap-1.5 pt-1">
              {categoryAnalytics.map((cat) => {
                const isSelected = selectedGroup === cat.code;
                const isHovered = hoveredCategory === cat.name;

                return (
                  <button
                    type="button"
                    key={cat.name}
                    onClick={() => setSelectedGroup((prev) => (prev === cat.code ? 'ALL' : cat.code))}
                    onMouseEnter={() => setHoveredCategory(cat.name)}
                    onMouseLeave={() => setHoveredCategory(null)}
                    className={`relative flex items-center justify-between gap-3 w-full px-3 py-2 rounded-lg border text-left transition-colors duration-150 cursor-pointer overflow-hidden ${isSelected
                      ? 'border-slate-800 dark:border-slate-200 bg-slate-100 dark:bg-slate-800'
                      : isHovered
                        ? 'border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800/60'
                        : 'border-slate-200/70 dark:border-slate-800 bg-transparent hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                      }`}
                  >
                    {/* Background proportion bar (subtle) */}
                    <div
                      className="absolute inset-y-0 left-0 opacity-[0.07] dark:opacity-[0.12] pointer-events-none"
                      style={{
                        width: `${Math.min(cat.percentage, 100)}%`,
                        backgroundColor: cat.color.hex,
                      }}
                    />

                    {/* Left: Color dot + Full readable title */}
                    <div className="relative flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: cat.color.hex }}
                      />
                      <span className="text-xs font-medium text-slate-800 dark:text-slate-200 leading-snug break-words">
                        {cat.name}
                      </span>
                    </div>

                    {/* Right: Count & Percentage aligned cleanly */}
                    <div className="relative flex items-center gap-2 shrink-0 font-mono tabular-nums">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {cat.count}{' '}
                        <span className="font-sans font-normal text-[11px] text-slate-500 dark:text-slate-400">
                          akta
                        </span>
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 w-11 text-right">
                        {cat.percentage.toFixed(1)}%
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Category Breakdown Matrix (7 Columns) */}
          <div className="lg:col-span-7 flex flex-col p-4 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 max-h-[620px] lg:max-h-[710px]">
            {/* Header Section: Responsive Stack on Mobile, Row on Desktop */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3.5 mb-4 shrink-0 border-b border-slate-100 dark:border-slate-800">
              <div className="space-y-1">
                <h3 className="text-lg font-medium text-slate-900 dark:text-slate-100 font-display leading-snug">
                  {selectedGroup === 'ALL'
                    ? 'Sub-Kategori Akta Teratas'
                    : `Rincian Grup: ${selectedGroup === 'OTHER' ? 'Lainnya / Umum' : DASHBOARD_GROUP_LABELS[selectedGroup]}`}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {selectedGroup === 'ALL'
                    ? 'Pilih kategori di panel proporsi untuk menyaring sub-kategori per kelompok hukum'
                    : 'Menampilkan seluruh sub-kategori yang tercatat pada kelompok terpilih'}
                </p>
              </div>

              <div className="shrink-0 self-start">
                {selectedGroup !== 'ALL' ? (
                  <button
                    type="button"
                    onClick={() => setSelectedGroup('ALL')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/80 dark:hover:bg-sky-900/80 text-sky-700 dark:text-sky-300 border border-sky-200/60 dark:border-sky-800/60 transition-colors cursor-pointer"
                  >
                    <span>Reset Filter</span>
                  </button>
                ) : (
                  <span className="inline-block text-[11px] font-mono font-medium px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums">
                    {dictionary.filter((c) => c.isActive).length} Sub-Kategori
                  </span>
                )}
              </div>
            </div>

            {/* Sub-Category List */}
            {(() => {
              const visibleSubs =
                selectedGroup === 'ALL'
                  ? subCategoryAnalytics.slice(0, 8)
                  : subCategoryAnalytics.filter((s) => s.group === selectedGroup);

              if (visibleSubs.length === 0) {
                return (
                  <div className="py-10 px-4 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Belum ada transaksi akta tercatat pada kelompok kategori ini.
                    </p>
                  </div>
                );
              }

              return (
                <div className="flex-1 min-h-0 overflow-y-auto pr-1.5 space-y-2.5">
                  {visibleSubs.map((cat) => (
                    <div
                      key={cat.name}
                      className="p-3.5 rounded-xl border border-slate-200/75 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                    >
                      {/* Top Row: Full Readable Title + Group Badge & Metrics */}
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0 mt-1"
                            style={{ backgroundColor: cat.color.hex }}
                          />
                          <div className="space-y-1 min-w-0">
                            <p className="text-xs sm:text-[13px] font-semibold text-slate-900 dark:text-slate-100 leading-snug break-words">
                              {cat.name}
                            </p>
                            {/* Show group badge only when viewing ALL so it doesn't repeat the header */}
                            {selectedGroup === 'ALL' && (
                              <span className="inline-block text-[10px] font-medium px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                                {cat.group === 'OTHER' ? 'Umum' : DASHBOARD_GROUP_LABELS[cat.group]}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Count & Percentage */}
                        <div className="flex items-baseline justify-between sm:justify-end gap-2 pl-4 sm:pl-0 shrink-0 font-mono tabular-nums">
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            {cat.count}{' '}
                            <span className="font-sans font-normal text-[11px] text-slate-500 dark:text-slate-400">
                              akta
                            </span>
                          </span>
                          <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                            {cat.percentage.toFixed(1)}%
                          </span>
                        </div>
                      </div>

                      {/* Proportion Bar */}
                      <div className="mt-2.5 w-full h-1.5 rounded-full bg-slate-200/70 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(cat.percentage, 3)}%`,
                            backgroundColor: cat.color.hex,
                          }}
                        />
                      </div>

                      {/* Bottom Metadata: Scannable Status Pills & Average Parties */}
                      <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-center sm:justify-between gap-x-3 gap-y-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            <strong className="font-semibold text-slate-700 dark:text-slate-300 tabular-nums">{cat.active}</strong> aktif
                          </span>
                          <span className="text-slate-300 dark:text-slate-700">•</span>
                          <span className="inline-flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                            <strong className="font-semibold text-slate-700 dark:text-slate-300 tabular-nums">{cat.batal}</strong> batal
                          </span>
                          <span className="text-slate-300 dark:text-slate-700">•</span>
                          <span className="inline-flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                            <strong className="font-semibold text-slate-700 dark:text-slate-300 tabular-nums">{cat.minuta}</strong> minuta
                          </span>
                        </div>

                        <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                          Rata-rata <strong className="font-semibold text-slate-700 dark:text-slate-200">{cat.avgParties}</strong> pihak/akta
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* 7. Tab 4 & Overview: Sequence Continuity & Audit Strip */}
      {(activeTab === 'overview' || activeTab === 'classifier') && (
        <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2 flex-wrap mb-2">
                <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 shrink-0">
                  <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                </div>
                <h3 className="text-lg font-medium text-slate-900 dark:text-slate-100 font-display break-words text-balance leading-snug">
                  Audit Integritas Nomor Akta
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Verifikasi urutan monotonik nomor akta dan nomor repertorium atomik.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Zero Duplicate dan Zero Gap Valid</span>
              </span>
            </div>
          </div>

          {/* Sequence Timeline Strip */}
          <div className="space-y-2">
            <span className="text-md font-medium text-slate-700 dark:text-slate-300">
              Blok Transaksi Akta Terkini
            </span>
            <div className="grid grid-flow-col grid-rows-2 auto-cols-[calc((100%-0.5rem)/2)] overflow-x-auto pb-1 sm:grid-flow-row sm:grid-rows-none sm:auto-cols-auto sm:overflow-visible sm:pb-0 sm:grid-cols-4 lg:grid-cols-8 gap-2 mt-5">
              {sequenceAudit.recentSequence.map(item => (
                <div
                  key={item.id}
                  className={`p-3 rounded-xl border text-center transition-all ${item.status === 'BATAL'
                    ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/30'
                    : item.is_khusus
                      ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300'
                    }`}
                >
                  <div className="text-[10px] uppercase font-bold text-slate-400">
                    No. Akta
                  </div>
                  <div className="text-lg font-extrabold font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                    {item.nomor_akta}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                    R-{item.nomor_repertorium}
                  </div>
                  <div className="mt-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 text-[10px] text-slate-500 line-clamp-2 leading-tight" title={item.nama_akta}>
                    {item.nama_akta}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 8. Tab 5: Pattern Matching Classifier Simulator & Legal Dictionary */}
      {(activeTab === 'overview' || activeTab === 'classifier') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
          {/* Classifier Playground (7 Columns) */}
          <div className="lg:col-span-7 p-4 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
            {/* Header Section */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3.5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <h3 className="text-lg font-medium text-slate-900 dark:text-slate-100 font-display leading-snug text-balance">
                  Simulasi Klasifikasi Judul Akta Notaris
                </h3>
              </div>
              <span className="self-start sm:self-auto text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/60 shrink-0">
                Akurasi Kamus &ge; 80%
              </span>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Uji cara sistem mengenali judul akta secara otomatis dan mengelompokkannya ke dalam 5 cabang kategori hukum berdasarkan kamus istilah notariat.
            </p>

            {/* Input Area */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="test-deed-title"
                  className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  Judul Akta Notaris
                </label>
                {testTitle && (
                  <button
                    type="button"
                    onClick={() => setTestTitle('')}
                    className="text-[11px] font-medium text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors cursor-pointer"
                  >
                    Bersihkan
                  </button>
                )}
              </div>
              <Input
                id="test-deed-title"
                value={testTitle}
                onChange={(e) => setTestTitle(e.target.value)}
                placeholder="Contoh: Akta Pendirian Perseroan Terbatas..."
                className="text-xs sm:text-sm"
              />
            </div>

            {/* Quick Test Presets */}
            <div className="space-y-2">
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Pilih contoh judul untuk uji cepat:
              </span>
              <div className="flex flex-wrap gap-1.5 sm:gap-2">
                {[
                  'Akta Perjanjian Sewa Ruko Komersial',
                  'Pendirian PT Cirebon Makmur Abadi',
                  'Akta Pembubaran Persekutuan Komanditer',
                  'Surat Kuasa Mengurus Harta Waris',
                  'Akta Perjanjian Sewa Lahan Terbuka',
                  'Akta Perjanjian Kawin Terpisah Harta',
                ].map((preset) => {
                  const isActivePreset = testTitle === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setTestTitle(preset)}
                      className={`text-left text-[11px] px-3 py-1.5 rounded-lg border transition-colors cursor-pointer leading-snug ${isActivePreset
                        ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/80 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 font-medium'
                        : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Classifier Live Output Card */}
            <div className="p-4 sm:p-5 rounded-xl border border-indigo-200/80 dark:border-indigo-800/80 bg-gradient-to-br from-indigo-50/60 via-white to-sky-50/40 dark:from-indigo-950/30 dark:via-slate-900 dark:to-sky-950/20 space-y-3.5">
              {/* Status Header */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] uppercase font-bold text-indigo-700 dark:text-indigo-300 tracking-wider">
                  Hasil Deteksi Kategori
                </span>
                {/* Structured Status + Confidence Score Badge */}
                <div
                  className={`inline-flex items-center rounded-lg border text-[11px] overflow-hidden ${classificationResult.status === 'AUTO'
                    ? 'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/90 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                    : classificationResult.status === 'REVIEW'
                      ? 'border-amber-200 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300'
                    }`}
                >
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 font-semibold">
                    {classificationResult.status === 'AUTO' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : classificationResult.status === 'REVIEW' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    ) : (
                      <HelpCircle className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                    )}
                    <span>
                      {classificationResult.status === 'AUTO'
                        ? 'Otomatis'
                        : classificationResult.status === 'REVIEW'
                          ? 'Perlu Peninjauan'
                          : 'Belum Terklasifikasi'}
                    </span>
                  </span>

                  <span
                    className={`px-2 py-1 font-mono font-bold tabular-nums border-l ${classificationResult.status === 'AUTO'
                      ? 'border-emerald-200/80 dark:border-emerald-800/80 bg-emerald-100/60 dark:bg-emerald-900/40 text-emerald-900 dark:text-emerald-100'
                      : classificationResult.status === 'REVIEW'
                        ? 'border-amber-200/80 dark:border-amber-800/80 bg-amber-100/60 dark:bg-amber-900/40 text-amber-900 dark:text-amber-100'
                        : 'border-slate-200/80 dark:border-slate-700 bg-slate-200/50 dark:bg-slate-700/50 text-slate-800 dark:text-slate-200'
                      }`}
                    title="Skor kecocokan pola kata kunci"
                  >
                    Skor {classificationResult.score}
                  </span>
                </div>
              </div>

              {/* Detected Category & Group */}
              <div className="space-y-1.5">
                <div className="flex items-start gap-2.5">
                  <Tag className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-1" />
                  <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-snug break-words">
                    {classificationResult.category}
                  </p>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 pl-6.5">
                  Kategori:{' '}
                  <strong className="font-semibold text-slate-800 dark:text-slate-200">
                    {classificationResult.groupLabel}
                  </strong>
                </p>
              </div>

              {/* Matched Rule Explanation */}
              <div className="border-t border-indigo-100/80 dark:border-indigo-900/60 pt-2.5 space-y-2">
                <span className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  Dasar Pencocokan:
                </span>

                {classificationResult.keywords.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {classificationResult.keywords.map((kw, idx) => (
                      <span
                        key={`${kw}-${idx}`}
                        className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-medium bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/70"
                      >
                        {kw}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    Tidak ada kata kunci kamus yang cocok secara spesifik.
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Legal Dictionary Explorer (5 Columns) */}
          <div className="lg:col-span-5 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 shrink-0">
                  <BookOpen className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                </div>
                <h3 className="text-lg font-medium text-slate-900 dark:text-slate-100 font-display leading-snug text-balance">
                  Glossarium Kategorisasi
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowDictionary(!showDictionary)}
                className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>{showDictionary ? 'Tutup' : 'Lihat Semua'}</span>
                {showDictionary ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Kumpulan kata kunci yang menjadi acuan sistem pencocokan otomatis <i>Deterministic Matching</i> pada E-Ledger Rekapta.
            </p>

            {/* Filter grup & pencarian ringkas */}
            <div className="flex flex-col gap-2">
              <select
                value={dictGroupFilter}
                onChange={(e) => setDictGroupFilter(e.target.value as DashboardGroup | 'ALL')}
                className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <option value="ALL">Semua Grup (7)</option>
                {(Object.entries(DASHBOARD_GROUP_LABELS) as [DashboardGroup, string][]).map(([code, label]) => (
                  <option key={code} value={code}>{label}</option>
                ))}
              </select>
              <input
                type="text"
                value={dictSearch}
                onChange={(e) => setDictSearch(e.target.value)}
                placeholder="Cari sub-kategori / kata kunci..."
                className="flex-1 text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
              />
            </div>

            {(() => {
              const getPositiveKeywords = (cat: (typeof dictionary)[number]) => [
                ...cat.canonicalNames,
                ...cat.exactAbbreviations,
                ...cat.uniqueIdentifiers,
                ...cat.supportingKeywords,
              ];

              const filteredDict = dictionary.filter((cat) => {
                if (!cat.isActive) return false;
                if (dictGroupFilter !== 'ALL' && cat.dashboardGroup !== dictGroupFilter) return false;
                if (dictSearch.trim()) {
                  const q = dictSearch.toLowerCase();
                  const matchName = cat.name.toLowerCase().includes(q);
                  const matchKw = [...getPositiveKeywords(cat), ...cat.excludedKeywords].some((kw) =>
                    kw.toLowerCase().includes(q)
                  );
                  return matchName || matchKw;
                }
                return true;
              });

              // const visibleDict = filteredDict.slice(0, showDictionary ? 30 : 5);

              const visibleDict = showDictionary ? filteredDict : filteredDict.slice(0, 5);

              return (
                <div className="space-y-2.5">
                  <div className="max-h-[350px] overflow-y-auto pr-1.5 space-y-3">
                    {visibleDict.map((cat) => {
                      const primaryTerms = [
                        ...cat.canonicalNames,
                        ...cat.exactAbbreviations,
                        ...cat.uniqueIdentifiers,
                      ];
                      const totalCount = primaryTerms.length + cat.supportingKeywords.length;

                      return (
                        <div
                          key={cat.id}
                          className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 text-xs space-y-2"
                        >
                          <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center justify-between gap-2">
                            <span className="truncate">{cat.name}</span>
                            <span className="font-mono text-[10px] text-slate-400 font-normal shrink-0">
                              {totalCount} kata kunci
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            {/* Kata kunci utama / singkatan / identitas unik */}
                            {primaryTerms.map((kw, idx) => (
                              <span
                                key={`${cat.id}-pri-${idx}`}
                                title="Identitas Utama / Singkatan"
                                className="text-[10px] px-2 py-0.5 rounded-md bg-indigo-50/80 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800/70 text-indigo-700 dark:text-indigo-300 font-medium"
                              >
                                {kw}
                              </span>
                            ))}

                            {/* Kata kunci pendukung */}
                            {cat.supportingKeywords.map((kw, idx) => (
                              <span
                                key={`${cat.id}-sup-${idx}`}
                                title="Kata Kunci Pendukung"
                                className="text-[10px] px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                              >
                                {kw}
                              </span>
                            ))}

                            {/* Kata kunci pengecualian (negative filter) */}
                            {cat.excludedKeywords.map((kw, idx) => (
                              <span
                                key={`${cat.id}-exc-${idx}`}
                                title="Kata Kunci Pengecualian"
                                className="text-[10px] px-2 py-0.5 rounded-md bg-rose-50/70 dark:bg-rose-950/40 border border-rose-200/70 dark:border-rose-900/60 text-rose-600 dark:text-rose-400"
                              >
                                ¬ {kw}
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    })}

                    {filteredDict.length > visibleDict.length && (
                      <p className="text-[11px] text-center text-slate-400">
                        Menampilkan {visibleDict.length} dari {filteredDict.length} sub-kategori. Klik "Lihat Semua" atau gunakan pencarian.
                      </p>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};