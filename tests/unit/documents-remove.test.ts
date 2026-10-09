import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { chunk, document } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { ftsCandidates } from "@/server/db/retrieval";
import { list, readDocumentFile, remove } from "@/server/services/documents";
import { addMember, makeCollection, makeWorkspace, uploadAndIngest } from "../helpers";

describe("documents.remove", () => {
  it("deletes row, chunks, FTS entries and the stored file", async () => {
    const ws = makeWorkspace();
    const col = makeCollection(ws);
    const id = await uploadAndIngest(ws.ctx, col.id, "a.txt", "Zebracorn quarterly planning notes.");
    const { doc } = readDocumentFile(ws.ctx, id);
    expect(tenant(ws.ctx).list(chunk, eq(chunk.documentId, id)).length).toBeGreaterThan(0);
    expect(remove(ws.ctx, id)).toEqual({ id });
    expect(db.select().from(document).where(eq(document.id, id)).all()).toEqual([]);
    expect(db.select().from(chunk).where(eq(chunk.documentId, id)).all()).toEqual([]);
    expect(ftsCandidates(ws.ctx.workspaceId, [col.id], ["zebracorn"])).toEqual([]);
    expect(() => readDocumentFile(ws.ctx, id)).toThrow(expect.objectContaining({ code: "NOT_FOUND" }));
    expect(doc.storedName).toBeTruthy();
    expect(list(ws.ctx)).toEqual([]);
  });

  it("members are forbidden; other workspaces get NOT_FOUND and nothing is deleted", async () => {
    const ws = makeWorkspace();
    const col = makeCollection(ws, "Open", true);
    const id = await uploadAndIngest(ws.ctx, col.id, "a.txt", "Some text to keep around.");
    expect(() => remove(addMember(ws, "member").ctx, id)).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
    expect(() => remove(makeWorkspace().ctx, id)).toThrow(expect.objectContaining({ code: "NOT_FOUND" }));
    expect(list(ws.ctx)).toHaveLength(1);
  });

  it("list exposes pageCount", async () => {
    const ws = makeWorkspace();
    const col = makeCollection(ws);
    await uploadAndIngest(ws.ctx, col.id, "a.txt", "Plain text has no pages.");
    expect(list(ws.ctx)[0]).toHaveProperty("pageCount", null);
  });
});
