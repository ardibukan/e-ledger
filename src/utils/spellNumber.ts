const SATUAN = ['', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh', 'Delapan', 'Sembilan', 'Sepuluh', 'Sebelas'];

function numberToWords(n: number): string {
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
