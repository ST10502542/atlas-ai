import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { collection, document } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { makeCollection, makeWorkspace, uploadAndIngest } from "../helpers";

const hits = (q: string) => (db.$client.prepare("SELECT rowid FROM chunk_fts WHERE chunk_fts MATCH ?").all(q) as unknown[]).length;

describe("chunk_fts", () => {
  it("matches with porter stemming", async () => {
    const ws = makeWorkspace();
    await uploadAndIngest(ws.ctx, makeCollection(ws).id, "a.txt", "Refunds are issued within five days of the request.");
    expect(hits('"refund"')).toBe(1);
    expect(hits('"zebra"')).toBe(0);
  });

  it("deleting a document removes its chunks from FTS", async () => {
    const ws = makeWorkspace();
    const id = await uploadAndIngest(ws.ctx, makeCollection(ws).id, "a.txt", "Quokka habitat notes for the field team.");
    expect(hits('"quokka"')).toBe(1);
    tenant(ws.ctx).remove(document, id);
    expect(hits('"quokka"')).toBe(0);
  });

  it("deleting a collection removes its documents' chunks from FTS", async () => {
    const ws = makeWorkspace();
    const col = makeCollection(ws);
    await uploadAndIngest(ws.ctx, col.id, "a.txt", "Wombat burrow inspection checklist.");
    expect(hits('"wombat"')).toBe(1);
    tenant(ws.ctx).remove(collection, col.id);
    expect(hits('"wombat"')).toBe(0);
    expect(db.select().from(document).where(eq(document.collectionId, col.id)).all()).toHaveLength(0);
  });
});
