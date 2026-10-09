import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Citation } from "@/lib/citations";
import type { Ctx } from "@/server/context";
import { chunk, collection, document } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { AppError, conflict, validation } from "@/server/errors";
import { bestQuote, localAnswer, sentencesOf, toCitation } from "@/server/rag/answer";
import type { Passage } from "@/server/rag/retrieve";
import { escapeMd, stem, terms, tokenize } from "@/server/rag/text";
import { rateLimit } from "@/server/rate-limit";
import { assertCan } from "@/server/rbac";
import { viewableDocument } from "./documents";

export const summarizeSchema = z.object({ documentId: z.string().min(1).max(64), regenerate: z.boolean().optional() });
export type SummarizeInput = z.input<typeof summarizeSchema>;
export type Summary = { content: string; mode: "extractive" | "local-ai"; citations: Citation[] };

const AI_CHUNKS = 12;
const EXTRACT_CHUNKS = 200;
const POINTS = 5;
const MIN_SENT = 24;
const MAX_SENT = 400;
const QUESTION = "Summarize this document in at most 5 bullet points. Cite the source number of each point, like [1].";
const EMPTY = "This document has no passages long enough to summarize.";

/** Extractive: the 5 sentences whose terms are most frequent in the whole document, shown in document order, one [n] per bullet. */
function extractive(passages: Passage[]): Summary {
  const sents = passages.flatMap((p) => sentencesOf(p.text).filter((x) => x.s.length >= MIN_SENT && x.s.length <= MAX_SENT).map((x) => ({ ...x, p })));
  const tf = new Map<string, number>();
  for (const p of passages) for (const w of tokenize(p.text)) tf.set(stem(w), (tf.get(stem(w)) ?? 0) + 1);
  const score = (s: string) => {
    const ts = terms(s);
    return ts.length ? ts.reduce((n, t) => n + (tf.get(t) ?? 0), 0) / ts.length : 0;
  };
  const top = sents
    .map((x, idx) => ({ ...x, idx, score: score(x.s) }))
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .slice(0, POINTS)
    .sort((a, b) => a.idx - b.idx);
  if (!top.length) return { content: EMPTY, mode: "extractive", citations: [] };
  return {
    content: top.map((x, i) => `- ${escapeMd(x.s)} [${i + 1}]`).join("\n"),
    mode: "extractive",
    citations: top.map((x, i) => toCitation(i + 1, x.p, x)), // one per bullet, each with its own sentence offsets
  };
}

export async function summarizeDocument(ctx: Ctx, raw: SummarizeInput): Promise<Summary> {
  const parsed = summarizeSchema.safeParse(raw);
  if (!parsed.success) throw validation(z.flattenError(parsed.error).fieldErrors as Record<string, string[]>);
  const { documentId, regenerate } = parsed.data;
  const doc = viewableDocument(ctx, documentId); // NOT_FOUND for foreign, unpermitted and unknown
  if (regenerate) assertCan(ctx, "document.manage");
  if (doc.status !== "ready") throw validation({ documentId: ["Document is not ready"] }, "Document is not ready");
  if (doc.summaryJson && !regenerate) {
    try {
      return JSON.parse(doc.summaryJson) as Summary;
    } catch {
      /* corrupt cache: regenerate */
    }
  }
  try {
    rateLimit(`summary:${ctx.userId}`, 10, 60_000);
  } catch {
    throw new AppError("RATE_LIMITED", "Too many requests, try again shortly.");
  }
  const t = tenant(ctx);
  const collectionName = t.get(collection, doc.collectionId).name;
  const rows = t.select({ id: chunk.id, ord: chunk.ord, page: chunk.page, charStart: chunk.charStart, text: chunk.text, embedModel: chunk.embedModel }, chunk, eq(chunk.documentId, doc.id)).orderBy(asc(chunk.ord)).limit(EXTRACT_CHUNKS).all();
  const passages: Passage[] = rows.map((c) => ({ chunkId: c.id, documentId: doc.id, documentName: doc.originalName, collectionName, page: c.page, ord: c.ord, charStart: c.charStart, text: c.text, embedModel: c.embedModel, score: 0 }));

  let summary: Summary | undefined;
  const ai = await localAnswer(QUESTION, passages.slice(0, AI_CHUNKS), [], null); // sanitised + [n] filtered/renumbered; null/notFound -> extractive
  if (ai && !ai.notFound) {
    const qTerms = terms(ai.content);
    summary = { content: ai.content, mode: "local-ai", citations: ai.cited.map((n, i) => toCitation(i + 1, passages[n - 1], bestQuote(passages[n - 1], qTerms))) };
  }
  summary ??= extractive(passages);

  // Save only if the document is still the same ready ingest in the same collection (a re-process, move or delete during generation must not resurrect a stale summary).
  t.transaction((tx) => {
    const cur = tx.select({ ingestId: document.ingestId, status: document.status, collectionId: document.collectionId }, document, eq(document.id, doc.id)).get();
    if (!cur) throw new AppError("NOT_FOUND", "Not found");
    if (cur.ingestId !== doc.ingestId || cur.status !== "ready" || cur.collectionId !== doc.collectionId) throw conflict("The document changed, please try again");
    tx.update(document, doc.id, { summaryJson: JSON.stringify(summary) }, eq(document.ingestId, doc.ingestId ?? ""));
  });
  return summary;
}

/** Read-only: the cached summary or null. Never generates, no rate limit. NOT_FOUND for foreign, unpermitted and unknown. */
export function getSummary(ctx: Ctx, documentId: string): Summary | null {
  const doc = viewableDocument(ctx, documentId);
  if (doc.status !== "ready" || !doc.summaryJson) return null;
  try {
    return JSON.parse(doc.summaryJson) as Summary;
  } catch {
    return null; // corrupt cache
  }
}
