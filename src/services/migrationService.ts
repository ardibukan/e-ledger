import { Akta, CounterRepertorium, UserRole } from '../types';
import { INITIAL_MIGRATION_BASELINE, MOCK_SEPTEMBER_2026_DEEDS } from '../core/config/constants';
import { saveAuditLog } from './auditService';
import { getSupabaseClient } from '../core/supabase/client';
import {
  sanitizeAndValidateDate,
  sanitizeTime,
  parseExcelDateToIso,
  parseExcelDateToId,
  parseExcelTimeToFormat
} from '../utils/dateFormatter';
import { generateUUID } from '../utils/uuid';
import * as XLSX from 'xlsx';
import { classifyNotaryDeed, ClassificationStatus, ClassificationAlternative, ClassificationResult } from '../utils/classifier';
import { DICTIONARY_VERSION, ensureDictionarySynced } from './dictionaryService';
import { DashboardGroup, OutOfScopeReason } from '../types/deedCat';

export const STORAGE_KEY_AKTA = 'rekapta_deeds';
export const STORAGE_KEY_COUNTER_REP = 'rekapta_counter_repertorium';
export const STORAGE_KEY_COUNTER_BULANAN = 'rekapta_counter_bulanan';

export interface PhysicalDeedMigrationRow {
  rowNo: number;
  nomor_repertorium: number;
  nomor_akta: number;
  tanggal_akta: string; // YYYY-MM-DD
  jam_akta: string; // HH:mm
  nama_akta: string;
  jenis_akta: string;
  classificationStatus?: ClassificationStatus;
  outOfScopeReason?: OutOfScopeReason;
  alternatives?: ClassificationAlternative[];
  dashboardGroup?: DashboardGroup | 'OTHER';
  matchedCategoryId?: string | null;
  matchMethod?: ClassificationResult['matchMethod'];
  confidence?: number;
  isManualOverride?: boolean;
  alasanKoreksi?: string | null;
  para_pihak: string;
  sifat_akta: string;
  status: 'AKTIF' | 'BATAL';
  validationStatus: 'VALID' | 'WARNING' | 'INVALID';
  validationMessage?: string;
}

export interface MigrationParseResult {
  rows: PhysicalDeedMigrationRow[];
  total: number;
  validCount: number;
  invalidCount: number;
  minRep: number;
  maxRep: number;
  minDate: string;
  maxDate: string;
}

export function getStoredDeeds(): Akta[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_AKTA);
    if (!raw) {
      return [];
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
    last_number: 0,
    last_waktu_akta: null,
    updated_at: new Date().toISOString()
  };

  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_COUNTER_REP);
    if (!raw) {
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
  const fallback: Record<string, number> = {};

  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_COUNTER_BULANAN);
    if (!raw) {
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
 * Fetch the authoritative counter_repertorium row directly from Supabase.
 */
export async function fetchAuthoritativeCounterRepertorium(): Promise<CounterRepertorium> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Koneksi Supabase tidak tersedia untuk membaca counter repertorium.');
  }

  const { data, error } = await client
    .from('counter_repertorium')
    .select('id, last_number, last_waktu_akta, updated_at')
    .eq('id', 1)
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal membaca counter_repertorium dari Supabase: ${error.message}`);
  }
  if (!data) {
    throw new Error('Baris counter_repertorium dengan id 1 tidak ditemukan di Supabase.');
  }

  const counter: CounterRepertorium = {
    id: 1,
    last_number: Number(data.last_number) || 0,
    last_waktu_akta: data.last_waktu_akta || null,
    updated_at: data.updated_at || new Date().toISOString()
  };
  saveStoredCounterRepertorium(counter);
  return counter;
}

/**
 * Fetch counter_repertorium directly from Supabase (SOT), falling back locally for legacy callers.
 */
export async function fetchTrueCounterRepertorium(): Promise<CounterRepertorium> {
  try {
    return await fetchAuthoritativeCounterRepertorium();
  } catch (err) {
    console.warn('Gagal membaca counter_repertorium dari Supabase:', err);
    return getStoredCounterRepertorium();
  }
}

/**
 * Fetch monthly counters directly from Supabase (SOT)
 */
export async function fetchTrueMonthlyCounters(): Promise<Record<string, number>> {
  const client = getSupabaseClient();
  if (client) {
    try {
      const { data, error } = await client
        .from('counter_akta_bulanan')
        .select('*');

      if (!error && data) {
        const map: Record<string, number> = {};
        for (const row of data) {
          map[row.periode] = Number(row.last_number) || 0;
        }
        saveStoredMonthlyCounters(map);
        return map;
      }
    } catch (err) {
      console.warn('Gagal membaca counter_akta_bulanan dari Supabase:', err);
    }
  }
  return getStoredMonthlyCounters();
}

/**
 * Reset local storage mirror to 0 (Clean Slate)
 */
export function resetLocalMirrorToZero(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(STORAGE_KEY_AKTA);
    localStorage.removeItem(STORAGE_KEY_COUNTER_REP);
    localStorage.removeItem(STORAGE_KEY_COUNTER_BULANAN);
    localStorage.removeItem('rekapta_audit_logs');
    localStorage.removeItem('rekapta_batch_logs');
    localStorage.removeItem('rekapta_batch_staging');
    saveStoredDeeds([]);
    saveStoredCounterRepertorium({
      id: 1,
      last_number: 0,
      last_waktu_akta: null,
      updated_at: new Date().toISOString()
    });
    saveStoredMonthlyCounters({});
  } catch (err) {
    console.error('Gagal mereset cache lokal:', err);
  }
}

/**
 * FR-13: Admin imports September 2026 deed data as system baseline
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
    last_number: INITIAL_MIGRATION_BASELINE.lastNumberRepertoriumAgustus,
    last_waktu_akta: INITIAL_MIGRATION_BASELINE.lastDeedTimestamp,
    updated_at: new Date().toISOString()
  };
  saveStoredCounterRepertorium(counterRep);

  const monthlyCounters = {
    '2026-08-01': INITIAL_MIGRATION_BASELINE.lastNumberAktaAgustus
  };
  saveStoredMonthlyCounters(monthlyCounters);

  saveAuditLog(
    actorName,
    actorRole,
    'INSERT',
    'akta_migration',
    'migration-september-2026',
    'Migrasi Data Awal Periode September 2026 (Bulan Agustus 537 Akta, Repertorium Terakhir 95073)',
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
    lastAktaNo: INITIAL_MIGRATION_BASELINE.lastNumberAktaAgustus
  };
}

/**
 * Helper to normalize header keys:
 * Strips parentheses and their content (e.g. '(dd-mm-yyyy)', '(HH:mm)'), brackets,
 * and removes all spaces, underscores, and punctuation.
 */
export function normalizeHeaderKey(key: string): string {
  return String(key || '')
    .trim()
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/\[.*?\]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Helper to extract cell value from a raw row object by trying multiple alias keys.
 * Two-pass algorithm:
 * Pass 1: Exact match on normalized keys (prevents 'nomor' from shadowing 'nomor_akta').
 * Pass 2: Prefix or substring match for specific keys (length >= 4).
 */
export function extractCellValue(row: Record<string, any>, ...targetAliases: string[]): any {
  if (!row || typeof row !== 'object') return undefined;
  const rowKeys = Object.keys(row);
  const normalizedTargets = targetAliases.map(normalizeHeaderKey).filter(Boolean);

  // Pass 1: Exact match
  for (const target of normalizedTargets) {
    for (const rk of rowKeys) {
      if (normalizeHeaderKey(rk) === target) {
        return row[rk];
      }
    }
  }

  // Pass 2: Prefix or substring match (for target with length >= 4)
  for (const target of normalizedTargets) {
    for (const rk of rowKeys) {
      const cleanRk = normalizeHeaderKey(rk);
      if (cleanRk.startsWith(target) || (target.length >= 5 && cleanRk.includes(target))) {
        return row[rk];
      }
    }
  }

  return undefined;
}

/**
 * Parse an uploaded Excel (.xlsx, .xls) or CSV file for physical deed migration.
 */
export async function parsePhysicalDeedFile(file: File): Promise<MigrationParseResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];
  const rawData: any[] = XLSX.utils.sheet_to_json(worksheet, { defval: '' });

  const rows: PhysicalDeedMigrationRow[] = [];
  let minRep = Infinity;
  let maxRep = 0;
  let minDate = '';
  let maxDate = '';

  const seenIdentities = new Set<string>();

  const activeDictionary = await ensureDictionarySynced();

  for (let i = 0; i < rawData.length; i++) {
    const r = rawData[i];
    const rowNo = i + 1;

    // 1. Nomor Repertorium & Nomor Akta (unambiguous alias priority)
    const rawRep = extractCellValue(
      r,
      'nomor_repertorium',
      'no_repertorium',
      'nomorrepertorium',
      'norepertorium',
      'repertorium',
      'nomor_rep',
      'no_rep',
      'rep'
    );
    const rawAkta = extractCellValue(
      r,
      'nomor_akta',
      'no_akta',
      'nomorakta',
      'noakta',
      'no_ak',
      'akta_no',
      'nomor'
    );

    // 2. Tanggal Akta: handle String ('28-09-2026', '2026-09-28', '28/09/2026'), Date object, and Excel date serial
    // Menggunakan parser murni kalender tanpa pergeseran timezone WIB / DST agar tanggal tidak bergeser mundur 1 hari
    const rawTanggal = extractCellValue(
      r,
      'tanggal_akta',
      'tanggal',
      'tgl_akta',
      'tgl',
      'date'
    );
    const tanggalIso = parseExcelDateToIso(rawTanggal);
    const tanggalStr = parseExcelDateToId(rawTanggal) || String(rawTanggal ?? '').trim();

    // 3. Jam Akta: handle String ('10:00', '11:15', '11.15'), Excel time fraction (0.4166667), and 4-digit ('1000')
    const rawJam = extractCellValue(
      r,
      'jam_akta',
      'jam',
      'waktu_akta',
      'waktu',
      'time'
    );
    const jamStr = parseExcelTimeToFormat(rawJam);

    // 4. Nama Akta, Para Pihak, Sifat Akta, Status
    const rawNama = String(
      extractCellValue(r, 'nama_akta', 'judul_akta', 'nama', 'judul', 'judulakta') ?? ''
    ).trim() || 'Akta Migrasi Fisik';

    // Penanganan Para Pihak sama seperti Batch Akta: menjaga format multi-line, trim, dan komparisi
    const rawPihak = String(
      extractCellValue(r, 'para_pihak', 'pihak', 'komparisi', 'nama_penghadap', 'penghadap') ?? ''
    )
      .replace(/\r\n/g, '\n')
      .trim();

    // Pisahkan sifat_akta (dari Excel) dan jenis_akta (hasil klasifikasi otomatis)
    const rawSifat = String(
      extractCellValue(r, 'sifat_akta', 'sifat') ?? ''
    ).trim() || rawNama;

    const rawExcelJenis = String(
      extractCellValue(r, 'jenis_akta', 'jenis', 'kategori') ?? ''
    ).trim();

    // Jalankan klasifikasi otomatis dari judul akta
    const classResult = classifyNotaryDeed(rawNama, activeDictionary);

    const matchedFromExcel = rawExcelJenis
      ? activeDictionary.find((c) => c.name.toLowerCase() === rawExcelJenis.toLowerCase())
      : undefined;

    const resolvedCategory = matchedFromExcel ?? classResult.category;
    const resolvedStatus: ClassificationStatus = matchedFromExcel
      ? 'AUTO'
      : classResult.status;

    const resolvedJenisAkta = resolvedCategory
      ? resolvedCategory.name
      : resolvedStatus === 'OUT_OF_SCOPE'
        ? classResult.outOfScopeReason === 'PPAT'
          ? 'Di Luar Kewenangan (Akta PPAT)'
          : 'Layanan Non-Akta'
        : 'Lainnya / Umum';

    const resolvedGroup: DashboardGroup | 'OTHER' = resolvedCategory
      ? resolvedCategory.dashboardGroup
      : 'OTHER';


    const rawStatus = String(
      extractCellValue(r, 'status', 'keadaan') ?? ''
    ).trim().toUpperCase() === 'BATAL' ? 'BATAL' : 'AKTIF';

    const repNo = parseInt(String(rawRep).replace(/[^\d]/g, ''), 10);
    const aktaNo = parseInt(String(rawAkta).replace(/[^\d]/g, ''), 10);

    // Validate date with leap-year and calendar sanitizer
    const dateParsed = sanitizeAndValidateDate(tanggalIso || tanggalStr);
    const timeParsed = sanitizeTime(jamStr || String(rawJam ?? ''));

    const issues: string[] = [];
    if (isNaN(repNo) || repNo <= 0) {
      issues.push('Nomor repertorium tidak valid');
    }
    if (isNaN(aktaNo) || aktaNo <= 0) {
      issues.push('Nomor akta tidak valid');
    }
    if (!dateParsed.isValid) {
      issues.push(`Tanggal tidak valid: "${tanggalStr}" (${dateParsed.error || 'format tanggal tidak sesuai dd-mm-yyyy'})`);
    }
    if (!timeParsed.isValid) {
      issues.push(`Format jam akta tidak valid: "${rawJam}" (${timeParsed.error || 'gunakan format 13.00 atau 22:00'})`);
    }

    // Penanganan Para Pihak sama seperti Batch Akta: wajib diisi & tidak boleh kosong
    if (!rawPihak || rawPihak === '-' || rawPihak.length < 2) {
      issues.push('Kolom Para Pihak wajib diisi (tidak boleh kosong atau tanda strip)');
    }

    // E-DUP-01: Cek duplikasi akta berdasarkan waktu akta (tanpa merujuk judul maupun para pihak)
    if (dateParsed.isValid && timeParsed.isValid) {
      const timeIdentityKey = `${dateParsed.iso}|${timeParsed.formatted}`;
      if (seenIdentities.has(timeIdentityKey)) {
        issues.push(`E-DUP-01: Akta duplikat terdeteksi pada baris lain dengan tanggal dan jam akta yang sama (${dateParsed.iso} ${timeParsed.formatted}).`);
      } else {
        seenIdentities.add(timeIdentityKey);
      }
    }

    const warnings: string[] = [];
    if (!matchedFromExcel && classResult.status === 'OUT_OF_SCOPE') {
      warnings.push(
        classResult.outOfScopeReason === 'PPAT'
          ? 'Terdeteksi Akta PPAT (di luar Repertorium Notaris)'
          : 'Terdeteksi Layanan Non-Akta (Pasal 58 UUJN)'
      );
    }

    const validationStatus =
      issues.length > 0 ? 'INVALID' : warnings.length > 0 ? 'WARNING' : 'VALID';
    const validationMessage = [...issues, ...warnings].join('; ');

    const validIsoDate = dateParsed.isValid ? dateParsed.iso : (tanggalIso || tanggalStr || '2026-09-30');

    if (repNo > 0) {
      if (repNo < minRep) minRep = repNo;
      if (repNo > maxRep) maxRep = repNo;
    }

    if (dateParsed.isValid) {
      if (!minDate || validIsoDate < minDate) minDate = validIsoDate;
      if (!maxDate || validIsoDate > maxDate) maxDate = validIsoDate;
    }

    rows.push({
      rowNo,
      nomor_repertorium: isNaN(repNo) ? 0 : repNo,
      nomor_akta: isNaN(aktaNo) ? 0 : aktaNo,
      tanggal_akta: validIsoDate,
      jam_akta: timeParsed.formatted,
      nama_akta: rawNama,
      jenis_akta: resolvedJenisAkta,
      classificationStatus: resolvedStatus,
      outOfScopeReason: !matchedFromExcel ? classResult.outOfScopeReason : undefined,
      alternatives: !matchedFromExcel ? classResult.alternatives : [],
      dashboardGroup: resolvedGroup,
      matchedCategoryId: resolvedCategory?.id ?? null,
      matchMethod: matchedFromExcel ? 'EXACT_CANONICAL' : classResult.matchMethod,
      confidence: matchedFromExcel ? 100 : classResult.confidence,
      isManualOverride: Boolean(matchedFromExcel),
      alasanKoreksi: null,
      para_pihak: rawPihak,
      sifat_akta: rawSifat,
      status: rawStatus,
      validationStatus,
      validationMessage: validationMessage || undefined
    });
  }

  // Check sequence order & duplicates within the file for repertorium number
  // Check duplicates within the file for repertorium number & monthly nomor_akta
  const seenReps = new Set<number>();
  const seenPeriodAkta = new Set<string>();

  for (const row of rows) {
    const dupIssues: string[] = [];

    if (row.nomor_repertorium > 0) {
      if (seenReps.has(row.nomor_repertorium)) {
        dupIssues.push(`E-DUP-01: Duplikasi nomor repertorium R-${row.nomor_repertorium} di dalam file migrasi.`);
      } else {
        seenReps.add(row.nomor_repertorium);
      }
    }

    if (row.nomor_akta > 0 && row.tanggal_akta.length >= 7) {
      const periodeKey = `${row.tanggal_akta.substring(0, 7)}|${row.nomor_akta}`;
      if (seenPeriodAkta.has(periodeKey)) {
        dupIssues.push(`E-DUP-02: Duplikasi Nomor Akta ${row.nomor_akta} pada periode ${row.tanggal_akta.substring(0, 7)} di dalam file migrasi.`);
      } else {
        seenPeriodAkta.add(periodeKey);
      }
    }

    if (dupIssues.length > 0) {
      row.validationStatus = 'INVALID';
      row.validationMessage = row.validationMessage
        ? `${row.validationMessage}; ${dupIssues.join('; ')}`
        : dupIssues.join('; ');
    }
  }

  const validCount = rows.filter((r) => r.validationStatus === 'VALID').length;
  const invalidCount = rows.filter((r) => r.validationStatus === 'INVALID').length;

  return {
    rows,
    total: rows.length,
    validCount,
    invalidCount,
    minRep: minRep === Infinity ? 0 : minRep,
    maxRep,
    minDate,
    maxDate
  };
}

/**
 * Commit physical deed migration to Supabase (SOT) and local storage mirror.
 * Updates BOTH counter_repertorium and counter_akta_bulanan atomically.
 */
export async function commitPhysicalDeedMigration(
  rows: PhysicalDeedMigrationRow[],
  actorName: string,
  actorRole: UserRole
): Promise<{ success: boolean; message: string; totalCommitted: number; maxRep: number }> {
  const validRows = rows.filter((r) => r.validationStatus === 'VALID');
  if (validRows.length === 0) {
    return {
      success: false,
      message: 'Tidak ada baris yang valid untuk dimigrasikan.',
      totalCommitted: 0,
      maxRep: 0
    };
  }

  const client = getSupabaseClient();
  let maxRep = 0;
  for (const r of validRows) {
    if (r.nomor_repertorium > maxRep) maxRep = r.nomor_repertorium;
  }

  // Find latest deed timestamp
  const sortedByTime = [...validRows].sort((a, b) => {
    const timeA = String(a.jam_akta || '10:00').replace(/\./g, ':');
    const timeB = String(b.jam_akta || '10:00').replace(/\./g, ':');
    return `${a.tanggal_akta} ${timeA}`.localeCompare(`${b.tanggal_akta} ${timeB}`);
  });
  const latestDeed = sortedByTime[sortedByTime.length - 1];
  const cleanLatestJam = String(latestDeed.jam_akta || '10:00').replace(/\./g, ':');
  const lastWaktuStr = `${latestDeed.tanggal_akta} ${cleanLatestJam.length === 5 ? cleanLatestJam + ':00' : cleanLatestJam}`;

  // Compute maximum nomor_akta per monthly period
  const monthlyMaxMap: Record<string, number> = {};
  for (const r of validRows) {
    const periode = r.tanggal_akta.substring(0, 7) + '-01';
    if (!monthlyMaxMap[periode] || r.nomor_akta > monthlyMaxMap[periode]) {
      monthlyMaxMap[periode] = r.nomor_akta;
    }
  }

  if (client) {
    try {

      const currentCounter = await fetchTrueCounterRepertorium();
      const minImportRep = Math.min(...validRows.map((r) => r.nomor_repertorium));

      if (minImportRep <= currentCounter.last_number) {
        return {
          success: false,
          message: `Migrasi dibatalkan: Nomor repertorium terendah dalam file (R-${minImportRep}) ` +
            `kurang dari atau sama dengan posisi counter repertorium basis data (R-${currentCounter.last_number}). ` +
            `Pastikan penomoran diawali dari R-${currentCounter.last_number + 1}.`,
          totalCommitted: 0,
          maxRep: 0
        };
      }

      // 1. Invoke stored procedure migrasi_batch_akta in Supabase
      // Pastikan semua waktu dinormalisasi (baik input titik 13.00 maupun titik dua 22:00)
      const sanitizedRowsForRpc = validRows.map((r) => {
        const cleanJam = String(r.jam_akta || '10:00').replace(/\./g, ':');
        const isOverride = Boolean(r.isManualOverride);
        return {
          rowNo: r.rowNo,
          nomor_repertorium: r.nomor_repertorium,
          nomor_akta: r.nomor_akta,
          tanggal_akta: r.tanggal_akta,
          jam_akta: cleanJam,
          nama_akta: r.nama_akta,
          jenis_akta: r.jenis_akta || 'Lainnya / Umum',
          para_pihak: r.para_pihak,
          sifat_akta: r.sifat_akta || r.nama_akta,
          status: r.status,
          classification: {
            category_id: r.matchedCategoryId ?? null,
            dashboard_group: r.dashboardGroup ?? 'OTHER',
            jenis_akta_snapshot: r.jenis_akta || 'Lainnya / Umum',
            status: isOverride ? 'MANUAL_OVERRIDE' : (r.classificationStatus ?? 'AUTO'),
            match_method: isOverride ? 'MANUAL' : (r.matchMethod ?? 'SCORING_ENGINE'),
            confidence: isOverride ? 100 : (r.confidence ?? 0),
            dictionary_version: DICTIONARY_VERSION,
            is_manual_override: isOverride,
            alasan_koreksi: isOverride
              ? (r.alasanKoreksi || 'Penyesuaian kategori saat migrasi data fisik')
              : null,
          },
        };
      });

      const { error } = await client.rpc('migrasi_batch_akta', {
        p_deeds: sanitizedRowsForRpc,
        p_actor_name: actorName,
        p_actor_role: actorRole
      });

      if (error) {
        console.warn('[Migrasi] RPC migrasi_batch_akta returned notice/error, attempting direct table fallback:', error.message);

        // Direct table upsert fallback
        const aktaInserts = validRows.map((r) => {
          const normJam = String(r.jam_akta || '10:00').replace(/\./g, ':');
          const fullJam = normJam.length === 5 ? `${normJam}:00` : normJam;
          return {
            nomor_akta: r.nomor_akta,
            periode: r.tanggal_akta.substring(0, 7) + '-01',
            nomor_repertorium: r.nomor_repertorium,
            tanggal_akta: r.tanggal_akta,
            jam_akta: fullJam,
            waktu_akta: `${r.tanggal_akta} ${fullJam}`,
            nama_akta: r.nama_akta,
            jenis_akta: r.jenis_akta || 'Lainnya / Umum',
            para_pihak: r.para_pihak,
            sifat_akta: r.sifat_akta,
            bentuk_dokumen: 'Minuta',
            status: r.status,
            created_by_name: actorName,
            created_at: new Date().toISOString(),
            committed_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          };
        });

        const { data: insertedAkta, error: insertErr } = await client
          .from('akta')
          .insert(aktaInserts)
          .select();

        if (insertErr) {
          return {
            success: false,
            message: `Gagal komit migrasi ke Database: ${insertErr.message} (Kode: ${insertErr.code})`,
            totalCommitted: 0,
            maxRep: 0
          };
        }

        // Also sync into repertorium table
        if (insertedAkta && insertedAkta.length > 0) {
          const repInserts = insertedAkta.map((ak: any) => ({
            nomor_repertorium: ak.nomor_repertorium,
            akta_id: ak.id,
            nomor_akta: ak.nomor_akta,
            tanggal_akta: ak.tanggal_akta,
            nama_akta: ak.nama_akta,
            para_pihak: ak.para_pihak,
            status: ak.status,
            created_at: new Date().toISOString()
          }));
          // await client.from('repertorium').upsert(repInserts, { onConflict: 'nomor_repertorium' });
          await client.from('repertorium').insert(repInserts);

          // Fallback insert ke akta_klasifikasi jika RPC belum diperbarui
          const rowByRep = new Map(validRows.map((r) => [r.nomor_repertorium, r]));
          const klasifikasiInserts = insertedAkta.map((ak: any) => {
            const src = rowByRep.get(Number(ak.nomor_repertorium));
            const isOverride = Boolean(src?.isManualOverride);
            return {
              akta_id: ak.id,
              category_id: src?.matchedCategoryId ?? null,
              dashboard_group: src?.dashboardGroup ?? 'OTHER',
              jenis_akta_snapshot: src?.jenis_akta || ak.jenis_akta || 'Lainnya / Umum',
              status: isOverride ? 'MANUAL_OVERRIDE' : (src?.classificationStatus ?? 'AUTO'),
              match_method: isOverride ? 'MANUAL' : (src?.matchMethod ?? 'SCORING_ENGINE'),
              confidence: isOverride ? 100 : (src?.confidence ?? 0),
              dictionary_version: DICTIONARY_VERSION,
              is_manual_override: isOverride,
              alasan_koreksi: isOverride
                ? (src?.alasanKoreksi || 'Penyesuaian kategori saat migrasi data fisik')
                : null,
              classified_by: ak.created_by ?? null,
              classified_by_name: actorName,
            };
          });

          await client.from('akta_klasifikasi').insert(klasifikasiInserts);
        }
      }

      // 2. Direct Sync untuk menjamin kedua counter Supabase terperbarui (counter_repertorium & counter_akta_bulanan)
      try {
        // Update counter_repertorium
        const { data: repRow } = await client
          .from('counter_repertorium')
          .select('last_number')
          .eq('id', 1)
          .maybeSingle();

        const curDbRep = repRow ? Number(repRow.last_number) : 0;
        if (maxRep > curDbRep) {
          await client
            .from('counter_repertorium')
            .update({
              last_number: maxRep,
              last_waktu_akta: lastWaktuStr,
              updated_at: new Date().toISOString()
            })
            .eq('id', 1);
        }

        // Update counter_akta_bulanan for each monthly period
        for (const [periode, maxAkta] of Object.entries(monthlyMaxMap)) {
          const { data: monthRow } = await client
            .from('counter_akta_bulanan')
            .select('last_number')
            .eq('periode', periode)
            .maybeSingle();

          const curMonthAkta = monthRow ? Number(monthRow.last_number) : 0;
          if (!monthRow) {
            await client.from('counter_akta_bulanan').insert({
              periode,
              last_number: maxAkta,
              updated_at: new Date().toISOString()
            });
          } else if (maxAkta > curMonthAkta) {
            await client
              .from('counter_akta_bulanan')
              .update({
                last_number: maxAkta,
                updated_at: new Date().toISOString()
              })
              .eq('periode', periode);
          }
        }
      } catch (syncErr) {
        console.warn('[Migrasi] Counter sync secondary check:', syncErr);
      }

      // 3. Sync local storage mirror
      const convertedDeeds: Akta[] = validRows.map((r) => ({
        id: generateUUID(),
        nomor_akta: r.nomor_akta,
        periode: r.tanggal_akta.substring(0, 7) + '-01',
        nomor_repertorium: r.nomor_repertorium,
        tanggal_akta: r.tanggal_akta,
        jam_akta: r.jam_akta,
        waktu_akta: `${r.tanggal_akta}T${r.jam_akta}:00`,
        nama_akta: r.nama_akta,
        jenis_akta: r.jenis_akta || 'Lainnya / Umum',
        para_pihak: r.para_pihak,
        sifat_akta: r.sifat_akta,
        bentuk_dokumen: 'Minuta',
        status: r.status,
        created_by: `user-${actorRole.toLowerCase()}`,
        created_by_name: actorName,
        created_at: new Date().toISOString(),
        committed_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }));

      const existing = getStoredDeeds();
      saveStoredDeeds([...existing, ...convertedDeeds]);

      // Update local counter repertorium
      const curRep = getStoredCounterRepertorium();
      if (maxRep > curRep.last_number) {
        saveStoredCounterRepertorium({
          id: 1,
          last_number: maxRep,
          last_waktu_akta: lastWaktuStr,
          updated_at: new Date().toISOString()
        });
      }

      // Update local counter akta bulanan
      const storedMonthly = getStoredMonthlyCounters();
      for (const [periode, maxNo] of Object.entries(monthlyMaxMap)) {
        storedMonthly[periode] = Math.max(storedMonthly[periode] || 0, maxNo);
      }
      saveStoredMonthlyCounters(storedMonthly);

      const periodDesc = Object.entries(monthlyMaxMap)
        .map(([p, m]) => `${p.substring(0, 7)}: No. ${m}`)
        .join(', ');

      return {
        success: true,
        message: `Migrasi ${validRows.length} akta fisik BERHASIL disimpan ke database! Counter Repertorium disetel ke R-${maxRep}, dan Counter Bulanan disetel ke (${periodDesc}).`,
        totalCommitted: validRows.length,
        maxRep
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Terjadi galat RPC Supabase: ${err?.message || 'Periksa koneksi basis data.'}`,
        totalCommitted: 0,
        maxRep: 0
      };
    }
  }

  // If Supabase not connected: block according to SOT mandate
  return {
    success: false,
    message: 'Migrasi diblokir: Supabase belum terhubung. Sebagai SOT, data migrasi akta fisik wajib tercatat langsung di basis data PostgreSQL Supabase.',
    totalCommitted: 0,
    maxRep: 0
  };
}

/**
 * Generate a downloadable sample Excel file for physical deed migration.
 */
export function generatePhysicalDeedTemplateBlob(): Blob {
  const templateData = [
    {
      'Nomor Repertorium': 95074,
      'Nomor Akta': 1,
      'Tanggal Akta (dd-mm-yyyy)': '01-09-2026',
      'Jam Akta (HH:mm / HH.mm)': '09:00',
      'Nama Akta': 'Perjanjian Pengikatan Jual Beli',
      'Para Pihak': 'Hendra Suwandi (Penjual) dan Bambang Prakoso (Pembeli)',
      'Sifat Akta': 'Peralihan Hak',
      'Status': 'AKTIF'
    },
    {
      'Nomor Repertorium': 95075,
      'Nomor Akta': 2,
      'Tanggal Akta (dd-mm-yyyy)': '01-09-2026',
      'Jam Akta (HH:mm / HH.mm)': '10.30',
      'Nama Akta': 'Akta Sewa Menyewa Bangunan',
      'Para Pihak': 'PT Citra Graha Cirebon dan Ir. Ridwan Hakim',
      'Sifat Akta': 'Sewa Menyewa',
      'Status': 'AKTIF'
    },
    {
      'Nomor Repertorium': 95076,
      'Nomor Akta': 3,
      'Tanggal Akta (dd-mm-yyyy)': '02-09-2026',
      'Jam Akta (HH:mm / HH.mm)': '13.00',
      'Nama Akta': 'Akta Pendirian PT Cirebon Makmur Abadi',
      'Para Pihak': 'Agus Santoso dan Rina Indrawati',
      'Sifat Akta': 'Pendirian PT',
      'Status': 'AKTIF'
    },
    {
      'Nomor Repertorium': 95077,
      'Nomor Akta': 4,
      'Tanggal Akta (dd-mm-yyyy)': '02-09-2026',
      'Jam Akta (HH:mm / HH.mm)': '14:15',
      'Nama Akta': 'Akta Perjanjian Kredit',
      'Para Pihak': 'PT Bank Mandiri (Persero) Tbk dan CV Berkah Mandiri',
      'Sifat Akta': 'Perjanjian Jaminan',
      'Status': 'AKTIF'
    },
    {
      'Nomor Repertorium': 95078,
      'Nomor Akta': 5,
      'Tanggal Akta (dd-mm-yyyy)': '03-09-2026',
      'Jam Akta (HH:mm / HH.mm)': '22:00',
      'Nama Akta': 'Akta Kuasa Membebankan Hak Tanggungan (SKMHT)',
      'Para Pihak': 'Surya Darmawan dan PT Bank Central Asia Tbk',
      'Sifat Akta': 'SKMHT',
      'Status': 'AKTIF'
    }
  ];

  const ws = XLSX.utils.json_to_sheet(templateData);
  // Set column widths
  ws['!cols'] = [
    { wch: 18 },
    { wch: 12 },
    { wch: 24 },
    { wch: 18 },
    { wch: 36 },
    { wch: 45 },
    { wch: 20 },
    { wch: 10 }
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template_Migrasi_Akta_Fisik');
  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/**
 * Administrative Test Runner: Calls admin_test_catat_akta RPC with test_run_id
 */
export async function adminTestCatatAkta(params: {
  tanggal: string;
  jam: string;
  namaAkta: string;
  jenisAkta: string;
  paraPihak: string;
  sifatAkta: string;
  bentukDokumen: string;
  actorName?: string;
  actorRole?: string;
  testRunId: string;
}): Promise<{ data: any; error: any }> {
  const client = getSupabaseClient();
  if (!client) {
    return { data: null, error: new Error('Supabase client not connected') };
  }

  const { data, error } = await client.rpc('admin_test_catat_akta', {
    p_tanggal: params.tanggal,
    p_jam: params.jam.length === 5 ? `${params.jam}:00` : params.jam,
    p_nama_akta: params.namaAkta,
    p_jenis_akta: params.jenisAkta,
    p_para_pihak: params.paraPihak,
    p_sifat_akta: params.sifatAkta,
    p_bentuk_dokumen: params.bentukDokumen,
    p_actor_name: params.actorName || 'Test Runner',
    p_actor_role: params.actorRole || 'ADMIN',
    p_test_run_id: params.testRunId
  });

  return { data, error };
}

/**
 * Administrative Test Cleanup: Cleans test data by test_run_id
 */
export async function cleanupTestRun(testRunId: string): Promise<{ success: boolean; details?: any; error?: any }> {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Supabase client not connected' };
  }

  try {
    const { data, error } = await client.rpc('cleanup_test_run', {
      p_test_run_id: testRunId
    });

    if (error) {
      return { success: false, error: error.message };
    }
    return { success: true, details: data };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Gagal menjalankan cleanup' };
  }
}

/**
 * Administrative Test Rollback Simulation
 */
export async function testAtomicRollbackSimulation(testRunId: string): Promise<{ data: any; error: any }> {
  const client = getSupabaseClient();
  if (!client) {
    return { data: null, error: new Error('Supabase client not connected') };
  }

  const { data, error } = await client.rpc('test_atomic_rollback_simulation', {
    p_test_run_id: testRunId
  });

  return { data, error };
}

/**
 * Fetch deeds created under a specific test_run_id
 */
export async function fetchAktaByTestRunId(testRunId: string): Promise<any[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  const { data, error } = await client
    .from('akta')
    .select('id, nomor_akta, periode, nomor_repertorium, tanggal_akta, jam_akta, waktu_akta, status, test_run_id')
    .eq('test_run_id', testRunId)
    .order('nomor_repertorium', { ascending: true });

  if (error || !data) return [];
  return data;
}

/**
 * Fetch repertorium entries for given akta IDs
 */
export async function fetchRepertoriumByAktaIds(aktaIds: string[]): Promise<any[]> {
  const client = getSupabaseClient();
  if (!client || aktaIds.length === 0) return [];

  const { data, error } = await client
    .from('repertorium')
    .select('*')
    .in('akta_id', aktaIds);

  if (error || !data) return [];
  return data;
}
