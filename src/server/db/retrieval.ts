// ALL retrieval SQL lives here. Every query filters BOTH chunk.workspace_id and document.workspace_id,
// restricts to ready documents in the permitted collections, and runs before any ranking.
import { db } from "./index";

const MAX_MATCH_TERMS = 32;

/** FTS MATCH built only from double-quoted [A-Za-z0-9] tokens: no operator, column filter or NEAR can be injected. */
export const ftsMatch = (terms: string[]) =>
  terms
    .filter((t) => /^[A-Za-z0-9]+$/.test(t))
    .slice(0, MAX_MATCH_TERMS)
    .map((t) => `"${t}"`)
    .join(" OR ");

const scope = (collectionIds: string[]) =>
  `c.workspace_id = ? AND d.workspace_id = ? AND d.status = 'ready' AND d.collection_id IN (${collectionIds.map(() => "?").join(",")})`;
const scopeArgs = (workspaceId: string, collectionIds: string[]) => [workspaceId, workspaceId, ...collectionIds];

/** Chunk ids ranked best-first by BM25. */
export function ftsCandidates(workspaceId: string, collectionIds: string[], qTerms: string[], limit = 50): number[] {
  const match = ftsMatch(qTerms);
  if (!match || !collectionIds.length) return [];
  return (
    db.$client
      .prepare(
        `SELECT c.id AS id FROM chunk_fts JOIN chunk c ON c.id = chunk_fts.rowid JOIN document d ON d.id = c.document_id
         WHERE chunk_fts MATCH ? AND ${scope(collectionIds)} ORDER BY bm25(chunk_fts) LIMIT ?`,
      )
      .all(match, ...scopeArgs(workspaceId, collectionIds), limit) as { id: number }[]
  ).map((r) => r.id);
}

/** Document name + text of every permitted ready chunk (the title is searchable content, as in answer scoring), for per-request document-frequency (IDF) counts. */
export function chunkTexts(workspaceId: string, collectionIds: string[]): string[] {
  if (!collectionIds.length) return [];
  return (db.$client.prepare(`SELECT d.original_name || ' ' || c.text AS text FROM chunk c JOIN document d ON d.id = c.document_id WHERE ${scope(collectionIds)}`).all(...scopeArgs(workspaceId, collectionIds)) as { text: string }[]).map((r) => r.text);
}

/** Every permitted chunk's embedding, for brute-force cosine in rag/retrieve.ts. */
export function vectorRows(workspaceId: string, collectionIds: string[]) {
  if (!collectionIds.length) return [];
  return db.$client
    .prepare(`SELECT c.id AS id, c.embedding AS embedding, c.embed_model AS embedModel FROM chunk c JOIN document d ON d.id = c.document_id WHERE ${scope(collectionIds)}`)
    .all(...scopeArgs(workspaceId, collectionIds)) as { id: number; embedding: Buffer; embedModel: string }[];
}

export type PassageRow = { chunkId: number; documentId: string; documentName: string; collectionName: string; page: number | null; ord: number; charStart: number; text: string; embedModel: string };

/** Passage details for ids already ranked; re-applies the full scope so an id can never smuggle in a foreign row. */
export function passageRows(workspaceId: string, collectionIds: string[], chunkIds: number[]): PassageRow[] {
  if (!chunkIds.length || !collectionIds.length) return [];
  return db.$client
    .prepare(
      `SELECT c.id AS chunkId, c.document_id AS documentId, d.original_name AS documentName, col.name AS collectionName, c.page AS page, c.ord AS ord, c.char_start AS charStart, c.text AS text, c.embed_model AS embedModel
       FROM chunk c JOIN document d ON d.id = c.document_id JOIN collection col ON col.id = d.collection_id WHERE ${scope(collectionIds)} AND c.id IN (${chunkIds.map(() => "?").join(",")})`,
    )
    .all(...scopeArgs(workspaceId, collectionIds), ...chunkIds) as PassageRow[];
}
