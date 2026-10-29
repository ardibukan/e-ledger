const SATUAN = ['', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh', 'Delapan', 'Sembilan', 'Sepuluh', 'Sebelas'];

export function numberToWords(n: number): string {
  if (n < 12) {
    return SATUAN[n];
  } else if (n < 20) {
    return `${SATUAN[n - 10]} Belas`;
  } else if (n < 100) {
    const tens = Math.floor(n / 10);
    const rest = n % 10;
    return `${SATUAN[tens]} Puluh${rest ? ' ' + SATUAN[rest] : ''}`;
  } else if (n < 200) {
    const rest = n - 100;
    return `Seratus${rest ? ' ' + numberToWords(rest) : ''}`;
  } else if (n < 1000) {
    const hundreds = Math.floor(n / 100);
    const rest = n % 100;
    return `${SATUAN[hundreds]} Ratus${rest ? ' ' + numberToWords(rest) : ''}`;
  }
  return String(n);
}

export function formatSpelledPage(pageNo: number): string {
  if (pageNo <= 0) return 'Halaman Nol';
  if (pageNo === 1) return 'Halaman Pertama';
  const words = numberToWords(pageNo);
  return `Halaman Ke${words.toLowerCase()}`;
}

export function spellDay(dateString: string): string {
  // Mendukung format ISO (YYYY-MM-DD) atau parser Date standar
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return 'Hari Ini'; // Fallback jika string bukan date parsable

  const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  return days[date.getDay()];
}

export function formatParaPihakMultilist(input: string): string {
  if (!input) return '-';

  const lines = input
    .split(/\r?\n/)
    .map(s => s.trim())
    .filter(Boolean);

  return lines
    .map(line => {
      // Cek apakah baris diawali angka + titik/kurung (misal: "1.", "2.", "2.Rahma")
      const isMainParty = /^\d+[\.\)]/.test(line);

      if (isMainParty) {
        // Pastikan ada spasi setelah titik nomor urut (misal: "2.Rahma" -> "2. Rahma")
        return line.replace(/^(\d+)[\.\)]\s*/, '$1. ');
      } else {
        // Baris turunan/pasangan: beri inden 3 spasi di depan
        return `\u00A0\u00A0\u00A0\u00A0${line}`;
      }
    })
    .join('\n');
}