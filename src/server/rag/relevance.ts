import { contentTokens, stem, termMatches } from "./text";
// Tunable relevance gate. relevance-calibration.test.ts validates these against the demo documents.
export const RELEVANCE = {
  MIN_COVERAGE: 0.35, // IDF-weighted share of query terms present in the passage
  IDF_PRIOR: 10, // pseudo-chunks added to the corpus size so IDF is stable on tiny workspaces
  COVERAGE_CAP: 6, // denominator cap so long questions are not impossible
  MIN_COSINE: { "ollama:nomic-embed-text": 0.6 } as Record<string, number>, // hash model: no cosine gate
  TOP_K: 5,
  FOLLOWUP_MAX_TERMS: 3,
};

/** Weight of a query term (IDF over the caller's permitted chunks). Default: every term counts 1. */
export type Weigh = (term: string) => number;
export const UNIFORM: Weigh = () => 1;

/** IDF per query term from the permitted chunks' texts (a chunk "has" a term on exact stem match). df=0 gets the max weight. */
export function idfWeights(chunkTexts: string[], qTerms: string[]): Weigh {
  const df = new Map<string, number>();
  const wanted = new Set(qTerms);
  for (const text of chunkTexts) for (const t of new Set(contentTokens(text).map(stem))) if (wanted.has(t)) df.set(t, (df.get(t) ?? 0) + 1);
  const n = chunkTexts.length + RELEVANCE.IDF_PRIOR;
  return (t) => Math.log((n + 1) / ((df.get(t) ?? 0) + 0.5));
}

/** passageTokens: raw (unstemmed) tokens so the prefix rule can see "refunded". A stem match counts its full weight, a prefix-only match half.
 * Coverage = matched weight / total weight; the denominator shrinks by COVERAGE_CAP/len for long questions so they are not impossible. */
export function coverage(q: string[], passageTokens: string[], w: Weigh = UNIFORM) {
  if (!q.length) return 0;
  const hit = q.reduce((n, t) => n + w(t) * (passageTokens.some((x) => stem(x) === t) ? 1 : passageTokens.some((x) => termMatches(x, t)) ? 0.5 : 0), 0);
  const total = q.reduce((n, t) => n + w(t), 0);
  return total > 0 ? Math.min(1, hit / (total * Math.min(1, RELEVANCE.COVERAGE_CAP / q.length))) : 0;
}

/** True when at least one query term has an exact stem match (required by the strict ask gate). */
export const hasStemHit = (q: string[], passageTokens: string[]) => q.some((t) => passageTokens.some((w) => stem(w) === t));

/** loose (search, spec 5.7): any query term present; strict (ask): at least MIN_COVERAGE of them and one exact stem match. Either way a high cosine passes. */
export function passes(cov: number, model: string, cos: number | undefined, loose = false, stemHit = true) {
  const min = RELEVANCE.MIN_COSINE[model];
  return (loose ? cov > 0 : cov >= RELEVANCE.MIN_COVERAGE && stemHit) || (min !== undefined && cos !== undefined && cos >= min);
}
