// src/utils/textMatch.ts
// Menormalisasi teks input maupun kata kunci kamus agar konsisten
export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const stripAktaPrefix = (n: string) => n.replace(/^(akta\s+)+/, '');
export const normalizeDictKey = (v: string) => stripAktaPrefix(normalizeText(v));

export interface Span { start: number; end: number }
const tokenCache = new Map<string, string[]>();

export function tokenize(rawPhrase: string): string[] {
  let tokens = tokenCache.get(rawPhrase);
  if (!tokens) {
    const normalized = normalizeText(rawPhrase);
    tokens = normalized ? normalized.split(' ') : [];
    tokenCache.set(rawPhrase, tokens);
  }
  return tokens;
}

// Cache per string frasa. Tidak bergantung pada versi kamus,
// sehingga tidak perlu invalidasi saat aturan kustom berubah.
const canonicalKeyCache = new Map<string, string>();

export function canonicalKey(rawCanonical: string): string {
  let key = canonicalKeyCache.get(rawCanonical);
  if (key === undefined) {
    key = normalizeText(rawCanonical).replace(/^(akta\s+)+/, '');
    canonicalKeyCache.set(rawCanonical, key);
  }
  return key;
}

// Semua kemunculan frasa sebagai urutan token utuh (setara word boundary).
export function findSpans(titleTokens: string[], rawPhrase: string): Span[] {
  const phrase = tokenize(rawPhrase);
  if (phrase.length === 0) return [];

  const spans: Span[] = [];
  for (let i = 0; i + phrase.length <= titleTokens.length; i++) {
    let matched = true;
    for (let j = 0; j < phrase.length; j++) {
      if (titleTokens[i + j] !== phrase[j]) {
        matched = false;
        break;
      }
    }
    if (matched) spans.push({ start: i, end: i + phrase.length });
  }
  return spans;
}

export function containsPhrase(titleTokens: string[], rawPhrase: string): boolean {
  return findSpans(titleTokens, rawPhrase).length > 0;
}
