// Daftar singkatan baku hukum & badan usaha yang wajib huruf kapital penuh
const UPPERCASE_ACRONYMS = new Set([
  'PT', 'CV', 'UD', 'FA', 'PD', 'KOPERASI', 'BUMN', 'BUMD', 'Tbk', // Tbk ditangani terpisah
  'RUPS', 'RUPSLB', 'PKPS', 'PPJB', 'PJB', 'AJB', 'APHT', 'SKMHT',
  'SHM', 'SHGB', 'SHGU', 'SHP', 'HGB', 'HGU', 'IMB', 'PBG', 'SLF',
  'NIB', 'NPWP', 'KTP', 'KK', 'SK', 'BAP', 'MOU', 'SPK', 'KPR', 'Kredit',
  'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'
]);

// Kata hubung & kata depan yang tetap huruf kecil (kecuali di awal kalimat)
const LOWERCASE_PARTICLES = new Set([
  'dan', 'atau', 'yang', 'di', 'ke', 'dari', 'pada', 'dalam',
  'atas', 'untuk', 'dengan', 'tentang', 'serta', 'oleh', 'sebagai'
]);

export function formatDeedTitleCase(raw: string): string {
  if (!raw) return '';

  // 1. Rapikan spasi ganda berlebih
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';

  return cleaned
    .split(' ')
    .map((word, index) => {
      // Pisahkan tanda baca di awal/akhir kata (misal tanda kurung: "(RUPS)" atau koma)
      const match = word.match(/^([^a-zA-Z0-9]*)([a-zA-Z0-9.-]+)([^a-zA-Z0-9]*)$/);
      if (!match) return word;

      const [, prefix, core, suffix] = match;
      const upperCore = core.toUpperCase();
      const lowerCore = core.toLowerCase();

      // Kasus khusus "Tbk"
      if (lowerCore === 'tbk') {
        return `${prefix}Tbk${suffix}`;
      }

      // 1. Pertahankan singkatan baku (PT, CV, RUPS, PPJB, Romawi, dll.)
      if (UPPERCASE_ACRONYMS.has(upperCore)) {
        return `${prefix}${upperCore}${suffix}`;
      }

      // 2. Kata hubung/depan di tengah kalimat tetap huruf kecil
      if (index > 0 && LOWERCASE_PARTICLES.has(lowerCore)) {
        return `${prefix}${lowerCore}${suffix}`;
      }

      // 3. Default: Kapital di huruf pertama saja (Capitalize Each Word)
      const capitalized = lowerCore.charAt(0).toUpperCase() + lowerCore.slice(1);
      return `${prefix}${capitalized}${suffix}`;
    })
    .join(' ');
}