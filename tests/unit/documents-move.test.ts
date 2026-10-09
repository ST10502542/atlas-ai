import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { chunk, document } from "@/server/db/schema";
import { ftsCandidates } from "@/server/db/retrieval";
import { ingestDocument } from "@/server/rag/ingest";
import { ask, getConversation } from "@/server/services/chat";
import { move, reprocess, upload } from "@/server/services/documents";
import { getSummary, summarizeDocument } from "@/server/services/summaries";
import { addMember, fileOf, makeCollection, makeWorkspace, uploadAndIngest } from "../helpers";

const TEXT = "Walrus feeding happens at dawn and dusk every single day.";
const row = (id: string) => db.select().from(document).where(eq(document.id, id)).get()!;

describe("documents.move", () => {
  it("moves the document; FTS/retrieval scoping follows; chunks not duplicated", async () => {
    const ws = makeWorkspace();
    const a = makeCollection(ws);
    const b = makeCollection(ws);
    const id = await uploadAndIngest(ws.ctx, a.id, "w.txt", TEXT);
    const n = db.select().from(chunk).where(eq(chunk.documentId, id)).all().length;
    expect(move(ws.ctx, id, b.id)).toEqual({ id, collectionId: b.id });
    expect(ftsCandidates(ws.ctx.workspaceId, [a.id], ["walrus"])).toEqual([]);
    expect(ftsCandidates(ws.ctx.workspaceId, [b.id], ["walrus"]).length).toBe(n);
  });

  it("member loses access and the old citation becomes unavailable; summary cleared", async () => {
    const ws = makeWorkspace();
    const open = makeCollection(ws, "Open", true);
    const closed = makeCollection(ws, "Closed", false);
    const m = addMember(ws, "member");
    const id = await uploadAndIngest(ws.ctx, open.id, "w.txt", TEXT);
    await summarizeDocument(ws.ctx, { documentId: id });
    const r = await ask(m.ctx, { question: "When does walrus feeding happen?" });
    expect(getConversation(m.ctx, r.conversationId).messages[1].citations[0]).toMatchObject({ available: true, collectionName: "Open" });
    move(ws.ctx, id, closed.id);
    expect(row(id).summaryJson).toBeNull();
    expect(getConversation(m.ctx, r.conversationId).messages[1].citations[0]).toEqual({ n: 1, available: false });
    expect(() => getSummary(m.ctx, id)).toThrow(expect.objectContaining({ code: "NOT_FOUND" }));
    // admin still sees it, with the live collection name
    expect(getConversation(ws.ctx, (await ask(ws.ctx, { question: "When does walrus feeding happen?" })).conversationId).messages[1].citations[0]).toMatchObject({ collectionName: "Closed" });
  });

  it("existing citation shows the new collection name to a user who can see both", async () => {
    const ws = makeWorkspace();
    const a = makeCollection(ws, "Alpha");
    const b = makeCollection(ws, "Beta");
    const id = await uploadAndIngest(ws.ctx, a.id, "w.txt", TEXT);
    const r = await ask(ws.ctx, { question: "When does walrus feeding happen?" });
    move(ws.ctx, id, b.id);
    expect(getConversation(ws.ctx, r.conversationId).messages[1].citations[0]).toMatchObject({ collectionName: "Beta" });
  });

  it("a summary generated across a move is not saved (no stale collection name)", async () => {
    const ws = makeWorkspace();
    const a = makeCollection(ws, "Alpha");
    const b = makeCollection(ws, "Beta");
    const id = await uploadAndIngest(ws.ctx, a.id, "w.txt", TEXT);
    const pending = summarizeDocument(ws.ctx, { documentId: id }); // suspended at its first await
    move(ws.ctx, id, b.id);
    await expect(pending).rejects.toMatchObject({ code: "CONFLICT" });
    expect(row(id).summaryJson).toBeNull();
  });

  it("CONFLICT on duplicate content in target; nothing changes", async () => {
    const ws = makeWorkspace();
    const a = makeCollection(ws);
    const b = makeCollection(ws);
    const id = await uploadAndIngest(ws.ctx, a.id, "w.txt", TEXT);
    await uploadAndIngest(ws.ctx, b.id, "copy.txt", TEXT);
    expect(() => move(ws.ctx, id, b.id)).toThrow(expect.objectContaining({ code: "CONFLICT" }));
    expect(row(id).collectionId).toBe(a.id);
  });

  it("forbidden for members; foreign workspace/collection is NOT_FOUND; same-collection is a no-op", async () => {
    const ws = makeWorkspace();
    const a = makeCollection(ws, "A", true);
    const b = makeCollection(ws, "B", true);
    const id = await uploadAndIngest(ws.ctx, a.id, "w.txt", TEXT);
    expect(() => move(addMember(ws, "member").ctx, id, b.id)).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
    const other = makeWorkspace();
    expect(() => move(other.ctx, id, makeCollection(other).id)).toThrow(expect.objectContaining({ code: "NOT_FOUND" }));
    expect(() => move(ws.ctx, id, makeCollection(other).id)).toThrow(expect.objectContaining({ code: "NOT_FOUND" }));
    expect(move(ws.ctx, id, a.id).collectionId).toBe(a.id);
  });
});

describe("documents.reprocess", () => {
  it("failed/ready -> processing -> ready; clears summary; no duplicate chunks", async () => {
    const ws = makeWorkspace();
    const id = await uploadAndIngest(ws.ctx, makeCollection(ws).id, "w.txt", TEXT);
    await summarizeDocument(ws.ctx, { documentId: id });
    const n = db.select().from(chunk).where(eq(chunk.documentId, id)).all().length;
    expect(reprocess(ws.ctx, id)).toEqual({ id, status: "processing", started: true });
    expect(row(id)).toMatchObject({ status: "processing", summaryJson: null });
    await ingestDocument(ws.ctx.workspaceId, id);
    expect(row(id).status).toBe("ready");
    expect(db.select().from(chunk).where(eq(chunk.documentId, id)).all().length).toBe(n);
  });

  it("idempotent while processing; forbidden for members; foreign NOT_FOUND", async () => {
    const ws = makeWorkspace();
    const id = (await upload(ws.ctx, makeCollection(ws, "X", true).id, fileOf("w.txt", TEXT))).id;
    expect(reprocess(ws.ctx, id)).toEqual({ id, status: "processing", started: false });
    expect(() => reprocess(addMember(ws, "member").ctx, id)).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
    expect(() => reprocess(makeWorkspace().ctx, id)).toThrow(expect.objectContaining({ code: "NOT_FOUND" }));
  });

  it("a failed document can be re-processed back to ready", async () => {
    const ws = makeWorkspace();
    const id = await uploadAndIngest(ws.ctx, makeCollection(ws).id, "w.txt", TEXT);
    db.update(document).set({ status: "failed", failureReason: "x" }).where(eq(document.id, id)).run();
    expect(reprocess(ws.ctx, id).started).toBe(true);
    await ingestDocument(ws.ctx.workspaceId, id);
    expect(row(id)).toMatchObject({ status: "ready", failureReason: null });
  });
});
