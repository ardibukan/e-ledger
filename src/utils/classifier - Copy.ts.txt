// utils/classifier.ts
import { DeedCategory, OutOfScopeReason } from '../types/deedCat';
import { getActiveDictionarySync } from '../services/dictionaryStore';
import { normalizeText, tokenize, findSpans, canonicalKey, containsPhrase } from './textMatch';
import { detectOutOfScope } from './outOfScope';

export type ClassificationStatus = 'AUTO' | 'REVIEW' | 'OUT_OF_SCOPE' | 'UNKNOWN';

export interface ClassificationAlternative {
  category: DeedCategory;
  score: number;
  confidence: number;
}

// Tambahkan di bagian interface utils/classifier.ts
export interface ClassifierOptions {
  autoMinScore?: number;
  autoMinConfidence?: number;
}

export interface ClassificationResult {
  category: DeedCategory | null;
  confidence: number;
  score: number;
  margin: number;
  matchedKeywords: string[];
  matchMethod: 'EXACT_CANONICAL' | 'SCORING_ENGINE' | 'FUZZY_CANONICAL' | 'OUT_OF_SCOPE_RULE' | 'NONE';
  status: ClassificationStatus;
  outOfScopeReason?: OutOfScopeReason;
  alternatives: ClassificationAlternative[];
}

const UNKNOWN_RESULT: ClassificationResult = {
  category: null,
  confidence: 0,
  score: 0,
  margin: 0,
  matchedKeywords: [],
  matchMethod: 'NONE',
  status: 'UNKNOWN',
  alternatives: [],
};
const unknownResult = (): ClassificationResult => ({
  ...UNKNOWN_RESULT,
  matchedKeywords: [],
  alternatives: [],
});

const SCORING_CONFIG = {
  uniqueBaseWeight: 50,
  uniqueWordBonus: 5,      // Bonus per kata tambahan untuk menghargai frasa yang lebih spesifik
  uniqueExtraCap: 15,      // Batas maksimal akumulasi jika ada lebih dari 1 unique identifier
  abbreviationBaseWeight: 40,
  abbreviationExtraCap: 10,
  supportingWeight: 10,
  supportingMaxMatches: 3, // Maksimal 30 poin dari supporting keywords
  autoMinScore: 50,        // Minimal skor untuk status AUTO (setara minimal 1 unique identifier)
  autoMinConfidence: 50,   // Minimal selisih margin relatif 50% terhadap runner-up
} as const;

const SINGLE_ENTITY_DESIGNATORS = new Set([
  'pt',
  'cv',
  'yayasan',
  'koperasi',
  'firma',
  'fa',
  'ud',
  'perkumpulan',
  'perumda',
  'perseroda',
]);

const ENTITY_SUFFIX_EXCEPTIONS = new Set([
  'perorangan',
  'tbk',
  'terbuka',
  'dan',
  'serta',
  'atau',
]);

// Memangkas nama pihak setelah kata "antara" atau nama diri setelah penanda badan usaha
// Contoh: "akta pendirian pt sewa mobil sejahtera" -> ["akta", "pendirian", "pt"]
const NAME_TAIL_CONJUNCTIONS = new Set(['dan', 'serta', 'sekaligus', 'beserta']);

function keepTailAfterConjunction(tokens: string[], cutAt: number): string[] {
  const j = tokens.findIndex((t, idx) => idx >= cutAt && NAME_TAIL_CONJUNCTIONS.has(t));
  return j === -1 ? tokens.slice(0, cutAt) : [...tokens.slice(0, cutAt), ...tokens.slice(j)];
}

function extractSubjectTokens(tokens: string[]): string[] {
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];

    // 1. Potong mulai dari kata penghubung para pihak ("antara")
    if (tok === 'antara' && i > 0) {
      return tokens.slice(0, i);
    }

    // 2. Tangani bentuk panjang "perseroan terbatas <Nama>" / "persekutuan komanditer <Nama>"
    if (
      (tok === 'perseroan' && tokens[i + 1] === 'terbatas') ||
      (tok === 'persekutuan' &&
        (tokens[i + 1] === 'komanditer' || tokens[i + 1] === 'perdata'))
    ) {
      const nextAfterForm = tokens[i + 2];
      if (nextAfterForm && !ENTITY_SUFFIX_EXCEPTIONS.has(nextAfterForm)) {
        return keepTailAfterConjunction(tokens, i + 2);
      }
    }

    // 3. Tangani singkatan/jenis badan usaha diikuti nama diri (mis. "pt sewa mobil", "yayasan hibah bangsa")
    if (SINGLE_ENTITY_DESIGNATORS.has(tok)) {
      const nextTok = tokens[i + 1];
      if (nextTok && !ENTITY_SUFFIX_EXCEPTIONS.has(nextTok)) {
        return keepTailAfterConjunction(tokens, i + 1);
      }
    }
  }

  return tokens;
}


interface Span {
  start: number; // indeks token awal (inklusif)
  end: number;   // indeks token akhir (eksklusif)
}

interface Hit {
  catIndex: number;
  kind: 'unique' | 'abbr';
  phrase: string; // bentuk asli dari kamus
  key: string;    // bentuk ternormalisasi untuk dedup
  span: Span;
  length: number; // jumlah token
}


// Deduplikasi hit berdasarkan key frasa
function dedupeByKey(list: Hit[]): Hit[] {
  const map = new Map<string, Hit>();
  for (const h of list) {
    if (!map.has(h.key)) map.set(h.key, h);
  }
  return Array.from(map.values());
}

// Menghitung jarak edit Levenshtein dengan early-exit jika melebihi batas maksimal
function boundedLevenshtein(a: string, b: string, maxDist: number): number {
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;

  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  const curr = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    let rowMin = curr[0];

    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,      // penghapusan
        curr[j - 1] + 1,  // penyisipan
        prev[j - 1] + cost // substitusi
      );
      if (curr[j] < rowMin) rowMin = curr[j];
    }

    if (rowMin > maxDist) return maxDist + 1;
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }

  return prev[b.length];
}

// Mencari canonicalName terdekat untuk menoleransi typo ringan (hasil wajib REVIEW)
function findFuzzyCanonicalMatch(
  strippedTitle: string,
  eligibleCategories: DeedCategory[]
): { category: DeedCategory; matchedPhrase: string; similarity: number } | null {
  // Cegah false positive pada kata pendek (mis. "kuasa" vs "puasa", "hibah" vs "nikah")
  if (strippedTitle.length < 10) return null;

  const maxAllowedDist = strippedTitle.length >= 20 ? 2 : 1;
  let bestMatch: {
    category: DeedCategory;
    matchedPhrase: string;
    dist: number;
    similarity: number;
  } | null = null;

  for (const cat of eligibleCategories) {
    for (const canonical of cat.canonicalNames) {
      const target = canonicalKey(canonical);
      if (target.length < 10) continue;

      const dist = boundedLevenshtein(strippedTitle, target, maxAllowedDist);
      if (dist > maxAllowedDist) continue;

      const maxLen = Math.max(strippedTitle.length, target.length);
      const similarity = (maxLen - dist) / maxLen;
      if (similarity < 0.88) continue;

      if (
        !bestMatch ||
        dist < bestMatch.dist ||
        (dist === bestMatch.dist && similarity > bestMatch.similarity)
      ) {
        bestMatch = { category: cat, matchedPhrase: target, dist, similarity };
      }
    }
  }

  return bestMatch
    ? {
      category: bestMatch.category,
      matchedPhrase: bestMatch.matchedPhrase,
      similarity: bestMatch.similarity,
    }
    : null;
}

export function classifyNotaryDeed(
  inputTitle: string,
  dictionary: DeedCategory[] = getActiveDictionarySync(),
  options: ClassifierOptions = {}
): ClassificationResult {
  const autoMinScore = options.autoMinScore ?? SCORING_CONFIG.autoMinScore;
  const autoMinConfidence = options.autoMinConfidence ?? SCORING_CONFIG.autoMinConfidence;
  const normalizedTitle = normalizeText(inputTitle);

  if (!normalizedTitle) {
    return unknownResult();
  }

  const rawTokens = normalizedTitle.split(' ');

  const titleTokens = extractSubjectTokens(rawTokens);
  const subjectStrippedTitle = titleTokens.join(' ').replace(/^(akta\s+)+/, '');

  // 0. Deteksi dini akta kewenangan PPAT & layanan Non-Akta (Poin 5)
  const oos = detectOutOfScope(titleTokens, subjectStrippedTitle);
  const outOfScope = oos?.anchored ? oos : null;
  const softOutOfScope = oos && !oos.anchored ? oos : null;
  if (outOfScope) {
    return {
      category: null,
      confidence: 100,
      score: 0,
      margin: 0,
      matchedKeywords: [outOfScope.matchedPhrase],
      matchMethod: 'OUT_OF_SCOPE_RULE',
      status: 'OUT_OF_SCOPE',
      outOfScopeReason: outOfScope.reason,
      alternatives: [],
    };
  }

  // 1. Filter kategori aktif dan terapkan veto excludedKeywords sejak awal
  const eligibleCategories = dictionary.filter((cat) => {
    if (!cat.isActive) return false;
    const isVetoed = cat.excludedKeywords.some((ex) =>
      containsPhrase(titleTokens, ex)
    );
    return !isVetoed;
  });

  if (eligibleCategories.length === 0) {
    return unknownResult();
  }

  // 2. Lapis Pertama: Fast-Path pencocokan judul baku (canonicalNames);
  let bestCanonicalMatch: { category: DeedCategory; matchedPhrase: string } | null = null;

  for (const cat of eligibleCategories) {
    for (const canonical of cat.canonicalNames) {
      const normalizedCanonical = canonicalKey(canonical);
      if (normalizedCanonical === subjectStrippedTitle) {
        if (
          !bestCanonicalMatch ||
          normalizedCanonical.length > bestCanonicalMatch.matchedPhrase.length
        ) {
          bestCanonicalMatch = {
            category: cat,
            matchedPhrase: normalizedCanonical,
          };
        }
      }
    }
  }

  if (bestCanonicalMatch) {
    return {
      category: bestCanonicalMatch.category,
      confidence: 100,
      score: 100,
      margin: 100,
      matchedKeywords: [bestCanonicalMatch.matchedPhrase],
      matchMethod: 'EXACT_CANONICAL',
      status: softOutOfScope ? 'REVIEW' : 'AUTO',
      alternatives: [],
    };
  }

  // 3a. Kumpulkan SEMUA kecocokan kuat (unique + singkatan) dari SEMUA kategori
  const hits: Hit[] = [];
  eligibleCategories.forEach((cat, catIndex) => {
    const collect = (phrases: string[], kind: Hit['kind']) => {
      const seen = new Set<string>();
      for (const phrase of phrases) {
        const key = tokenize(phrase).join(' ');
        if (!key || seen.has(key)) continue; // dedup identifier ganda
        seen.add(key);
        for (const span of findSpans(titleTokens, phrase)) {
          hits.push({
            catIndex,
            kind,
            phrase,
            key,
            span,
            length: span.end - span.start,
          });
        }
      }
    };
    collect(cat.uniqueIdentifiers, 'unique');
    collect(cat.exactAbbreviations, 'abbr');
  });

  // 3b. Buang kecocokan yang rentangnya sepenuhnya berada di dalam kecocokan
  // lain yang lebih panjang (lintas kategori maupun dalam kategori).
  // Rentang identik di dua kategori tidak dibuang, jadi tie tetap terdeteksi.
  const survivingHits = hits.filter(
    (h) =>
      !hits.some(
        (o) =>
          o !== h &&
          o.length > h.length &&
          o.span.start <= h.span.start &&
          o.span.end >= h.span.end
      )
  );

  // 3c. Lapis Kedua: 3-Tier Scoring + Bonus Panjang Frasa
  const scoredCandidates = eligibleCategories.map((cat, catIndex) => {
    let uniqueScore = 0;
    let abbreviationScore = 0;
    let supportingScore = 0;
    const matchedKeywords: string[] = [];

    const mine = survivingHits.filter((h) => h.catIndex === catIndex);
    const uniqueHits = dedupeByKey(mine.filter((h) => h.kind === 'unique'));
    const abbrHits = dedupeByKey(mine.filter((h) => h.kind === 'abbr'));
    const hasStrongMatch = uniqueHits.length > 0 || abbrHits.length > 0;

    // Tier 1: Unique Identifiers + Bonus Spesifisitas Panjang Kata
    if (uniqueHits.length > 0) {
      matchedKeywords.push(...uniqueHits.map((h) => h.phrase));
      const maxWordCount = Math.max(...uniqueHits.map((h) => h.length));
      const lengthBonus =
        Math.max(0, maxWordCount - 1) * SCORING_CONFIG.uniqueWordBonus;
      const extraMatchesBonus = Math.min(
        (uniqueHits.length - 1) * 5,
        SCORING_CONFIG.uniqueExtraCap
      );
      uniqueScore =
        SCORING_CONFIG.uniqueBaseWeight + lengthBonus + extraMatchesBonus;
    }

    // Tier 2: Exact Abbreviations
    if (abbrHits.length > 0) {
      matchedKeywords.push(...abbrHits.map((h) => h.phrase));
      const extraAbbrBonus = Math.min(
        (abbrHits.length - 1) * 5,
        SCORING_CONFIG.abbreviationExtraCap
      );
      abbreviationScore =
        SCORING_CONFIG.abbreviationBaseWeight + extraAbbrBonus;
    }

    // Tier 3: Supporting Keywords (hanya jika ada strong match)
    if (hasStrongMatch) {
      const supportingMatches = Array.from(
        new Set(
          cat.supportingKeywords.filter((kw) => containsPhrase(titleTokens, kw))
        )
      );
      if (supportingMatches.length > 0) {
        matchedKeywords.push(...supportingMatches);
        supportingScore =
          Math.min(
            supportingMatches.length,
            SCORING_CONFIG.supportingMaxMatches
          ) * SCORING_CONFIG.supportingWeight;
      }
    }

    return {
      category: cat,
      score: uniqueScore + abbreviationScore + supportingScore,
      hasStrongMatch,
      matchedKeywords,
    };
  });

  // Urutkan kandidat dari skor tertinggi ke terendah
  scoredCandidates.sort((a, b) => b.score - a.score);

  const best = scoredCandidates[0];
  const runnerUp = scoredCandidates[1];

  if (!best || best.score === 0) {
    const fuzzyMatch = findFuzzyCanonicalMatch(subjectStrippedTitle, eligibleCategories);
    if (fuzzyMatch) {
      return {
        category: fuzzyMatch.category,
        confidence: Math.min(49, Math.round(fuzzyMatch.similarity * 45)),
        score: 40,
        margin: 0,
        matchedKeywords: [fuzzyMatch.matchedPhrase],
        matchMethod: 'FUZZY_CANONICAL',
        status: 'REVIEW',
        alternatives: [],
      };
    }

    return unknownResult();
  }

  // 4. Evaluasi Margin of Victory dan Penentuan Status
  const margin = best.score - (runnerUp?.score ?? 0);
  const confidence = Math.min(100, Math.round((margin / best.score) * 100));

  const isAutoQualified =
    best.hasStrongMatch &&
    best.score >= autoMinScore &&
    confidence >= autoMinConfidence;

  const alternatives: ClassificationAlternative[] = scoredCandidates
    .slice(1, 4)
    .filter((c) => c.score > 0)
    .map((c) => ({
      category: c.category,
      score: c.score,
      confidence: Math.min(100, Math.round((c.score / best.score) * 100)),
    }));

  return {
    category: best.category,
    confidence,
    score: best.score,
    margin,
    matchedKeywords: Array.from(new Set(best.matchedKeywords)),
    matchMethod: 'SCORING_ENGINE',
    status: isAutoQualified && !softOutOfScope ? 'AUTO' : 'REVIEW',
    alternatives,
  };
}