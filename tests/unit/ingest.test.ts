import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { chunk, document } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { enqueueIngest, ingestDocument } from "@/server/rag/ingest";
import { makePdf } from "@/server/seed/files";
import { upload } from "@/server/services/documents";
import { readStored, removeStored } from "@/server/storage";
import { addMember, fileOf, makeCollection, makeWorkspace, uploadAndIngest } from "../helpers";

const TXT = "Employees receive twenty five days of vacation per year.\n\nRemote work is allowed three days per week.";
const row = (id: string) => db.select().from(document).where(eq(document.id, id)).get()!;
const chunksOf = (id: string) => db.select().from(chunk).where(eq(chunk.documentId, id)).all();
const ftsCount = (id: string) =>
  (db.$client.prepare("SELECT count(*) n FROM chunk_fts JOIN chunk c ON c.id = chunk_fts.rowid WHERE chunk_fts MATCH 'vacation' AND c.document_id = ?").get(id) as { n: number }).n;

describe("ingest", () => {
  it("upload -> processing, ingest -> ready with chunks and FTS rows", async () => {
    const ws = makeWorkspace();
    const col = makeCollection(ws);
    const res = await upload(ws.ctx, col.id, fileOf("notes.txt", TXT));
    expect(res).toMatchObject({ name: "notes.txt", status: "processing" });
    expect(row(res.id)).toMatchObject({ status: "processing", ext: "txt", mimeType: "text/plain" });
    expect(chunksOf(res.id)).toHaveLength(0); // not searchable yet (AC-S1-2)
    await ingestDocument(ws.ctx.workspaceId, res.id);
    expect(row(res.id)).toMatchObject({ status: "ready", failureReason: null, embedModel: "hash-v1", pageCount: null, textContent: TXT });
    const cs = chunksOf(res.id);
    expect(cs).toHaveLength(1);
    expect(cs[0].embedding.length).toBe(256 * 4);
    expect(ftsCount(res.id)).toBe(1);
  });

  it("PDF gets pageCount and per-page chunks", async () => {
    const ws = makeWorkspace();
    const id = await uploadAndIngest(ws.ctx, makeCollection(ws).id, "p.pdf", makePdf([["Page one text"], ["Page two text"]]));
    expect(row(id)).toMatchObject({ status: "ready", pageCount: 2, textContent: null });
    expect(chunksOf(id).map((c) => c.page)).toEqual([1, 2]);
  });

  it("a second ingest leaves no duplicate chunks or FTS rows", async () => {
    const ws = makeWorkspace();
    const id = await uploadAndIngest(ws.ctx, makeCollection(ws).id, "n.txt", TXT);
    await ingestDocument(ws.ctx.workspaceId, id);
    await enqueueIngest(ws.ctx.workspaceId, id);
    expect(chunksOf(id)).toHaveLength(1);
    expect(ftsCount(id)).toBe(1);
  });

  it("a failed document does not affect another and records the reason", async () => {
    const ws = makeWorkspace();
    const col = makeCollection(ws);
    const bad = await upload(ws.ctx, col.id, fileOf("blank.txt", "  . ")); // passes the magic check, holds no text
    const ok = await upload(ws.ctx, col.id, fileOf("ok.txt", TXT));
    await ingestDocument(ws.ctx.workspaceId, bad.id);
    await ingestDocument(ws.ctx.workspaceId, ok.id);
    expect(row(bad.id)).toMatchObject({ status: "failed", failureReason: "No readable text found" });
    expect(chunksOf(bad.id)).toHaveLength(0);
    expect(row(ok.id).status).toBe("ready");
  });

  it("a missing stored file fails cleanly", async () => {
    const ws = makeWorkspace();
    const res = await upload(ws.ctx, makeCollection(ws).id, fileOf("gone.txt", TXT));
    removeStored([row(res.id).storedName]);
    await ingestDocument(ws.ctx.workspaceId, res.id);
    expect(row(res.id)).toMatchObject({ status: "failed", failureReason: "This file could not be read" });
  });

  it("duplicate hash: same collection CONFLICT with no row, other collection ok", async () => {
    const ws = makeWorkspace();
    const a = makeCollection(ws);
    const b = makeCollection(ws);
    await upload(ws.ctx, a.id, fileOf("one.txt", TXT));
    await expect(upload(ws.ctx, a.id, fileOf("copy.txt", TXT))).rejects.toMatchObject({ code: "CONFLICT", message: "Already uploaded in this collection" });
    expect(db.select().from(document).where(eq(document.collectionId, a.id)).all()).toHaveLength(1);
    await expect(upload(ws.ctx, b.id, fileOf("one.txt", TXT))).resolves.toMatchObject({ status: "processing" });
  });

  it("rejects bad type, size and content, leaving no row", async () => {
    const ws = makeWorkspace();
    const col = makeCollection(ws);
    const msg = (name: string, bytes: Buffer | string) => upload(ws.ctx, col.id, fileOf(name, bytes)).catch((e) => e.message);
    expect(await msg("a.exe", "MZ")).toBe("Unsupported file type");
    expect(await msg("a.pdf", "not a pdf")).toBe("Unsupported file type");
    expect(await msg("a.docx", "plain")).toBe("Unsupported file type");
    expect(await msg("a.txt", Buffer.from([0xff, 0xfe, 0xfd]))).toBe("Unsupported file type");
    expect(await msg("a.txt", "")).toBe("Files must be between 1 byte and 25 MB");
    const big = { name: "big.txt", size: 25 * 1024 * 1024 + 1, arrayBuffer: async () => new ArrayBuffer(0) };
    expect(await upload(ws.ctx, col.id, big).catch((e) => e.message)).toBe("Files must be between 1 byte and 25 MB");
    expect(db.select().from(document).where(eq(document.workspaceId, ws.ctx.workspaceId)).all()).toHaveLength(0);
  });

  it("members cannot upload; foreign collections are NOT_FOUND", async () => {
    const ws = makeWorkspace();
    const other = makeWorkspace();
    const member = addMember(ws, "member");
    await expect(upload(member.ctx, makeCollection(ws).id, fileOf("a.txt", TXT))).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(upload(ws.ctx, makeCollection(other).id, fileOf("a.txt", TXT))).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("ingest after delete is a no-op", async () => {
    const ws = makeWorkspace();
    const res = await upload(ws.ctx, makeCollection(ws).id, fileOf("d.txt", TXT));
    const p = ingestDocument(ws.ctx.workspaceId, res.id);
    tenant(ws.ctx).remove(document, res.id);
    await p;
    expect(chunksOf(res.id)).toHaveLength(0);
    await expect(ingestDocument(ws.ctx.workspaceId, res.id)).resolves.toBeUndefined();
  });

  it("a stale ingestId does not overwrite a newer ingest", async () => {
    const ws = makeWorkspace();
    const res = await upload(ws.ctx, makeCollection(ws).id, fileOf("s.txt", TXT));
    const p = ingestDocument(ws.ctx.workspaceId, res.id); // captured the original ingestId synchronously
    db.update(document).set({ ingestId: "newer" }).where(eq(document.id, res.id)).run();
    await p;
    expect(row(res.id)).toMatchObject({ status: "processing", ingestId: "newer" });
    expect(chunksOf(res.id)).toHaveLength(0);
  });

  it("stores the original bytes unchanged", async () => {
    const ws = makeWorkspace();
    const res = await upload(ws.ctx, makeCollection(ws).id, fileOf("b.txt", TXT));
    expect(readStored(row(res.id).storedName).toString()).toBe(TXT);
  });
});
