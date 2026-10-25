import { AktaInput } from '../types';

export interface ValidationCheckResult {
  valid: boolean;
  code?: 'E-KRONO-01' | 'E-KRONO-02' | 'E-DUP-01' | 'E-FIELD-01' | 'E-BATCH-LIMIT';
  message: string;
  comparisonDetails?: {
    lastTimestamp?: string;
    newTimestamp?: string;
    diffMinutes?: number;
  };
}

/**
 * Combines date ('YYYY-MM-DD') and time ('HH:mm', 'HH.mm', or 'HH:mm:ss') into ISO-like string
 */
export function combineDateTime(date: string, time: string): string {
  const normTime = String(time || '').trim().replace(/\./g, ':');
  const cleanTime = normTime.length === 5 ? `${normTime}:00` : normTime;
  return `${date}T${cleanTime}`;
}

/**
 * Validates new deed time vs last committed deed time according to BR-05 and BR-06
 */
export function validateChronology(
  newDate: string,
  newTime: string,
  lastCommittedTimestamp: string | null | undefined
): ValidationCheckResult {
  if (!newDate || !newTime) {
    return {
      valid: false,
      code: 'E-FIELD-01',
      message: 'Tanggal akta dan jam akta wajib diisi.'
    };
  }

  const newDateTimeStr = combineDateTime(newDate, newTime);
  const newTimeMs = new Date(newDateTimeStr).getTime();

  if (isNaN(newTimeMs)) {
    return {
      valid: false,
      code: 'E-FIELD-01',
      message: 'Format tanggal atau jam akta tidak valid.'
    };
  }

  if (!lastCommittedTimestamp) {
    return { valid: true, message: 'Valid: Tidak ada akta pembanding sebelumnya.' };
  }

  const lastTimeMs = new Date(lastCommittedTimestamp).getTime();
  if (isNaN(lastTimeMs)) {
    return { valid: true, message: 'Valid.' };
  }

  // BR-06: Waktu akta baru tidak boleh lebih awal atau sama dengan akta terakhir yang committed
  if (newTimeMs <= lastTimeMs) {
    return {
      valid: false,
      code: 'E-KRONO-01',
      message: `E-KRONO-01: Waktu akta (${newDate} ${newTime} WIB) tidak boleh lebih awal atau sama dengan akta terakhir (${lastCommittedTimestamp.replace('T', ' ')} WIB). Pencatatan terlambat ditolak (BR-06).`,
      comparisonDetails: {
        lastTimestamp: lastCommittedTimestamp,
        newTimestamp: newDateTimeStr,
        diffMinutes: Math.round((newTimeMs - lastTimeMs) / 60000)
      }
    };
  }

  // BR-05: Untuk akta pada tanggal yang sama, selisih waktu minimal 15 menit
  const lastDateOnly = lastCommittedTimestamp.split('T')[0];
  if (newDate === lastDateOnly) {
    const diffMinutes = (newTimeMs - lastTimeMs) / (1000 * 60);
    if (diffMinutes < 15) {
      return {
        valid: false,
        code: 'E-KRONO-02',
        message: `E-KRONO-02: Interval antara dua akta berurutan pada tanggal yang sama minimal 15 menit. Selisih saat ini: ${Math.round(diffMinutes)} menit dari akta sebelumnya (${lastCommittedTimestamp.split('T')[1].substring(0, 5)} WIB).`,
        comparisonDetails: {
          lastTimestamp: lastCommittedTimestamp,
          newTimestamp: newDateTimeStr,
          diffMinutes: Math.round(diffMinutes)
        }
      };
    }
  }

  return { valid: true, message: 'Validasi kronologi berhasil.' };
}

/**
 * Validates batch items: count <= 20, internal chronological order, internal duplicates, and vs last committed
 */
export function validateBatchRows(
  rows: AktaInput[],
  lastCommittedTimestamp: string | null | undefined
): {
  isAllValid: boolean;
  rowResults: { rowNo: number; result: ValidationCheckResult }[];
  sortedRows: { originalIndex: number; data: AktaInput; timeMs: number }[];
} {
  const rowResults: { rowNo: number; result: ValidationCheckResult }[] = [];

  if (rows.length > 20) {
    const errorResult: ValidationCheckResult = {
      valid: false,
      code: 'E-BATCH-LIMIT',
      message: `Jumlah akta dalam satu batch melebihi batas maksimal 20 akta (terdapat ${rows.length} akta).`
    };
    return {
      isAllValid: false,
      rowResults: rows.map((_, i) => ({ rowNo: i + 1, result: errorResult })),
      sortedRows: []
    };
  }

  // Prepare with timestamps
  const prepared = rows.map((row, idx) => {
    const dt = combineDateTime(row.tanggal_akta, row.jam_akta);
    const ms = new Date(dt).getTime();
    return {
      originalIndex: idx,
      data: row,
      timeMs: ms,
      dateTimeStr: dt
    };
  });

  // Sort chronologically (SRS 3.5: Data batch diurutkan secara kronologis lebih dahulu)
  prepared.sort((a, b) => a.timeMs - b.timeMs);

  let currentLastTimestamp = lastCommittedTimestamp;
  const seenIdentities = new Set<string>();

  for (let i = 0; i < prepared.length; i++) {
    const item = prepared[i];
    const rowNo = item.originalIndex + 1;
    const { data } = item;

    // Check mandatory fields
    if (!data.nama_akta || !data.tanggal_akta || !data.jam_akta || !data.para_pihak) {
      rowResults.push({
        rowNo,
        result: {
          valid: false,
          code: 'E-FIELD-01',
          message: 'Kolom nama akta, tanggal, jam, dan para pihak wajib diisi.'
        }
      });
      continue;
    }

    // E-DUP-01: Cek duplikasi waktu akta dalam satu batch (tanpa merujuk judul maupun para pihak)
    const normalizedTime = (data.jam_akta || '').trim().replace(/\./g, ':');
    const identityKey = `${data.tanggal_akta}|${normalizedTime}`;
    if (seenIdentities.has(identityKey)) {
      rowResults.push({
        rowNo,
        result: {
          valid: false,
          code: 'E-DUP-01',
          message: `E-DUP-01: Akta duplikat terdeteksi pada baris lain dengan tanggal dan jam akta yang sama (${data.tanggal_akta} ${data.jam_akta}).`
        }
      });
      continue;
    }
    seenIdentities.add(identityKey);

    // Validate chronology vs currentLastTimestamp
    const chronoCheck = validateChronology(data.tanggal_akta, data.jam_akta, currentLastTimestamp);
    if (!chronoCheck.valid) {
      rowResults.push({
        rowNo,
        result: chronoCheck
      });
    } else {
      rowResults.push({
        rowNo,
        result: { valid: true, message: 'Valid' }
      });
      currentLastTimestamp = item.dateTimeStr;
    }
  }

  const isAllValid = rowResults.every(r => r.result.valid);

  return {
    isAllValid,
    rowResults,
    sortedRows: prepared
  };
}