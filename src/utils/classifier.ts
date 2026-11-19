// utils/classifier.ts
import { DeedCategory } from '../types/deedCat';
import { getActiveDictionarySync } from '../services/dictionaryService';

export type ClassificationStatus = 'AUTO' | 'REVIEW' | 'UNKNOWN';

export interface ClassificationResult {
  category: DeedCategory | null;
  confidence: number;
  score: number;
  margin: number;
  matchedKeywords: string[];
  matchMethod: 'EXACT_CANONICAL' | 'SCORING_ENGINE' | 'NONE';
  status: ClassificationStatus;
}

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

// Menormalisasi teks input maupun kata kunci kamus agar konsisten
function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Mengecek keberadaan frasa utuh dengan batas kata (word boundary)
function containsPhrase(normalizedTitle: string, rawPhrase: string): boolean {
  const normalizedPhrase = normalizeText(rawPhrase);
  if (!normalizedPhrase) return false;

  const escaped = normalizedPhrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}\\b`).test(normalizedTitle);
}

// Menghitung jumlah kata dalam frasa yang sudah dinormalisasi
function countWords(phrase: string): number {
  const normalized = normalizeText(phrase);
  return normalized ? normalized.split(' ').length : 0;
}

export function classifyNotaryDeed(
  inputTitle: string,
  dictionary: DeedCategory[] = getActiveDictionarySync()
): ClassificationResult {
  const normalizedTitle = normalizeText(inputTitle);

  if (!normalizedTitle) {
    return {
      category: null,
      confidence: 0,
      score: 0,
      margin: 0,
      matchedKeywords: [],
      matchMethod: 'NONE',
      status: 'UNKNOWN',
    };
  }

  // 1. Filter kategori aktif dan terapkan veto excludedKeywords sejak awal
  const eligibleCategories = dictionary.filter((cat) => {
    if (!cat.isActive) return false;
    const isVetoed = cat.excludedKeywords.some((ex) =>
      containsPhrase(normalizedTitle, ex)
    );
    return !isVetoed;
  });

  if (eligibleCategories.length === 0) {
    return {
      category: null,
      confidence: 0,
      score: 0,
      margin: 0,
      matchedKeywords: [],
      matchMethod: 'NONE',
      status: 'UNKNOWN',
    };
  }

  // 2. Lapis Pertama: Fast-Path pencocokan judul baku (canonicalNames)
  const strippedTitle = normalizedTitle.replace(/^(akta\s+)+/, '');
  let bestCanonicalMatch: { category: DeedCategory; matchedPhrase: string } | null = null;

  for (const cat of eligibleCategories) {
    for (const canonical of cat.canonicalNames) {
      const normalizedCanonical = normalizeText(canonical).replace(/^(akta\s+)+/, '');
      if (normalizedCanonical === strippedTitle) {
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
      status: 'AUTO',
    };
  }

  // 3. Lapis Kedua: 3-Tier Scoring + Bonus Panjang Frasa
  const scoredCandidates = eligibleCategories.map((cat) => {
    let uniqueScore = 0;
    let abbreviationScore = 0;
    let supportingScore = 0;
    let hasStrongMatch = false;
    const matchedKeywords: string[] = [];

    // Tier 1: Unique Identifiers + Bonus Spesifisitas Panjang Kata
    const rawUniqueMatches = Array.from(
      new Set(
        cat.uniqueIdentifiers.filter((phrase) =>
          containsPhrase(normalizedTitle, phrase)
        )
      )
    );

    // Hapus frasa pendek jika sudah tercakup di dalam frasa unique lain yang lebih panjang
    const uniqueMatches = rawUniqueMatches.filter(
      (phrase, _, arr) =>
        !arr.some(
          (other) =>
            other !== phrase &&
            normalizeText(other).includes(normalizeText(phrase))
        )
    );

    if (uniqueMatches.length > 0) {
      hasStrongMatch = true;
      matchedKeywords.push(...uniqueMatches);

      const maxWordCount = Math.max(...uniqueMatches.map(countWords));
      const lengthBonus = Math.max(0, maxWordCount - 1) * SCORING_CONFIG.uniqueWordBonus;
      const extraMatchesBonus = Math.min(
        (uniqueMatches.length - 1) * 5,
        SCORING_CONFIG.uniqueExtraCap
      );

      uniqueScore = SCORING_CONFIG.uniqueBaseWeight + lengthBonus + extraMatchesBonus;
    }

    // Tier 2: Exact Abbreviations
    const abbreviationMatches = cat.exactAbbreviations.filter((abbr) =>
      containsPhrase(normalizedTitle, abbr)
    );

    if (abbreviationMatches.length > 0) {
      hasStrongMatch = true;
      matchedKeywords.push(...abbreviationMatches);

      const extraAbbrBonus = Math.min(
        (abbreviationMatches.length - 1) * 5,
        SCORING_CONFIG.abbreviationExtraCap
      );
      abbreviationScore = SCORING_CONFIG.abbreviationBaseWeight + extraAbbrBonus;
    }

    // Tier 3: Supporting Keywords
    if (hasStrongMatch) {
      const supportingMatches = Array.from(
        new Set(
          cat.supportingKeywords.filter((kw) =>
            containsPhrase(normalizedTitle, kw)
          )
        )
      );

      if (supportingMatches.length > 0) {
        matchedKeywords.push(...supportingMatches);
        supportingScore =
          Math.min(supportingMatches.length, SCORING_CONFIG.supportingMaxMatches) *
          SCORING_CONFIG.supportingWeight;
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
    return {
      category: null,
      confidence: 0,
      score: 0,
      margin: 0,
      matchedKeywords: [],
      matchMethod: 'NONE',
      status: 'UNKNOWN',
    };
  }

  // 4. Evaluasi Margin of Victory dan Penentuan Status
  const margin = best.score - (runnerUp?.score ?? 0);
  const confidence = Math.min(100, Math.round((margin / best.score) * 100));

  const isAutoQualified =
    best.hasStrongMatch &&
    best.score >= SCORING_CONFIG.autoMinScore &&
    confidence >= SCORING_CONFIG.autoMinConfidence;

  return {
    category: best.category,
    confidence,
    score: best.score,
    margin,
    matchedKeywords: Array.from(new Set(best.matchedKeywords)),
    matchMethod: 'SCORING_ENGINE',
    status: isAutoQualified ? 'AUTO' : 'REVIEW',
  };
}