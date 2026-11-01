import { RepertoriumRecord, UserRole, Akta } from '../types';
import {
  getStoredDeeds,
  saveStoredDeeds,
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

/**
 * Single Source of Truth (SOT) Asynchronous Ledger Metrics
 * Queries live Supabase PostgreSQL tables:
 * - counter_repertorium
 * - counter_akta_bulanan
 * - akta
 * Accurately handles clean-slate (0 / empty database) without inserting fake defaults.
 */
export async function fetchLedgerMetrics(targetMonthPrefix?: string): Promise<LedgerMetrics> {
  const client = getSupabaseClient();
  const currentMonthStr = targetMonthPrefix || new Date().toISOString().substring(0, 7); // 'YYYY-MM'
  const { prevMonthPrefix, prevMonthName } = getPreviousMonthInfo(currentMonthStr);

  if (client) {
    try {
      // 1. Ambil counter repertorium kumulatif dari tabel counter_repertorium
      const { data: repRow, error: repErr } = await client
        .from('counter_repertorium')
        .select('*')
        .eq('id', 1)
        .maybeSingle();

      const nomorRep = !repErr && repRow ? Number(repRow.last_number) || 0 : 0;
      let waktuAkta: string | null = (!repErr && repRow?.last_waktu_akta) ? repRow.last_waktu_akta : null;

      // 2. Ambil data akta dari tabel akta untuk menghitung metrik & kontinuitas
      const { data: deedsData } = await client
        .from('akta')
        .select('id, nomor_akta, nomor_repertorium, tanggal_akta, jam_akta, waktu_akta, status, created_at, committed_at')
        .order('nomor_repertorium', { ascending: true });

      const deeds: Akta[] = (deedsData as any[]) || [];
      // Simpan ke mirror lokal agar responsif saat offline
      saveStoredDeeds(deeds);

      // Jika waktuAkta di tabel counter masih null tetapi sudah ada akta yang commit, ambil dari akta terakhir
      if (!waktuAkta && deeds.length > 0) {
        const sortedDesc = [...deeds].sort((a, b) => b.nomor_repertorium - a.nomor_repertorium);
        waktuAkta = sortedDesc[0].committed_at || sortedDesc[0].waktu_akta || `${sortedDesc[0].tanggal_akta}T${sortedDesc[0].jam_akta}:00`;
      }

      // 3. Ambil counter akta bulanan dari counter_akta_bulanan (SOT Supabase)
      const { data: allMonthRows } = await client
        .from('counter_akta_bulanan')
        .select('periode, last_number');

      const monthlyMap: Record<string, number> = {};
      if (allMonthRows) {
        for (const row of allMonthRows) {
          monthlyMap[row.periode] = Number(row.last_number) || 0;
        }
      }

      // Sinkronkan juga dari penyimpanan lokal jika ada nilai
      const storedMonthly = getStoredMonthlyCounters();
      for (const [k, v] of Object.entries(storedMonthly)) {
        if (monthlyMap[k] === undefined) {
          monthlyMap[k] = v;
        }
      }
      saveStoredMonthlyCounters(monthlyMap);

      const deedsInMonth = deeds.filter(d => d.tanggal_akta && d.tanggal_akta.startsWith(currentMonthStr));
      const totalAktif = deedsInMonth.filter(d => d.status === 'AKTIF').length;
      const totalBatal = deedsInMonth.filter(d => d.status === 'BATAL').length;

      let maxAktaMonth = monthlyMap[`${currentMonthStr}-01`] || 0;
      if (maxAktaMonth === 0 && deedsInMonth.length > 0) {
        const nums = deedsInMonth.map(d => d.nomor_akta);
        maxAktaMonth = Math.max(...nums);
      }

      let counterAktaBulanLalu = monthlyMap[`${prevMonthPrefix}-01`] || 0;
      if (counterAktaBulanLalu === 0) {
        const deedsInPrevMonth = deeds.filter(d => d.tanggal_akta && d.tanggal_akta.startsWith(prevMonthPrefix));
        if (deedsInPrevMonth.length > 0) {
          counterAktaBulanLalu = Math.max(...deedsInPrevMonth.map(d => d.nomor_akta));
        }
      }

      // 4. Periksa kontinuitas nomor repertorium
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

      const metrics: LedgerMetrics = {
        totalAktaBulanIni: deedsInMonth.length,
        nomorAktaTerakhirBulanIni: maxAktaMonth,
        nomorRepertoriumTerakhir: nomorRep,
        waktuAktaTerakhir: waktuAkta,
        totalAktif,
        totalBatal,
        isContinuous: duplicateCount === 0 && gapCount === 0,
        duplicateCount,
        gapCount,
        counterAktaBulanLalu,
        namaBulanLalu: prevMonthName
      };

      // Sinkronkan state counter ke penyimpanan lokal
      saveStoredCounterRepertorium({
        id: 1,
        last_number: nomorRep,
        last_waktu_akta: waktuAkta,
        updated_at: new Date().toISOString()
      });

      return metrics;
    } catch (err) {
      console.warn('Gagal membaca metrik ledger dari Supabase, beralih ke cache lokal:', err);
    }
  }

  // Fallback lokal jika belum terhubung
  return calculateLedgerMetrics(targetMonthPrefix);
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