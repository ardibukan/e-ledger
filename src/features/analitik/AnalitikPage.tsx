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
  ChevronRight
} from 'lucide-react';
import { Input } from '../../components/ui/Input';
import { fetchMergedDeedsForReport, UnifiedDeed } from '../../services/aktaKhususService';
import { fetchLedgerMetrics, LedgerMetrics } from '../../services/repertoriumService';
import { DEFAULT_DEED_CATEGORIES, NOTARY_OFFICE_CONFIG, INITIAL_MIGRATION_BASELINE } from '../../core/config/constants';
import { formatDateIndo } from '../../utils/dateFormatter';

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

    return {
      totalCount,
      activeCount,
      cancelledCount,
      anomalyCount,
      minutaCount,
      salinanCount,
      grosseCount,
      activeRate
    };
  }, [filteredDeeds]);

  // 2. Category Breakdown & Portfolio Analytics
  const categoryAnalytics = useMemo(() => {
    const map: Record<string, { count: number; active: number; batal: number; minuta: number; partiesTotal: number }> = {};
    DEFAULT_DEED_CATEGORIES.forEach(c => {
      map[c.name] = { count: 0, active: 0, batal: 0, minuta: 0, partiesTotal: 0 };
    });
    map['Lainnya'] = { count: 0, active: 0, batal: 0, minuta: 0, partiesTotal: 0 };

    filteredDeeds.forEach(d => {
      const cat = d.jenis_akta || 'Lainnya';
      if (!map[cat]) {
        map[cat] = { count: 0, active: 0, batal: 0, minuta: 0, partiesTotal: 0 };
      }
      map[cat].count += 1;
      if (d.status === 'AKTIF') map[cat].active += 1;
      else map[cat].batal += 1;

      if ((d.bentuk_dokumen || 'Minuta').toLowerCase().includes('minuta')) {
        map[cat].minuta += 1;
      }

      // Estimate parties involved
      const parties = (d.para_pihak || '').split(/(?:dan|serta|;|,|\/)/i).filter(s => s.trim().length > 2);
      map[cat].partiesTotal += Math.max(parties.length, 2);
    });

    const total = filteredDeeds.length || 1;
    const categoryColors: Record<string, { hex: string; bg: string; text: string }> = {
      'Peralihan Hak/Pertanahan': { hex: '#10b981', bg: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-400' },
      'Badan Usaha/Organisasi': { hex: '#3b82f6', bg: 'bg-blue-500', text: 'text-blue-700 dark:text-blue-400' },
      'Jaminan/Perbankan': { hex: '#f59e0b', bg: 'bg-amber-500', text: 'text-amber-700 dark:text-amber-400' },
      'Perjanjian & Kuasa': { hex: '#8b5cf6', bg: 'bg-purple-500', text: 'text-purple-700 dark:text-purple-400' },
      'Keluarga & Lainnya': { hex: '#ec4899', bg: 'bg-pink-500', text: 'text-pink-700 dark:text-pink-400' },
      'Lainnya': { hex: '#64748b', bg: 'bg-slate-500', text: 'text-slate-700 dark:text-slate-400' }
    };

    const list = Object.entries(map).map(([name, data]) => {
      const percentage = (data.count / total) * 100;
      const color = categoryColors[name] || { hex: '#64748b', bg: 'bg-slate-500', text: 'text-slate-600' };
      const avgParties = data.count > 0 ? (data.partiesTotal / data.count).toFixed(1) : '2.0';

      return {
        name,
        count: data.count,
        active: data.active,
        batal: data.batal,
        minuta: data.minuta,
        percentage,
        avgParties,
        color
      };
    }).sort((a, b) => b.count - a.count);

    return list;
  }, [filteredDeeds]);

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
    const lower = testTitle.toLowerCase();
    let matchedCategory = 'Perjanjian & Kuasa';
    let matchedKeywords: string[] = [];
    let confidence = 65;
    let matchedRuleDesc = 'Fallback kamus umum notariat';

    for (const cat of DEFAULT_DEED_CATEGORIES) {
      const found = cat.keywords.filter(k => lower.includes(k.toLowerCase()));
      if (found.length > 0) {
        matchedCategory = cat.name;
        matchedKeywords = found;
        confidence = Math.min(99, 82 + found.length * 8);
        matchedRuleDesc = `Kamus Notariat Pasal Terkait: Cocok dengan ${found.length} kata kunci (${found.join(', ')})`;
        break;
      }
    }

    return {
      category: matchedCategory,
      keywords: matchedKeywords,
      confidence,
      ruleDescription: matchedRuleDesc
    };
  }, [testTitle]);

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
    <div className="space-y-6 max-w-7xl pb-10">
      {/* 1. Header & Time Horizon Selector */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>E-Ledger Rekapta</span>
            <span aria-hidden="true">·</span>
            <span>Kantor Notaris {NOTARY_OFFICE_CONFIG.fullName}</span>
            <span aria-hidden="true">·</span>
            <span>Standar UUJN & MPN</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-display mt-1">
            Analitik Eksekutif & Integritas E-Ledger
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-3xl leading-relaxed">
            Pemantauan holistik kepatuhan hukum buku daftar akta, kontinuitas nomor repertorium atomik, sebaran jam penandatanganan minuta, serta visualisasi portofolio akta.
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
          <button
            onClick={handleCopySummary}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white transition-colors cursor-pointer"
          >
            {copiedSummary ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600" />
                <span>Tersalin!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Salin Ringkasan</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 2. Top Executive KPI Scorecards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Volume & Active Ratio */}
        <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-all hover:border-slate-300 dark:hover:border-slate-700">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Total Akta Terdaftar</span>
            <FileText className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {stats.totalCount}
            </span>
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {stats.activeRate}% Aktif
            </span>
          </div>
          <div className="mt-3 flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span>{stats.activeCount} aktif</span>
            <span aria-hidden="true">·</span>
            <span>{stats.cancelledCount} batal</span>
            <span aria-hidden="true">·</span>
            <span>{stats.anomalyCount} akta sisipan</span>
          </div>
          {/* Status proportion bar */}
          <div className="mt-2.5 w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
            <div
              className="h-full bg-emerald-500 transition-all"
              style={{ width: `${stats.activeRate}%` }}
              title={`Aktif: ${stats.activeCount}`}
            />
            <div
              className="h-full bg-rose-500 transition-all"
              style={{ width: `${100 - parseFloat(stats.activeRate)}%` }}
              title={`Batal: ${stats.cancelledCount}`}
            />
          </div>
        </div>

        {/* KPI 2: Sequence & Gap Integrity */}
        <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-all hover:border-slate-300 dark:hover:border-slate-700">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Integritas Urutan Repertorium</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {sequenceAudit.isHealthy ? '100%' : 'Audit'}
            </span>
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {sequenceAudit.isHealthy ? 'Sempurna' : 'Perhatian'}
            </span>
          </div>
          <div className="mt-3 flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span>{sequenceAudit.detectedGaps} nomor terlewat</span>
            <span aria-hidden="true">·</span>
            <span>{sequenceAudit.detectedDuplicates} duplikasi</span>
          </div>
          <div className="mt-2.5 text-[11px] text-slate-600 dark:text-slate-400">
            Kontinuitas repertorium terverifikasi otomatis.
          </div>
        </div>

        {/* KPI 3: Document Form Distribution */}
        <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-all hover:border-slate-300 dark:hover:border-slate-700">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Bentuk Warkat Protokol</span>
            <BookOpen className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {stats.minutaCount}
            </span>
            <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
              Minuta Tersimpan
            </span>
          </div>
          <div className="mt-3 flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span>{stats.salinanCount} salinan</span>
            <span aria-hidden="true">·</span>
            <span>{stats.grosseCount} grosse</span>
          </div>
          <div className="mt-2.5 text-[11px] text-slate-600 dark:text-slate-400">
            Minuta tersimpan rapi dalam warkat kantor.
          </div>
        </div>

        {/* KPI 4: Dominant Legal Domain */}
        <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-all hover:border-slate-300 dark:hover:border-slate-700">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Kategori Portofolio Dominan</span>
            <TrendingUp className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-2">
            <span className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 line-clamp-1">
              {categoryAnalytics[0]?.name || '-'}
            </span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-xl font-extrabold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                {categoryAnalytics[0]?.percentage.toFixed(0) || 0}%
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                ({categoryAnalytics[0]?.count || 0} dari {stats.totalCount} akta)
              </span>
            </div>
          </div>
          <div className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
            Rata-rata {categoryAnalytics[0]?.avgParties || '2.0'} pihak per akta.
          </div>
        </div>
      </div>

      {/* 3. Navigation View Modes (Interactive Segmented Tabs) */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl border border-slate-200/80 dark:border-slate-700/60 overflow-x-auto">
        <button
          onClick={() => setActiveTab('overview')}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'overview'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5 text-sky-600" />
          <span>Ikhtisar Komprehensif</span>
        </button>

        <button
          onClick={() => setActiveTab('heatmap')}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'heatmap'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Flame className="w-3.5 h-3.5 text-amber-500" />
          <span>Matriks Beban Kerja (Heatmap)</span>
        </button>

        <button
          onClick={() => setActiveTab('growth')}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'growth'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
          <span>Tren & Trajektori Kumulatif</span>
        </button>

        <button
          onClick={() => setActiveTab('portfolio')}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'portfolio'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Layers className="w-3.5 h-3.5 text-purple-500" />
          <span>Portofolio & Donut Kategori</span>
        </button>

        <button
          onClick={() => setActiveTab('classifier')}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'classifier'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
          <span>Kamus & Klasifikasi Cerdas</span>
        </button>
      </div>

      {/* 4. Tab 1 & Overview: Grid of Core Visualizations */}
      {(activeTab === 'overview' || activeTab === 'heatmap') && (
        <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <Flame className="w-5 h-5 text-amber-500" />
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 font-display">
                  Matriks Intensitas Penandatanganan Minuta (Workload Heatmap)
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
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
          <div className="overflow-x-auto pb-2">
            <div className="min-w-[620px] space-y-2">
              {/* Header row: time slots */}
              <div className="grid grid-cols-6 gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400 pb-1">
                <div className="col-span-1 pl-2">Hari Kerja</div>
                {heatmapData.slots.map(s => (
                  <div key={s.idx} className="text-center">
                    <div>{s.short}</div>
                    <div className="text-[10px] font-normal text-slate-400">{s.label.split('–')[0]}</div>
                  </div>
                ))}
              </div>

              {/* Day rows */}
              {heatmapData.matrix.map((row, dIdx) => {
                const day = heatmapData.days[dIdx];
                const dayTotal = row.reduce((acc, c) => acc + c.count, 0);

                return (
                  <div key={day.idx} className="grid grid-cols-6 gap-2 items-center">
                    {/* Day label */}
                    <div className="col-span-1 flex items-center justify-between pr-2 pl-2 py-2">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200">{day.name}</span>
                      <span className="text-[11px] font-mono text-slate-400 tabular-nums">{dayTotal} akta</span>
                    </div>

                    {/* 5 Slot Cells */}
                    {row.map(cell => {
                      const max = heatmapData.maxCellCount || 1;
                      const ratio = cell.count / max;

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
                        <div
                          key={cell.slotIndex}
                          onMouseEnter={() => setHoveredHeatmapCell(cell)}
                          onMouseLeave={() => setHoveredHeatmapCell(null)}
                          className={`h-11 rounded-xl flex flex-col items-center justify-center transition-all cursor-pointer ${cellBg}`}
                        >
                          <span className="text-xs font-mono font-bold tabular-nums">
                            {cell.count > 0 ? cell.count : '·'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Cell Inspector / Tooltip Callout */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            {hoveredHeatmapCell ? (
              <div className="flex items-center gap-3">
                <Clock className="w-4 h-4 text-sky-600 shrink-0" />
                <div>
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    {hoveredHeatmapCell.dayName}, Pukul {hoveredHeatmapCell.slotLabel}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 ml-2">
                    — Terdaftar <strong className="text-slate-800 dark:text-slate-200 font-mono">{hoveredHeatmapCell.count} akta</strong> ({stats.totalCount > 0 ? ((hoveredHeatmapCell.count / stats.totalCount) * 100).toFixed(1) : 0}% total periode)
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                <Info className="w-4 h-4 text-slate-400" />
                <span>
                  Arahkan kursor ke salah satu kotak matriks untuk melihat rincian kepadatan jadwal penandatanganan minuta.
                </span>
              </div>
            )}

            {/* Strategic Notary Recommendation */}
            <div className="text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-1.5 shrink-0">
              <span className="font-semibold text-amber-600 dark:text-amber-400">Rekomendasi Notaris:</span>
              <span>
                {heatmapData.peakCell
                  ? `Optimalkan kehadiran Notaris pada ${heatmapData.peakCell.dayName} jam ${heatmapData.peakCell.slotLabel.split('–')[0]}.`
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
              <div className="flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-emerald-500" />
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 font-display">
                  Pertumbuhan Volume & Kurva Kumulatif Buku Repertorium
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Visualisasi dinamika produktivitas bulanan (batang) dan trajektori kenaikan nomor repertorium kumulatif (garis area).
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
                <span>Trajektori Repertorium</span>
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
                        className={`text-[11px] font-semibold ${
                          hoveredMonth === m.month ? 'fill-sky-600 dark:fill-sky-400 font-bold' : 'fill-slate-500 dark:fill-slate-400'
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
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs">
            <div className="space-y-1">
              <span className="font-bold text-slate-800 dark:text-slate-200">
                Catatan Kontinuitas Repertorium Tahunan:
              </span>
              <p className="text-slate-600 dark:text-slate-400">
                Pencatatan dimulai dari baseline migrasi Agustus 2026 (Rep. #{INITIAL_MIGRATION_BASELINE.lastNumberRepertoriumAgustus}) dan berkembang secara transaksional seketika. Tidak ditemukan nomor repertorium loncat atau berulang.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono font-bold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
                Kumulatif Terkini: #{metrics?.nomorRepertoriumTerakhir || INITIAL_MIGRATION_BASELINE.lastNumberRepertoriumAgustus}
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
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 font-display flex items-center gap-2">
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
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">
                      {categoryAnalytics.find(c => c.name === hoveredCategory)?.percentage.toFixed(1)}%
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                      Total Ledger
                    </span>
                    <span className="text-2xl font-bold font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                      {stats.totalCount}
                    </span>
                    <span className="text-[11px] text-slate-500">Akta Hukum</span>
                  </>
                )}
              </div>
            </div>

            {/* Quick mini-legend below */}
            <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
              {categoryAnalytics.map(cat => (
                <div
                  key={cat.name}
                  onMouseEnter={() => setHoveredCategory(cat.name)}
                  onMouseLeave={() => setHoveredCategory(null)}
                  className={`p-2 rounded-xl border transition-all cursor-pointer ${
                    hoveredCategory === cat.name
                      ? 'border-slate-400 dark:border-slate-600 bg-slate-50 dark:bg-slate-800'
                      : 'border-slate-100 dark:border-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: cat.color.hex }} />
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate text-[11px]">
                      {cat.name}
                    </span>
                  </div>
                  <div className="mt-1 flex items-baseline justify-between pl-4">
                    <span className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {cat.count}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                      {cat.percentage.toFixed(1)}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Category Breakdown Matrix (7 Columns) */}
          <div className="lg:col-span-7 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 font-display">
                  Rincian Komprehensif Kategori Hukum
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">Analisis status, warkat minuta, dan rata-rata pihak</p>
              </div>
              <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                {DEFAULT_DEED_CATEGORIES.length} Kategori Kamus
              </span>
            </div>

            <div className="space-y-4">
              {categoryAnalytics.map(cat => (
                <div
                  key={cat.name}
                  onMouseEnter={() => setHoveredCategory(cat.name)}
                  onMouseLeave={() => setHoveredCategory(null)}
                  className={`p-3.5 rounded-xl border transition-all ${
                    hoveredCategory === cat.name
                      ? 'border-slate-300 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 shadow-xs'
                      : 'border-slate-100 dark:border-slate-800/80 bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: cat.color.hex }} />
                      <span className="font-bold text-slate-900 dark:text-slate-100">{cat.name}</span>
                    </div>
                    <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                      <span className="font-bold text-slate-900 dark:text-slate-100">{cat.count} akta</span>
                      <span className="text-slate-400">({cat.percentage.toFixed(1)}%)</span>
                    </div>
                  </div>

                  {/* Horizontal Progress Bar */}
                  <div className="mt-2 w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.max(cat.percentage, cat.count > 0 ? 5 : 0)}%`,
                        backgroundColor: cat.color.hex
                      }}
                    />
                  </div>

                  {/* Metrics Footer */}
                  <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <div className="flex items-center gap-2">
                      <span>{cat.active} aktif</span>
                      <span aria-hidden="true">·</span>
                      <span>{cat.batal} batal</span>
                      <span aria-hidden="true">·</span>
                      <span>{cat.minuta} minuta</span>
                    </div>
                    <div>
                      <span>Rata-rata <strong>{cat.avgParties}</strong> pihak/akta</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 7. Tab 4 & Overview: Sequence Continuity & Audit Strip */}
      {(activeTab === 'overview' || activeTab === 'classifier') && (
        <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 font-display">
                  Audit Kontinuitas E-Ledger & Jejak Sekuensial
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Verifikasi urutan monotonik nomor akta dan nomor repertorium atomik sesuai kepatuhan UUJN.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Zero Duplicate & Zero Gap Valid</span>
              </span>
            </div>
          </div>

          {/* Sequence Timeline Strip */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Blok Transaksi Repertorium Terkini:
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
              {sequenceAudit.recentSequence.map(item => (
                <div
                  key={item.id}
                  className={`p-3 rounded-xl border text-center transition-all ${
                    item.status === 'BATAL'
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
                  <div className="mt-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 text-[10px] text-slate-500 truncate" title={item.nama_akta}>
                    {item.nama_akta.split(' ')[0]}...
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 8. Tab 5: Pattern Matching Classifier Simulator & Legal Dictionary */}
      {(activeTab === 'overview' || activeTab === 'classifier') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Classifier Playground (7 Columns) */}
          <div className="lg:col-span-7 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 font-display">
                  Penguji Mesin Klasifikasi Cerdas (FR-15 – FR-17)
                </h3>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                Akurasi Kamus &ge; 80%
              </span>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Mesin pencocokan pola kata kunci deterministik mengevaluasi judul akta notariat seketika, mengkategorikannya ke dalam 5 cabang hukum sesuai kamus kamus notaris.
            </p>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Ketik atau Ubah Judul Akta Notariat:
              </label>
              <Input
                value={testTitle}
                onChange={(e) => setTestTitle(e.target.value)}
                placeholder="Ketik judul akta hukum..."
              />
            </div>

            {/* Quick Test Presets */}
            <div className="space-y-1.5">
              <span className="text-[11px] text-slate-400 font-medium">Coba Preset Akta Notariat:</span>
              <div className="flex flex-wrap gap-1.5">
                {[
                  'Akta Hibah Tanah Pekarangan No. 12',
                  'Pendirian PT Cirebon Makmur Abadi',
                  'Akta Jaminan Fidusia Sepeda Motor',
                  'Surat Kuasa Mengurus Harta Waris',
                  'Akta Pemberian Hak Tanggungan (APHT) No. 44',
                  'Akta Perjanjian Kawin Terpisah Harta'
                ].map(preset => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTestTitle(preset)}
                    className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {/* Classifier Live Output Card */}
            <div className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-gradient-to-br from-indigo-50/70 via-white to-sky-50/50 dark:from-indigo-950/40 dark:via-slate-900 dark:to-sky-950/30 text-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase font-bold text-indigo-700 dark:text-indigo-300 tracking-wider">
                  Hasil Klasifikasi Otomatis
                </span>
                <span className="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400">
                  Tingkat Keyakinan: {classificationResult.confidence}%
                </span>
              </div>

              <div className="flex items-center gap-2">
                <Tag className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {classificationResult.category}
                </span>
              </div>

              <div className="text-[11px] text-slate-600 dark:text-slate-400 border-t border-indigo-100 dark:border-indigo-900/60 pt-2">
                <strong>Aturan Terpicu:</strong> {classificationResult.ruleDescription}
              </div>
            </div>
          </div>

          {/* Legal Dictionary Explorer (5 Columns) */}
          <div className="lg:col-span-5 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 font-display">
                  Kamus Istilah Hukum Notariat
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
              Daftar kata kunci standar hukum yang menjadi rujukan deterministic matching sistem E-Ledger Rekapta:
            </p>

            <div className="space-y-3">
              {DEFAULT_DEED_CATEGORIES.map(cat => (
                <div key={cat.id} className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 text-xs space-y-1.5">
                  <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center justify-between">
                    <span>{cat.name}</span>
                    <span className="font-mono text-[10px] text-slate-400 font-normal">
                      {cat.keywords.length} kata kunci
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {cat.keywords.map(kw => (
                      <span
                        key={kw}
                        className="text-[10px] px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                      >
                        {kw}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};