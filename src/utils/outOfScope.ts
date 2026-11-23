import { OUT_OF_SCOPE_RULES, OutOfScopeReason } from '../types/deedCat';
import { containsPhrase, findSpans } from './textMatch';

export interface OutOfScopeHit { reason: OutOfScopeReason; matchedPhrase: string; anchored: boolean }

export function detectOutOfScope(
  subjectTokens: string[],
  subjectStrippedTitle: string
): { reason: OutOfScopeReason; matchedPhrase: string; anchored: boolean } | null {
  const head = subjectTokens[0] === 'akta' ? subjectTokens.slice(1) : subjectTokens;
  let soft: { reason: OutOfScopeReason; matchedPhrase: string; anchored: boolean } | null = null;
  for (const rule of OUT_OF_SCOPE_RULES) {
    if (
      rule.excludeIfContains?.some((ex) => containsPhrase(subjectTokens, ex))
    ) {
      continue;
    }
    if (rule.exactStrippedTitles?.includes(subjectStrippedTitle)) {
      return { reason: rule.reason, matchedPhrase: subjectStrippedTitle, anchored: true };
    }
    for (const phrase of rule.phrases) {
      const spans = findSpans(head, phrase);
      if (spans.some((sp) => sp.start === 0)) {
        return { reason: rule.reason, matchedPhrase: phrase, anchored: true };
      }
      if (spans.length > 0 && !soft) {
        soft = { reason: rule.reason, matchedPhrase: phrase, anchored: false };
      }
    }
  }
  return soft;
}
