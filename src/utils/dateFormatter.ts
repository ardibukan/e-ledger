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
 * Sanitizes time input (HH:mm) between 00:00 and 23:59
 */
export function sanitizeTime(rawTime: string | null | undefined): { isValid: boolean; formatted: string; hours: number; minutes: number } {
  if (!rawTime) return { isValid: false, formatted: '09:00', hours: 9, minutes: 0 };
  let s = String(rawTime).trim().replace(/[^\d:]/g, '');
  
  let h = 9;
  let m = 0;

  if (s.includes(':')) {
    const parts = s.split(':');
    h = parseInt(parts[0], 10) || 0;
    m = parseInt(parts[1], 10) || 0;
  } else if (s.length >= 3) {
    // e.g. 930 -> 09:30 or 1430 -> 14:30
    if (s.length === 3) {
      h = parseInt(s.slice(0, 1), 10) || 0;
      m = parseInt(s.slice(1), 10) || 0;
    } else {
      h = parseInt(s.slice(0, 2), 10) || 0;
      m = parseInt(s.slice(2, 4), 10) || 0;
    }
  } else if (s.length > 0) {
    h = parseInt(s, 10) || 0;
    m = 0;
  }

  // Clamp hours 0-23
  if (h < 0) h = 0;
  if (h > 23) h = 23;

  // Clamp minutes 0-59
  if (m < 0) m = 0;
  if (m > 59) m = 59;

  const formatted = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  return {
    isValid: true,
    formatted,
    hours: h,
    minutes: m
  };
}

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

export function formatTimeWIB(timeStr: string | null | undefined): string {
  if (!timeStr) return '-';
  const clean = timeStr.includes('T') ? timeStr.split('T')[1].substring(0, 5) : timeStr.substring(0, 5);
  return `${clean} WIB`;
}

export function formatDateTimeWIB(timestampStr: string | null | undefined): string {
  if (!timestampStr) return '-';
  const [datePart, timePart] = timestampStr.includes('T') 
    ? timestampStr.split('T') 
    : timestampStr.split(' ');
  return `${formatDateIndo(datePart)}, ${timePart ? timePart.substring(0, 5) : ''} WIB`;
}

export function getPeriodeMonth(dateStr: string): string {
  const iso = parseDateIdToIso(dateStr);
  const parts = iso.split('-');
  if (parts.length >= 2) {
    return `${parts[0]}-${parts[1].padStart(2, '0')}-01`;
  }
  return dateStr;
}

export function formatPeriodeNama(dateStr: string): string {
  if (!dateStr) return '';
  const iso = parseDateIdToIso(dateStr);
  const parts = iso.split('-');
  if (parts.length < 2) return dateStr;
  const year = parts[0];
  const monthIdx = parseInt(parts[1], 10) - 1;
  return `${BULAN_INDO[monthIdx] || ''} ${year}`;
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