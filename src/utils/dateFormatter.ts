const BULAN_INDO = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

export function formatDateIndo(dateStr: string | null | undefined): string {
  if (!dateStr) return '-';
  const cleanDate = dateStr.includes('T') ? dateStr.split('T')[0] : dateStr;
  const parts = cleanDate.split('-');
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
  const cleanDate = dateStr.includes('T') ? dateStr.split('T')[0] : dateStr;
  const parts = cleanDate.split('-');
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
  const clean = dateStr.includes('T') ? dateStr.split('T')[0] : dateStr;
  const parts = clean.split('-');
  return `${parts[0]}-${parts[1]}-01`;
}

export function formatPeriodeNama(dateStr: string): string {
  const clean = dateStr.includes('T') ? dateStr.split('T')[0] : dateStr;
  const parts = clean.split('-');
  if (parts.length < 2) return dateStr;
  const monthIdx = parseInt(parts[1], 10) - 1;
  return `${BULAN_INDO[monthIdx] || ''} ${parts[0]}`;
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