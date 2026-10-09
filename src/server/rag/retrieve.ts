import { chunkTexts, ftsCandidates, passageRows, vectorRows, type PassageRow } from "@/server/db/retrieval";
import { cosine, embedHash, fromBlob, HASH_MODEL, ollamaModelId } from "./embed";
import { aiStatus, ollamaEmbed } from "./ollama";
import { coverage, hasStemHit, idfWeights, passes, RELEVANCE, type Weigh } from "./relevance";
import { contentTokens } from "./text";

export type Passage = PassageRow & { score: number };

const RRF_K = 60;
const LIST = 50;

/** IDF weights of the query terms over the caller's permitted ready chunks. Compute once per request and pass to retrieve and the answer builders. */
export const queryWeights = (workspaceId: string, collectionIds: string[], qTerms: string[]): Weigh => idfWeights(chunkTexts(workspaceId, collectionIds), qTerms);

/**
 * Hybrid retrieval inside the already-permitted collections: FTS + cosine fused with RRF, then the relevance gate.
 * Returns only passing passages, best first (<= TOP_K). Empty means "couldn't find".
 */
export async function retrieve(workspaceId: string, collectionIds: string[], qTerms: string[], queryText: string, w: Weigh, limit = RELEVANCE.TOP_K, loose = false): Promise<Passage[]> {
  if (!collectionIds.length || !qTerms.length) return [];
  const fts = ftsCandidates(workspaceId, collectionIds, contentTokens(queryText), LIST);

  // Embedding drift: score a chunk only with a query vector from the model that embedded it. The hash model always works;
  // the Ollama model only while it is installed. Chunks from any other model (or a failed query embed) get keyword scoring only.
  const rows = vectorRows(workspaceId, collectionIds);
  const queryVec = new Map<string, Float32Array>([[HASH_MODEL, embedHash(queryText)]]);
  if (rows.some((r) => r.embedModel === ollamaModelId()) && (await aiStatus()).embed) {
    const v = (await ollamaEmbed([queryText]))?.[0];
    if (v) queryVec.set(ollamaModelId(), v);
  }
  const cos = new Map<number, number>();
  for (const r of rows) {
    const q = queryVec.get(r.embedModel);
    const c = q && fromBlob(r.embedding);
    if (q && c && c.length === q.length) cos.set(r.id, cosine(q, c));
  }
  const vec = [...cos].filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).slice(0, LIST).map(([id]) => id);

  const rrf = new Map<number, number>();
  for (const list of [fts, vec]) list.forEach((id, i) => rrf.set(id, (rrf.get(id) ?? 0) + 1 / (RRF_K + i + 1)));

  const out: Passage[] = [];
  for (const p of passageRows(workspaceId, collectionIds, [...rrf.keys()])) {
    const toks = contentTokens(p.text);
    if (passes(coverage(qTerms, toks, w), p.embedModel, cos.get(p.chunkId), loose, hasStemHit(qTerms, toks))) out.push({ ...p, score: rrf.get(p.chunkId)! });
  }
  return out.sort((a, b) => b.score - a.score || a.chunkId - b.chunkId).slice(0, limit);
}
