// Tunable relevance gate. relevance-calibration.test.ts validates these against the demo documents.
export const RELEVANCE = {
  MIN_COVERAGE: 0.5, // share of query terms present in the passage
  COVERAGE_CAP: 6, // denominator cap so long questions are not impossible
  MIN_COSINE: { "ollama:nomic-embed-text": 0.6 } as Record<string, number>, // hash model: no cosine gate
  TOP_K: 5,
  FOLLOWUP_MAX_TERMS: 3,
};

export function coverage(q: string[], passageTerms: string[]) {
  if (!q.length) return 0;
  const p = new Set(passageTerms);
  const hit = q.filter((t) => p.has(t)).length;
  return Math.min(1, hit / Math.min(q.length, RELEVANCE.COVERAGE_CAP));
}

export function passes(cov: number, model: string, cos: number | undefined) {
  const min = RELEVANCE.MIN_COSINE[model];
  return cov >= RELEVANCE.MIN_COVERAGE || (min !== undefined && cos !== undefined && cos >= min);
}
