import * as XLSX from 'xlsx';

export const BULAN_INDO = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
}

export function getDaysInMonth(year: number, month: number): number {
  if (month < 1 || month > 12) return 31;
  const daysMap = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return daysMap[month - 1];
}

export interface SanitizedDateResult {
  isValid: boolean;
  iso: string; // 'yyyy-mm-dd'
  ddMmYyyy: string; // 'dd-mm-yyyy'
  day: number;
  month: number;
  year: number;
  error?: string;
}

/**
 * Safely parses any Excel date value (numeric Excel serial, Date object, or text string)
 * into a verified YYYY-MM-DD ISO date string without any timezone drift or DST rollback.
 * Mengatasi masalah tanggal Excel mundur 1 hari pada zona waktu Indonesia (WIB) atau DST.
 */
export function parseExcelDateToIso(rawDate: any): string {
  if (rawDate === null || rawDate === undefined || rawDate === '') {
    return '';
  }

  // 1. Numeric Excel date serial (e.g. 46293 for 28-09-2026, 46294 for 29-09-2026)
  if (typeof rawDate === 'number' && rawDate > 1000 && rawDate < 100000) {
    try {
      const parsed = XLSX.SSF.parse_date_code(rawDate);
      if (parsed && parsed.y && parsed.m && parsed.d) {
        const yyyy = String(parsed.y);
        const mm = String(parsed.m).padStart(2, '0');
        const dd = String(parsed.d).padStart(2, '0');
        return `${yyyy}-${mm}-${dd}`;
      }
    } catch {
      // Fallback
    }
  }

  // 1b. Stringified numeric Excel date serial (e.g. "46293" or "46293.5")
  if (typeof rawDate === 'string' && /^\d{5}(\.\d+)?$/.test(rawDate.trim())) {
    const num = Number(rawDate.trim());
    if (num > 1000 && num < 100000) {
      try {
        const parsed = XLSX.SSF.parse_date_code(num);
        if (parsed && parsed.y && parsed.m && parsed.d) {
          const yyyy = String(parsed.y);
          const mm = String(parsed.m).padStart(2, '0');
          const dd = String(parsed.d).padStart(2, '0');
          return `${yyyy}-${mm}-${dd}`;
        }
      } catch {
        // Fallback
      }
    }
  }

  // 2. JavaScript Date object (SheetJS generates UTC dates; use UTC methods to prevent local timezone rollback!)
  if (rawDate instanceof Date) {
    const yyyy = rawDate.getUTCFullYear();
    const mm = String(rawDate.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(rawDate.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  // 3. String date: e.g. "28-09-2026", "28/09/2026", "2026-09-28"
  const cleanStr = String(rawDate).trim();
  if (cleanStr) {
    const sanitized = sanitizeAndValidateDate(cleanStr);
    if (sanitized.isValid) {
      return sanitized.iso;
    }
    return parseDateIdToIso(cleanStr);
  }

  return '';
}

/**
 * Converts any Excel date value to dd-mm-yyyy format (Indonesian standard)
 */
export function parseExcelDateToId(rawDate: any): string {
  const iso = parseExcelDateToIso(rawDate);
  if (!iso) return '';
  const parts = iso.split('-');
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return iso;
}

/**
 * Safely parses any Excel time value (fraction, Date object, or text string) to HH:mm.
 * Mendukung format waktu titik (13.00, 13.00.00, 09.30) maupun format titik dua (22:00, 22:00:00, 09:30).
 */
export function parseExcelTimeToFormat(rawJam: any): string {
  if (rawJam === null || rawJam === undefined || rawJam === '') {
    return '10:00';
  }

  // 1. Numeric Excel time
  if (typeof rawJam === 'number') {
    // 1a. Serial fraction of a 24h day (e.g., 0.5416667 for 13:00, 0.9166667 for 22:00)
    if (rawJam >= 0 && rawJam < 1) {
      try {
        const parsed = XLSX.SSF.parse_date_code(rawJam);
        const h = String(parsed.H || 0).padStart(2, '0');
        const m = String(parsed.M || 0).padStart(2, '0');
        return `${h}:${m}`;
      } catch {
        const totalMinutes = Math.round(rawJam * 24 * 60);
        const h = Math.floor(totalMinutes / 60) % 24;
        const m = totalMinutes % 60;
        return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      }
    } else if (rawJam >= 1 && rawJam <= 24) {
      // 1b. Number entered as hours with optional decimal (e.g. 13 for 13:00, 13.3 for 13.30, 22 for 22:00)
      const h = Math.floor(rawJam);
      const dec = Number((rawJam - h).toFixed(4));
      if (dec === 0) {
        return `${String(h).padStart(2, '0')}:00`;
      }
      // When 13.30 is entered into an unformatted Excel cell, Excel stores 13.3 (dec = 0.3 -> 30 mins)
      const minFromDec = Math.round(dec * 100);
      if (minFromDec < 60) {
        return `${String(h).padStart(2, '0')}:${String(minFromDec).padStart(2, '0')}`;
      }
      const m = Math.round(dec * 60);
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    } else if (rawJam >= 100 && rawJam <= 2400) {
      // 1c. Military / 4-digit notation (e.g. 1300 -> 13:00, 930 -> 09:30)
      const s = String(Math.floor(rawJam)).padStart(4, '0');
      return `${s.slice(0, 2)}:${s.slice(2)}`;
    }
  }

  // 2. JavaScript Date object
  if (rawJam instanceof Date) {
    const h = String(rawJam.getUTCHours()).padStart(2, '0');
    const m = String(rawJam.getUTCMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  }

  // 3. String representation
  let s = String(rawJam).trim();
  // Strip common prefix/suffixes (e.g. "pukul", "jam", "WIB", "WITA", "WIT")
  s = s.replace(/^(pukul|jam)\s*/i, '');
  s = s.replace(/\s*(wib|wita|wit)$/i, '').trim();

  // Gantikan semua pemisah titik menjadi titik dua (misal: "13.00" -> "13:00", "22.00" -> "22:00", "13.00.00" -> "13:00:00")
  s = s.replace(/\./g, ':');

  if (s.includes(':')) {
    const parts = s.split(':').map((p) => p.trim());
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    const validH = isNaN(h) ? 10 : Math.min(23, Math.max(0, h));
    const validM = isNaN(m) ? 0 : Math.min(59, Math.max(0, m));
    return `${String(validH).padStart(2, '0')}:${String(validM).padStart(2, '0')}`;
  } else if (/^\d{3,4}$/.test(s)) {
    if (s.length === 3) {
      const h = parseInt(s.slice(0, 1), 10) || 0;
      const m = parseInt(s.slice(1), 10) || 0;
      return `${String(Math.min(23, Math.max(0, h))).padStart(2, '0')}:${String(Math.min(59, Math.max(0, m))).padStart(2, '0')}`;
    } else {
      const h = parseInt(s.slice(0, 2), 10) || 0;
      const m = parseInt(s.slice(2, 4), 10) || 0;
      return `${String(Math.min(23, Math.max(0, h))).padStart(2, '0')}:${String(Math.min(59, Math.max(0, m))).padStart(2, '0')}`;
    }
  } else if (/^\d{1,2}$/.test(s)) {
    const h = parseInt(s, 10) || 0;
    return `${String(Math.min(23, Math.max(0, h))).padStart(2, '0')}:00`;
  }

  return s || '10:00';
}

/**
 * Sanitizes any raw date string and returns guaranteed valid day, month, and year
 */
export function sanitizeAndValidateDate(rawDate: string | null | undefined): SanitizedDateResult {
  const fallbackToday = getTodayDateString();
  const [fYear, fMonth, fDay] = fallbackToday.split('-').map(Number);
  const fallbackRes: SanitizedDateResult = {
    isValid: false,
    iso: fallbackToday,
    ddMmYyyy: `${String(fDay).padStart(2, '0')}-${String(fMonth).padStart(2, '0')}-${fYear}`,
    day: fDay,
    month: fMonth,
    year: fYear,
    error: 'Format tanggal tidak dikenali'
  };

  if (!rawDate) return fallbackRes;
  const clean = String(rawDate).trim().split('T')[0].replace(/[^\d\-/.]/g, '');
  if (!clean) return fallbackRes;

  let d = 0;
  let m = 0;
  let y = 0;

  // Check delimiter
  const delimiter = clean.includes('-') ? '-' : clean.includes('/') ? '/' : clean.includes('.') ? '.' : '';

  if (delimiter) {
    const parts = clean.split(delimiter).filter(Boolean);
    if (parts.length === 3) {
      if (parts[0].length === 4) {
        // yyyy-mm-dd
        y = parseInt(parts[0], 10);
        m = parseInt(parts[1], 10);
        d = parseInt(parts[2], 10);
      } else {
        // dd-mm-yyyy
        d = parseInt(parts[0], 10);
        m = parseInt(parts[1], 10);
        y = parseInt(parts[2], 10);
      }
    } else if (parts.length === 2) {
      if (parts[0].length === 4) {
        // yyyy-mm
        y = parseInt(parts[0], 10);
        m = parseInt(parts[1], 10);
        d = 1;
      } else {
        // mm-yyyy
        m = parseInt(parts[0], 10);
        y = parseInt(parts[1], 10);
        d = 1;
      }
    }
  } else if (/^\d{8}$/.test(clean)) {
    // 8 digits: ddmmyyyy or yyyymmdd
    if (parseInt(clean.slice(0, 4), 10) > 1900) {
      // yyyymmdd
      y = parseInt(clean.slice(0, 4), 10);
      m = parseInt(clean.slice(4, 6), 10);
      d = parseInt(clean.slice(6, 8), 10);
    } else {
      // ddmmyyyy
      d = parseInt(clean.slice(0, 2), 10);
      m = parseInt(clean.slice(2, 4), 10);
      y = parseInt(clean.slice(4, 8), 10);
    }
  }

  // Handle 2-digit year (e.g. 26 -> 2026)
  if (y > 0 && y < 100) {
    y += 2000;
  }

  // Sanitize year range
  if (isNaN(y) || y < 1900 || y > 2100) {
    return { ...fallbackRes, error: 'Tahun harus antara 1900 s/d 2100' };
  }

  // Sanitize month range (1 - 12)
  if (isNaN(m) || m < 1) m = 1;
  if (m > 12) m = 12;

  // Sanitize day according to calendar month and leap year
  const maxDays = getDaysInMonth(y, m);
  if (isNaN(d) || d < 1) d = 1;
  if (d > maxDays) d = maxDays;

  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const ddMmYyyy = `${String(d).padStart(2, '0')}-${String(m).padStart(2, '0')}-${y}`;

  return {
    isValid: true,
    iso,
    ddMmYyyy,
    day: d,
    month: m,
    year: y
  };
}

/**
 * Parses dd-mm-yyyy or dd/mm/yyyy or yyyy-mm-dd into standard ISO yyyy-mm-dd
 * with calendar validation.
 */
export function parseDateIdToIso(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  const sanitized = sanitizeAndValidateDate(dateStr);
  return sanitized.iso;
}

/**
 * Converts ISO yyyy-mm-dd or any date to Indonesian standard dd-mm-yyyy
 */
export function formatDateToId(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  const sanitized = sanitizeAndValidateDate(dateStr);
  return sanitized.ddMmYyyy;
}

/**
 * Sanitizes time input supporting both colon (HH:mm) and dot (HH.mm) formats
 * between 00:00 and 23:59.
 * Contoh input yang didukung: "13.00", "22:00", "09.30", "09:30", "13.00.00", "1300", "13.00 WIB".
 */
export function sanitizeTime(rawTime: string | null | undefined): {
  isValid: boolean;
  formatted: string;
  hours: number;
  minutes: number;
  error?: string;
} {
  if (rawTime === null || rawTime === undefined || String(rawTime).trim() === '') {
    return { isValid: false, formatted: '09:00', hours: 9, minutes: 0, error: 'Waktu belum diisi' };
  }

  let s = String(rawTime).trim();
  s = s.replace(/^(pukul|jam)\s*/i, '');
  s = s.replace(/\s*(wib|wita|wit)$/i, '').trim();

  // Gantikan pemisah titik menjadi titik dua (misal: "13.00" -> "13:00", "22.00" -> "22:00")
  s = s.replace(/\./g, ':');

  let h = -1;
  let m = -1;

  if (s.includes(':')) {
    const parts = s.split(':').map((p) => p.trim());
    if (parts.length >= 2 && parts[0] !== '' && parts[1] !== '') {
      const parsedH = parseInt(parts[0], 10);
      const parsedM = parseInt(parts[1], 10);
      if (!isNaN(parsedH) && !isNaN(parsedM)) {
        h = parsedH;
        m = parsedM;
      }
    }
  } else if (/^\d{3,4}$/.test(s)) {
    if (s.length === 3) {
      h = parseInt(s.slice(0, 1), 10);
      m = parseInt(s.slice(1), 10);
    } else {
      h = parseInt(s.slice(0, 2), 10);
      m = parseInt(s.slice(2, 4), 10);
    }
  } else if (/^\d{1,2}$/.test(s)) {
    h = parseInt(s, 10);
    m = 0;
  }

  if (h === -1 || m === -1 || isNaN(h) || isNaN(m)) {
    return {
      isValid: false,
      formatted: '09:00',
      hours: 9,
      minutes: 0,
      error: `Format waktu tidak dikenali: "${rawTime}". Gunakan format 13.00 atau 22:00`
    };
  }

  // Validate hours range 0-23 and minutes range 0-59
  if (h < 0 || h > 23 || m < 0 || m > 59) {
    return {
      isValid: false,
      formatted: `${String(Math.min(23, Math.max(0, h))).padStart(2, '0')}:${String(Math.min(59, Math.max(0, m))).padStart(2, '0')}`,
      hours: h,
      minutes: m,
      error: `Nilai jam (${h}) atau menit (${m}) di luar batas wajar (00:00 s/d 23:59)`
    };
  }

  const formatted = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  return {
    isValid: true,
    formatted,
    hours: h,
    minutes: m
  };
}

/**
 * Format tanggal tanpa leading zero (misal: "5 Oktober 2026")
 */
export function formatDateIndo(dateStr: string | null | undefined): string {
  if (!dateStr) return '-';
  const iso = parseDateIdToIso(dateStr);
  const parts = iso.split('-');
  if (parts.length !== 3) return dateStr;
  const year = parts[0];
  const monthIdx = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);
  return `${day} ${BULAN_INDO[monthIdx] || ''} ${year}`;
}

/**
 * Format tanggal Indonesia lengkap dengan 2 digit hari (misal: "01 Oktober 2026")
 */
export function formatDateIndoFull(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  const iso = parseDateIdToIso(dateStr);
  const parts = iso.split('-');
  if (parts.length !== 3) return dateStr;
  const year = parts[0];
  const monthIdx = parseInt(parts[1], 10) - 1;
  const day = String(parseInt(parts[2], 10)).padStart(2, '0');
  return `${day} ${BULAN_INDO[monthIdx] || ''} ${year}`;
}

/**
 * Format tanggal numerik (Contoh: "26-10-2026")
 */
export function formatDateNumeric(dateStr: string | null | undefined): string {
  if (!dateStr) return '-';
  const iso = parseDateIdToIso(dateStr);
  const parts = iso.split('-');
  if (parts.length !== 3) return dateStr;

  const [year, month, day] = parts;
  return `${day.padStart(2, '0')}-${month.padStart(2, '0')}-${year}`;
}

export function formatTimeWIB(timeStr: string | null | undefined): string {
  if (!timeStr) return '-';
  const clean = timeStr.includes('T') ? timeStr.split('T')[1].substring(0, 5) : timeStr.substring(0, 5);
  return `${clean} WIB`;
}

/**
 * Mengonversi timestamp (ISO/UTC/Date/Postgres) ke format waktu Indonesia (ID / WIB).
 * Contoh output: "21 Oktober 2026, 20:35:10 WIB" atau tanpa detik: "21 Oktober 2026, 20:35 WIB"
 */
export function formatDateTimeId(
  timestampStr: string | number | Date | null | undefined,
  includeSeconds: boolean = true
): string {
  if (!timestampStr) return '-';

  try {
    const dateObj = new Date(timestampStr);
    if (isNaN(dateObj.getTime())) {
      // Jika string waktu tidak valid untuk new Date, fallback ke pemisahan teks manual
      const str = String(timestampStr);
      const [dPart, tPart] = str.includes('T') ? str.split('T') : str.split(' ');
      const timeClean = tPart ? tPart.substring(0, includeSeconds ? 8 : 5) : '';
      return `${formatDateIndo(dPart)}${timeClean ? `, ${timeClean} WIB` : ''}`;
    }

    // Format dengan Intl zona Asia/Jakarta (WIB - UTC+7)
    const options: Intl.DateTimeFormatOptions = {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      ...(includeSeconds ? { second: '2-digit' } : {}),
      hour12: false
    };

    const parts = new Intl.DateTimeFormat('id-ID', options).formatToParts(dateObj);
    const day = parts.find(p => p.type === 'day')?.value || '';
    const month = parts.find(p => p.type === 'month')?.value || '';
    const year = parts.find(p => p.type === 'year')?.value || '';
    const hour = parts.find(p => p.type === 'hour')?.value || '00';
    const minute = parts.find(p => p.type === 'minute')?.value || '00';
    const second = parts.find(p => p.type === 'second')?.value;

    const timeStr = includeSeconds && second ? `${hour}:${minute}:${second}` : `${hour}:${minute}`;
    return `${day} ${month} ${year}, ${timeStr} WIB`;
  } catch {
    const str = String(timestampStr);
    const [dPart, tPart] = str.includes('T') ? str.split('T') : str.split(' ');
    return `${formatDateIndo(dPart)}${tPart ? `, ${tPart.substring(0, includeSeconds ? 8 : 5)} WIB` : ''}`;
  }
}

/**
 * Memecah hasil formatDateTimeId menjadi objek { date, time }
 */
export function splitDateTimeId(
  timestampStr: string | number | Date | null | undefined,
  includeSeconds: boolean = false
): { date: string; time: string } {
  const formatted = formatDateTimeId(timestampStr, includeSeconds);
  if (!formatted || formatted === '-') return { date: '-', time: '' };

  const [date, time] = formatted.split(', ');
  return { date: date || '', time: time || '' };
}

export function formatDateTimeWIB(timestampStr: string | null | undefined): string {
  return formatDateTimeId(timestampStr, false);
}

export function getPeriodeMonth(dateStr: string): string {
  const iso = parseDateIdToIso(dateStr);
  const parts = iso.split('-');
  if (parts.length >= 2) {
    return `${parts[0]}-${parts[1].padStart(2, '0')}-01`;
  }
  return dateStr;
}

export function formatPeriodeNama(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  const clean = String(dateStr).trim().split('T')[0];
  const parts = clean.split(/[-/]/);
  if (parts.length >= 2) {
    let yr = 0;
    let mo = 0;
    if (parts[0].length === 4) {
      yr = parseInt(parts[0], 10);
      mo = parseInt(parts[1], 10);
    } else if (parts[parts.length - 1].length === 4) {
      yr = parseInt(parts[parts.length - 1], 10);
      mo = parseInt(parts[parts.length - 2], 10);
    }
    if (yr >= 1900 && yr <= 2100 && mo >= 1 && mo <= 12) {
      return `${BULAN_INDO[mo - 1]} ${yr}`;
    }
  }
  const iso = parseDateIdToIso(dateStr);
  const isoParts = iso.split('-');
  if (isoParts.length >= 2) {
    const year = isoParts[0];
    const monthIdx = parseInt(isoParts[1], 10) - 1;
    if (monthIdx >= 0 && monthIdx < 12) {
      return `${BULAN_INDO[monthIdx] || ''} ${year}`;
    }
  }
  return String(dateStr);
}

export function getTodayDateString(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getCurrentTimeString(): string {
  const d = new Date();
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}