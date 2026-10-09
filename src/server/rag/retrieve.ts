import { ftsCandidates, passageRows, vectorRows, type PassageRow } from "@/server/db/retrieval";
import { cosine, embedHash, fromBlob, HASH_MODEL } from "./embed";
import { coverage, passes, RELEVANCE } from "./relevance";
import { contentTokens, terms } from "./text";

export type Passage = PassageRow & { score: number };

const RRF_K = 60;
const LIST = 50;

/**
 * Hybrid retrieval inside the already-permitted collections: FTS + cosine fused with RRF, then the relevance gate.
 * Returns only passing passages, best first (<= TOP_K). Empty means "couldn't find".
 */
export function retrieve(workspaceId: string, collectionIds: string[], qTerms: string[], queryText: string): Passage[] {
  if (!collectionIds.length || !qTerms.length) return [];
  const fts = ftsCandidates(workspaceId, collectionIds, contentTokens(queryText), LIST);

  // shortcut: only the hash model can be embedded here; chunks from another model get keyword scoring only (Ollama arrives in SLICE-10).
  const q = embedHash(queryText);
  const cos = new Map<number, number>();
  for (const r of vectorRows(workspaceId, collectionIds)) {
    if (r.embedModel === HASH_MODEL) cos.set(r.id, cosine(q, fromBlob(r.embedding)));
  }
  const vec = [...cos].filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).slice(0, LIST).map(([id]) => id);

  const rrf = new Map<number, number>();
  for (const list of [fts, vec]) list.forEach((id, i) => rrf.set(id, (rrf.get(id) ?? 0) + 1 / (RRF_K + i + 1)));

  const out: Passage[] = [];
  for (const p of passageRows(workspaceId, collectionIds, [...rrf.keys()])) {
    if (passes(coverage(qTerms, terms(p.text)), p.embedModel, cos.get(p.chunkId))) out.push({ ...p, score: rrf.get(p.chunkId)! });
  }
  return out.sort((a, b) => b.score - a.score || a.chunkId - b.chunkId).slice(0, RELEVANCE.TOP_K);
}
