import { eq } from "drizzle-orm";
import { chunk as chunkRow, document } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { AppError } from "@/server/errors";
import { readStored } from "@/server/storage";
import { chunk } from "./chunk";
import { embedTexts, toBlob } from "./embed";
import { ExtractError, extract, failureReason } from "./extract";

/**
 * Extract -> chunk -> embed -> one sync transaction. Never throws: failures mark the document "failed".
 * The ingestId captured up front guards against a delete or re-process that happens while we work.
 */
export async function ingestDocument(workspaceId: string, documentId: string): Promise<void> {
  const t = tenant({ workspaceId });
  // Read synchronously (before the first await) so the captured ingestId is the one this run was started for.
  const doc = t.select({ ext: document.ext, storedName: document.storedName, ingestId: document.ingestId }, document, eq(document.id, documentId)).get();
  if (!doc) return;
  const ingestId = doc.ingestId;
  if (!ingestId) return;
  try {
    const segments = await extract(doc.ext, readStored(doc.storedName));
    const chunks = chunk(segments);
    if (!chunks.length) throw new ExtractError("empty");
    const { model, vectors } = await embedTexts(chunks.map((c) => c.text));
    const now = new Date();
    t.transaction((tx) => {
      // Throws NOT_FOUND when the document was deleted or re-ingested meanwhile: nothing is written.
      tx.update(
        document,
        documentId,
        {
          status: "ready",
          pageCount: doc.ext === "pdf" ? segments.length : null,
          embedModel: model,
          textContent: doc.ext === "pdf" ? null : segments[0].text,
          summaryJson: null,
          failureReason: null,
          updatedAt: now,
        },
        eq(document.ingestId, ingestId),
      );
      tx.deleteWhere(chunkRow, eq(chunkRow.documentId, documentId));
      tx.insertMany(
        chunkRow,
        chunks.map((c, i) => ({ documentId, ord: c.ord, page: c.page, charStart: c.charStart, charEnd: c.charEnd, text: c.text, embedding: toBlob(vectors[i]), embedModel: model })),
      );
    });
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") return; // superseded or deleted
    console.error("[ingest] failed:", (e as Error)?.name);
    try {
      t.updateWhere(
        document,
        { status: "failed", failureReason: failureReason(e as Error, doc.ext), updatedAt: new Date() },
        eq(document.id, documentId),
        eq(document.ingestId, ingestId),
      );
    } catch (e2) {
      console.error("[ingest] could not record failure:", (e2 as Error)?.name);
    }
  }
}

// Serial queue (concurrency 1): one heavy parse at a time. shortcut: in-process only, move to a job table if multi-process.
let chain: Promise<void> = Promise.resolve();
export function enqueueIngest(workspaceId: string, documentId: string): Promise<void> {
  chain = chain.then(() => ingestDocument(workspaceId, documentId)).catch(() => {});
  return chain;
}
