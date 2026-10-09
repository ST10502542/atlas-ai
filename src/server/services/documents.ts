import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { ALLOWED_EXT, MAX_UPLOAD_BYTES, SIZE_ERROR, UNSUPPORTED_TYPE } from "@/lib/upload";
import type { Ctx } from "@/server/context";
import { chunk, collection, document, DOC_EXTS } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { conflict, notFound, validation } from "@/server/errors";
import { assertCan } from "@/server/rbac";
import { ALLOWED, extensionOf, newStoredName, readStored, removeStored, safeDisplayName, sniffOk, writeStored } from "@/server/storage";
import { assertCollection, permittedCollectionIds } from "./access";

export const STALE_PROCESSING_MS = 15 * 60 * 1000;
const ALREADY = "Already uploaded in this collection";

export type UploadFile = { name: string; size: number; arrayBuffer(): Promise<ArrayBuffer> };

const bad = (msg: string) => validation({ file: [msg] }, msg);
const isUnique = (e: unknown) => (e as { code?: string })?.code === "SQLITE_CONSTRAINT_UNIQUE";

/** Validates (type, size, magic bytes, duplicate hash), stores the file, inserts a `processing` row. The caller enqueues ingestion. */
export async function upload(ctx: Ctx, collectionId: string, file: UploadFile) {
  assertCan(ctx, "document.manage");
  assertCollection(ctx, collectionId); // before any bytes are read
  const name = safeDisplayName(file.name);
  const ext = extensionOf(name);
  if (!(ALLOWED_EXT as readonly string[]).includes(ext)) throw bad(UNSUPPORTED_TYPE);
  if (file.size < 1 || file.size > MAX_UPLOAD_BYTES) throw bad(SIZE_ERROR);
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length < 1 || bytes.length > MAX_UPLOAD_BYTES) throw bad(SIZE_ERROR);
  if (!sniffOk(ext, bytes)) throw bad(UNSUPPORTED_TYPE);

  const t = tenant(ctx);
  const contentHash = createHash("sha256").update(bytes).digest("hex");
  if (t.select({ id: document.id }, document, eq(document.collectionId, collectionId), eq(document.contentHash, contentHash)).get()) throw conflict(ALREADY);

  const storedName = newStoredName(ext);
  writeStored(storedName, bytes);
  try {
    const row = t.insert(document, {
      collectionId,
      uploaderId: ctx.userId,
      uploaderName: ctx.userName,
      originalName: name,
      storedName,
      mimeType: ALLOWED[ext],
      ext: ext as (typeof DOC_EXTS)[number],
      sizeBytes: bytes.length,
      contentHash,
      status: "processing",
      ingestId: randomUUID(),
      updatedAt: new Date(),
    });
    return { id: row.id, name, status: row.status };
  } catch (e) {
    removeStored([storedName]);
    if (isUnique(e)) throw conflict(ALREADY);
    if ((e as { code?: string })?.code === "SQLITE_CONSTRAINT_FOREIGNKEY") throw notFound(); // collection deleted meanwhile
    throw e;
  }
}

/** Documents of every status in the collections the viewer can see. Also fails documents stuck in `processing`. */
export function list(ctx: Ctx, opts: { collectionId?: string } = {}) {
  const t = tenant(ctx);
  const now = new Date();
  t.updateWhere(
    document,
    { status: "failed", failureReason: "Processing was interrupted. Re-process to try again.", updatedAt: now },
    eq(document.status, "processing"),
    lt(document.updatedAt, new Date(now.getTime() - STALE_PROCESSING_MS)),
  );
  const ids = permittedCollectionIds(ctx).filter((id) => !opts.collectionId || id === opts.collectionId);
  if (!ids.length) return [];
  return t
    .select(
      {
        id: document.id,
        name: document.originalName,
        ext: document.ext,
        sizeBytes: document.sizeBytes,
        pageCount: document.pageCount,
        status: document.status,
        failureReason: document.failureReason,
        collectionId: document.collectionId,
        collectionName: collection.name,
        uploaderName: document.uploaderName,
        createdAt: document.createdAt,
      },
      document,
      inArray(document.collectionId, ids),
    )
    .innerJoin(collection, and(eq(collection.id, document.collectionId), eq(collection.workspaceId, ctx.workspaceId)))
    .orderBy(desc(document.createdAt), desc(document.id))
    .all();
}

/** Deletes the row (chunks cascade, FTS triggers clean the index), then the stored file. In-flight ingest becomes a no-op (row gone). */
export function remove(ctx: Ctx, documentId: string) {
  assertCan(ctx, "document.manage");
  const doc = tenant(ctx).remove(document, documentId); // NOT_FOUND if foreign/unknown
  removeStored([doc.storedName]);
  return { id: doc.id };
}

/** Back to `processing` with a fresh ingestId (supersedes any in-flight run) and no cached summary. Returns started=false when a live run exists (idempotent); the caller enqueues only when started. */
export function reprocess(ctx: Ctx, documentId: string) {
  assertCan(ctx, "document.manage");
  const t = tenant(ctx);
  const doc = t.get(document, documentId);
  const fresh = doc.updatedAt.getTime() > Date.now() - STALE_PROCESSING_MS;
  if (doc.status === "processing" && fresh) return { id: doc.id, status: doc.status, started: false };
  t.update(document, doc.id, { status: "processing", failureReason: null, summaryJson: null, ingestId: randomUUID(), updatedAt: new Date() });
  return { id: doc.id, status: "processing" as const, started: true };
}

/**
 * Moves a document to another collection of the same workspace. Chunks carry no collection column (retrieval/FTS join document),
 * so one row update moves them atomically. The cached summary is cleared because its citations snapshot the old collection name.
 * No longer true: "a document never changes collection". Citations read the collection name live (chat.getConversation).
 */
export function move(ctx: Ctx, documentId: string, targetCollectionId: string) {
  assertCan(ctx, "document.manage");
  const t = tenant(ctx);
  const doc = t.get(document, documentId);
  assertCollection(ctx, targetCollectionId);
  if (doc.collectionId === targetCollectionId) return { id: doc.id, collectionId: doc.collectionId };
  try {
    t.update(document, doc.id, { collectionId: targetCollectionId, summaryJson: null, updatedAt: doc.status === "processing" ? doc.updatedAt : new Date() });
  } catch (e) {
    if (isUnique(e)) throw conflict(`${t.get(collection, targetCollectionId).name} already has this file`);
    throw e;
  }
  return { id: doc.id, collectionId: targetCollectionId };
}

/** The document row if it exists in the workspace AND its collection is permitted; otherwise NOT_FOUND (uniform for every cause). */
export function viewableDocument(ctx: Ctx, documentId: string) {
  const doc = tenant(ctx).select({ id: document.id }, document, eq(document.id, documentId), inArray(document.collectionId, permittedCollectionIds(ctx))).get();
  if (!doc) throw notFound();
  return tenant(ctx).get(document, documentId);
}

/** Preview data: document meta plus the cited chunk (only if it belongs to this document). textContent is set for docx/txt/md only. */
/** `quote` is the "start-end" param from the citation link; it is honoured only when it lies inside the returned chunk. */
export function getForPreview(ctx: Ctx, documentId: string, chunkId?: number, quote?: string) {
  const doc = viewableDocument(ctx, documentId);
  const c =
    chunkId !== undefined && Number.isSafeInteger(chunkId)
      ? tenant(ctx).select({ id: chunk.id, page: chunk.page, charStart: chunk.charStart, charEnd: chunk.charEnd, text: chunk.text }, chunk, eq(chunk.documentId, doc.id), eq(chunk.id, chunkId)).get()
      : undefined;
  const [qs, qe] = (quote ?? "").match(/^(\d{1,9})-(\d{1,9})$/)?.slice(1).map(Number) ?? [];
  const inChunk = c && qs !== undefined && qs < qe && qs >= c.charStart && qe <= c.charEnd;
  return {
    id: doc.id,
    name: doc.originalName,
    collectionName: tenant(ctx).get(collection, doc.collectionId)?.name ?? null,
    quoteStart: inChunk ? qs : null,
    quoteEnd: inChunk ? qe : null,
    ext: doc.ext,
    status: doc.status,
    pageCount: doc.pageCount,
    textContent: doc.textContent,
    chunk: c ?? null,
  };
}

/** Bytes for the file route. NOT_FOUND for every cause, including a missing file on disk. */
export function readDocumentFile(ctx: Ctx, documentId: string) {
  const doc = viewableDocument(ctx, documentId);
  try {
    return { doc, bytes: readStored(doc.storedName) };
  } catch {
    throw notFound();
  }
}
