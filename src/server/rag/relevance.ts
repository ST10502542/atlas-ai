import { stem, termMatches } from "./text";
// Tunable relevance gate. relevance-calibration.test.ts validates these against the demo documents.
export const RELEVANCE = {
  MIN_COVERAGE: 0.5, // share of query terms present in the passage
  COVERAGE_CAP: 6, // denominator cap so long questions are not impossible
  MIN_COSINE: { "ollama:nomic-embed-text": 0.6 } as Record<string, number>, // hash model: no cosine gate
  TOP_K: 5,
  FOLLOWUP_MAX_TERMS: 3,
};

/** passageTokens: raw (unstemmed) tokens so the prefix rule can see "refunded". A stem match counts 1, a prefix-only match 0.5. */
export function coverage(q: string[], passageTokens: string[]) {
  if (!q.length) return 0;
  const hit = q.reduce((n, t) => n + (passageTokens.some((w) => stem(w) === t) ? 1 : passageTokens.some((w) => termMatches(w, t)) ? 0.5 : 0), 0);
  return Math.min(1, hit / Math.min(q.length, RELEVANCE.COVERAGE_CAP));
}

/** True when at least one query term has an exact stem match (required by the strict ask gate). */
export const hasStemHit = (q: string[], passageTokens: string[]) => q.some((t) => passageTokens.some((w) => stem(w) === t));

/** loose (search, spec 5.7): any query term present; strict (ask): at least MIN_COVERAGE of them and one exact stem match. Either way a high cosine passes. */
export function passes(cov: number, model: string, cos: number | undefined, loose = false, stemHit = true) {
  const min = RELEVANCE.MIN_COSINE[model];
  return (loose ? cov > 0 : cov >= RELEVANCE.MIN_COVERAGE && stemHit) || (min !== undefined && cos !== undefined && cos >= min);
}
