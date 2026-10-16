import { RepertoriumRecord, UserRole } from '../types';
import { getStoredDeeds, getStoredCounterRepertorium } from './migrationService';
import { formatDateIndo } from '../utils/dateFormatter';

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
}

export function calculateLedgerMetrics(targetMonthPrefix?: string): LedgerMetrics {
  const deeds = getStoredDeeds();
  const counterRep = getStoredCounterRepertorium();
  
  const currentMonthStr = targetMonthPrefix || new Date().toISOString().substring(0, 7); // 'YYYY-MM'
  const deedsInMonth = deeds.filter(d => d.tanggal_akta.startsWith(currentMonthStr));

  const totalAktif = deedsInMonth.filter(d => d.status === 'AKTIF').length;
  const totalBatal = deedsInMonth.filter(d => d.status === 'BATAL').length;

  const monthAktaNumbers = deedsInMonth.map(d => d.nomor_akta);
  const maxAktaMonth = monthAktaNumbers.length > 0 ? Math.max(...monthAktaNumbers) : 0;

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
    gapCount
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
    para_pihak: userRole === 'ADMIN' ? '*** DIRAHASIAKAN DARI ADMIN (BR-16) ***' : d.para_pihak,
    status: d.status,
    created_at: d.created_at
  }));
}
