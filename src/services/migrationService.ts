import { Akta, CounterRepertorium, CounterAktaBulanan, UserRole } from '../types';
import { INITIAL_MIGRATION_BASELINE, MOCK_SEPTEMBER_2026_DEEDS } from '../core/config/constants';
import { saveAuditLog } from './auditService';

export const STORAGE_KEY_AKTA = 'rekapta_deeds';
export const STORAGE_KEY_COUNTER_REP = 'rekapta_counter_repertorium';
export const STORAGE_KEY_COUNTER_BULANAN = 'rekapta_counter_bulanan';

export function getStoredDeeds(): Akta[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_AKTA);
    if (!raw) {
      // Seed default baseline if empty
      seedInitialMigrationBaseline('Sistem Awal', 'ADMIN');
      return MOCK_SEPTEMBER_2026_DEEDS;
    }
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function saveStoredDeeds(deeds: Akta[]): void {
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY_AKTA, JSON.stringify(deeds));
  }
}

export function getStoredCounterRepertorium(): CounterRepertorium {
  const fallback: CounterRepertorium = {
    id: 1,
    last_number: INITIAL_MIGRATION_BASELINE.lastNumberRepertoriumSeptember,
    last_waktu_akta: INITIAL_MIGRATION_BASELINE.lastDeedTimestamp,
    updated_at: new Date().toISOString()
  };

  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_COUNTER_REP);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY_COUNTER_REP, JSON.stringify(fallback));
      return fallback;
    }
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function saveStoredCounterRepertorium(counter: CounterRepertorium): void {
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY_COUNTER_REP, JSON.stringify(counter));
  }
}

export function getStoredMonthlyCounters(): Record<string, number> {
  const fallback = {
    '2026-09-01': INITIAL_MIGRATION_BASELINE.lastNumberAktaSeptember
  };

  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_COUNTER_BULANAN);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY_COUNTER_BULANAN, JSON.stringify(fallback));
      return fallback;
    }
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function saveStoredMonthlyCounters(counters: Record<string, number>): void {
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY_COUNTER_BULANAN, JSON.stringify(counters));
  }
}

/**
 * FR-13: Admin imports September 2026 deed data as system baseline,
 * seeding counter_repertorium = 1850 and counter September = 84.
 */
export function seedInitialMigrationBaseline(actorName = 'Admin', actorRole: UserRole = 'ADMIN'): {
  totalImported: number;
  lastRepNo: number;
  lastAktaNo: number;
} {
  const deeds = [...MOCK_SEPTEMBER_2026_DEEDS];
  saveStoredDeeds(deeds);

  const counterRep: CounterRepertorium = {
    id: 1,
    last_number: INITIAL_MIGRATION_BASELINE.lastNumberRepertoriumSeptember,
    last_waktu_akta: INITIAL_MIGRATION_BASELINE.lastDeedTimestamp,
    updated_at: new Date().toISOString()
  };
  saveStoredCounterRepertorium(counterRep);

  const monthlyCounters = {
    '2026-09-01': INITIAL_MIGRATION_BASELINE.lastNumberAktaSeptember
  };
  saveStoredMonthlyCounters(monthlyCounters);

  saveAuditLog(
    actorName,
    actorRole,
    'INSERT',
    'akta_migration',
    'migration-september-2026',
    'Migrasi Data Awal Periode September 2026 (84 Akta, Repertorium Terakhir 1850)',
    null,
    {
      importedCount: deeds.length,
      lastRepNo: counterRep.last_number,
      lastDeedTimestamp: counterRep.last_waktu_akta
    }
  );

  return {
    totalImported: deeds.length,
    lastRepNo: counterRep.last_number,
    lastAktaNo: INITIAL_MIGRATION_BASELINE.lastNumberAktaSeptember
  };
}
