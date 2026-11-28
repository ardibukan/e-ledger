import { RepertoriumRecord, UserRole } from '../types';
import { DashboardGroup } from '../types/deedCat';
import {
  getStoredDeeds,
  getStoredCounterRepertorium,
  saveStoredCounterRepertorium,
  getStoredMonthlyCounters,
  saveStoredMonthlyCounters
} from './migrationService';
import { formatDateIndo } from '../utils/dateFormatter';
import { getSupabaseClient } from '../core/supabase/client';

export interface LedgerMetrics {
  totalAktaBulanIni: number;
  nomorAktaTerakhirBulanIni: number;
  nomorRepertoriumTerakhir: number;
  waktuAktaTerakhir: string | null;
  totalAktif: number;
  totalBatal: number;
  isContinuous: boolean;
  duplicateCount: number;
  gapCount: number;
  counterAktaBulanLalu: number;
  namaBulanLalu: string;
}

export interface DashboardDailyCount {
  date: string;
  count: number;
}

export interface DashboardCategoryCount {
  jenis_akta: string;
  dashboard_group: DashboardGroup | 'OTHER' | null;
  count: number;
}

export interface DashboardSummary {
  metrics: LedgerMetrics;
  totalCount: number;
  dailyCounts: DashboardDailyCount[];
  categoryCountsThisMonth: DashboardCategoryCount[];
  categoryCountsAllTime: DashboardCategoryCount[];
}

function getPreviousMonthInfo(currentMonthStr: string): { prevMonthPrefix: string; prevMonthName: string } {
  const [year, month] = currentMonthStr.split('-').map(Number);
  const date = new Date(year, month - 1, 1);
  date.setMonth(date.getMonth() - 1);

  const prevYear = date.getFullYear();
  const prevMonthNum = String(date.getMonth() + 1).padStart(2, '0');
  const prevMonthPrefix = `${prevYear}-${prevMonthNum}`;
  const prevMonthName = date.toLocaleDateString('id-ID', { month: 'long' });

  return { prevMonthPrefix, prevMonthName };
}

function localDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseCount(value: unknown): number {
  const count = Number(value);
  return Number.isFinite(count) ? count : 0;
}

function parseCategoryCounts(value: unknown): DashboardCategoryCount[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((item): DashboardCategoryCount[] => {
    if (!isRecord(item) || typeof item.jenis_akta !== 'string') return [];
    const group = typeof item.dashboard_group === 'string'
      ? item.dashboard_group as DashboardGroup | 'OTHER'
      : null;

    return [{
      jenis_akta: item.jenis_akta,
      dashboard_group: group,
      count: parseCount(item.count)
    }];
  });
}

function buildLocalDashboardSummary(asOfDate: string): DashboardSummary {
  const deeds = getStoredDeeds();
  const currentMonth = asOfDate.substring(0, 7);
  const metrics = calculateLedgerMetrics(currentMonth);
  const trendStart = new Date(`${currentMonth}-01T00:00:00`);
  trendStart.setMonth(trendStart.getMonth() - 5);
  const trendStartDate = localDateString(trendStart);

  const countCategories = (items: typeof deeds): DashboardCategoryCount[] => {
    const counts = new Map<string, DashboardCategoryCount>();
    items.forEach((deed) => {
      const kind = deed.jenis_akta?.trim() || 'Lainnya / Umum';
      const group = deed.classification?.dashboard_group ?? null;
      const key = `${kind}\u0000${group ?? ''}`;
      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, { jenis_akta: kind, dashboard_group: group, count: 1 });
      }
    });
    return Array.from(counts.values());
  };

  const dailyCounts = new Map<string, number>();
  deeds.forEach((deed) => {
    if (deed.tanggal_akta < trendStartDate || deed.tanggal_akta > asOfDate) return;
    dailyCounts.set(deed.tanggal_akta, (dailyCounts.get(deed.tanggal_akta) || 0) + 1);
  });

  return {
    metrics,
    totalCount: deeds.length,
    dailyCounts: Array.from(dailyCounts, ([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    categoryCountsThisMonth: countCategories(
      deeds.filter(deed => deed.tanggal_akta.startsWith(currentMonth))
    ),
    categoryCountsAllTime: countCategories(deeds)
  };
}

export async function fetchDashboardSummary(asOfDate = localDateString(new Date())): Promise<DashboardSummary> {
  const client = getSupabaseClient();
  if (!client) {
    return buildLocalDashboardSummary(asOfDate);
  }

  try {
    const { data, error } = await client.rpc('get_dashboard_summary', {
      p_as_of_date: asOfDate
    });
    if (error) throw error;
    if (!isRecord(data) || !isRecord(data.metrics)) {
      throw new Error('RPC get_dashboard_summary mengembalikan bentuk data yang tidak valid.');
    }

    const rawMetrics = data.metrics;
    const currentMonth = asOfDate.substring(0, 7);
    const { prevMonthPrefix, prevMonthName } = getPreviousMonthInfo(currentMonth);
    const metrics: LedgerMetrics = {
      totalAktaBulanIni: parseCount(rawMetrics.totalAktaBulanIni),
      nomorAktaTerakhirBulanIni: parseCount(rawMetrics.nomorAktaTerakhirBulanIni),
      nomorRepertoriumTerakhir: parseCount(rawMetrics.nomorRepertoriumTerakhir),
      waktuAktaTerakhir: typeof rawMetrics.waktuAktaTerakhir === 'string'
        ? rawMetrics.waktuAktaTerakhir
        : null,
      totalAktif: parseCount(rawMetrics.totalAktif),
      totalBatal: parseCount(rawMetrics.totalBatal),
      isContinuous: rawMetrics.isContinuous === true,
      duplicateCount: parseCount(rawMetrics.duplicateCount),
      gapCount: parseCount(rawMetrics.gapCount),
      counterAktaBulanLalu: parseCount(rawMetrics.counterAktaBulanLalu),
      namaBulanLalu: prevMonthName
    };

    saveStoredCounterRepertorium({
      id: 1,
      last_number: metrics.nomorRepertoriumTerakhir,
      last_waktu_akta: metrics.waktuAktaTerakhir,
      updated_at: new Date().toISOString()
    });
    saveStoredMonthlyCounters({
      ...getStoredMonthlyCounters(),
      [`${currentMonth}-01`]: metrics.nomorAktaTerakhirBulanIni,
      [`${prevMonthPrefix}-01`]: metrics.counterAktaBulanLalu
    });

    const dailyCounts = Array.isArray(data.dailyCounts)
      ? data.dailyCounts.flatMap((item): DashboardDailyCount[] => {
          if (!isRecord(item) || typeof item.date !== 'string') return [];
          return [{ date: item.date, count: parseCount(item.count) }];
        })
      : [];

    return {
      metrics,
      totalCount: parseCount(data.totalCount),
      dailyCounts,
      categoryCountsThisMonth: parseCategoryCounts(data.categoryCountsThisMonth),
      categoryCountsAllTime: parseCategoryCounts(data.categoryCountsAllTime)
    };
  } catch (error) {
    console.warn('Gagal membaca agregat dashboard dari Supabase, menggunakan cache lokal:', error);
    return buildLocalDashboardSummary(asOfDate);
  }
}

export async function fetchLedgerMetrics(targetMonthPrefix?: string): Promise<LedgerMetrics> {
  const asOfDate = targetMonthPrefix
    ? `${targetMonthPrefix}-01`
    : localDateString(new Date());
  const summary = await fetchDashboardSummary(asOfDate);
  return summary.metrics;
}

export function calculateLedgerMetrics(targetMonthPrefix?: string): LedgerMetrics {
  const deeds = getStoredDeeds();
  const counterRep = getStoredCounterRepertorium();
  const monthly = getStoredMonthlyCounters();

  const currentMonthStr = targetMonthPrefix || new Date().toISOString().substring(0, 7); // 'YYYY-MM'
  const { prevMonthPrefix, prevMonthName } = getPreviousMonthInfo(currentMonthStr);
  const deedsInMonth = deeds.filter(d => d.tanggal_akta && d.tanggal_akta.startsWith(currentMonthStr));

  const totalAktif = deedsInMonth.filter(d => d.status === 'AKTIF').length;
  const totalBatal = deedsInMonth.filter(d => d.status === 'BATAL').length;

  const monthAktaNumbers = deedsInMonth.map(d => d.nomor_akta);
  let maxAktaMonth = monthly[`${currentMonthStr}-01`] || 0;
  if (maxAktaMonth === 0 && monthAktaNumbers.length > 0) {
    maxAktaMonth = Math.max(...monthAktaNumbers);
  }

  let counterAktaBulanLalu = monthly[`${prevMonthPrefix}-01`] || 0;
  if (counterAktaBulanLalu === 0) {
    const deedsInPrevMonth = deeds.filter(d => d.tanggal_akta && d.tanggal_akta.startsWith(prevMonthPrefix));
    if (deedsInPrevMonth.length > 0) {
      counterAktaBulanLalu = Math.max(...deedsInPrevMonth.map(d => d.nomor_akta));
    }
  }

  // Check continuity on repertorium
  const sortedRep = [...deeds].sort((a, b) => a.nomor_repertorium - b.nomor_repertorium);
  let duplicateCount = 0;
  let gapCount = 0;

  const seenReps = new Set<number>();
  for (let i = 0; i < sortedRep.length; i++) {
    const num = sortedRep[i].nomor_repertorium;
    if (seenReps.has(num)) {
      duplicateCount++;
    }
    seenReps.add(num);

    if (i > 0) {
      const prev = sortedRep[i - 1].nomor_repertorium;
      if (num - prev > 1) {
        gapCount += (num - prev - 1);
      }
    }
  }

  return {
    totalAktaBulanIni: deedsInMonth.length,
    nomorAktaTerakhirBulanIni: maxAktaMonth,
    nomorRepertoriumTerakhir: counterRep.last_number,
    waktuAktaTerakhir: counterRep.last_waktu_akta,
    totalAktif,
    totalBatal,
    isContinuous: duplicateCount === 0 && gapCount === 0,
    duplicateCount,
    gapCount,
    counterAktaBulanLalu,
    namaBulanLalu: prevMonthName
  };
}

export function fetchRepertoriumRecords(userRole: UserRole): RepertoriumRecord[] {
  const deeds = getStoredDeeds();
  // Sort ascending by repertorium number
  const sorted = [...deeds].sort((a, b) => a.nomor_repertorium - b.nomor_repertorium);

  return sorted.map(d => ({
    id: `rep-${d.id}`,
    nomor_repertorium: d.nomor_repertorium,
    akta_id: d.id,
    nomor_akta: d.nomor_akta,
    tanggal_akta: formatDateIndo(d.tanggal_akta),
    nama_akta: d.nama_akta,
    para_pihak: userRole === 'ADMIN' ? '*** NAMA PARA PIHAK DIRAHASIAKAN (BR-16) ***' : d.para_pihak,
    status: d.status,
    created_at: d.created_at
  }));
}