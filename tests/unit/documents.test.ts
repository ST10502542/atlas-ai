import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { collectionMember, document } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { list, STALE_PROCESSING_MS, upload, viewableDocument } from "@/server/services/documents";
import { permittedCollectionIds } from "@/server/services/access";
import { addMember, fileOf, makeCollection, makeWorkspace, uploadAndIngest } from "../helpers";

describe("documents service (slice 2 parts)", () => {
  it("permittedCollectionIds: admin sees all; member sees membersCanView plus grants only", () => {
    const ws = makeWorkspace();
    const open = makeCollection(ws, "Open", true);
    const granted = makeCollection(ws, "Granted");
    const hidden = makeCollection(ws, "Hidden");
    const member = addMember(ws, "member");
    tenant(ws.ctx).insertMany(collectionMember, [{ collectionId: granted.id, userId: member.ctx.userId }]);
    expect(permittedCollectionIds(ws.ctx).sort()).toEqual([open.id, granted.id, hidden.id].sort());
    expect(permittedCollectionIds(member.ctx).sort()).toEqual([open.id, granted.id].sort());
  });

  it("viewableDocument: NOT_FOUND for unpermitted, foreign and unknown documents", async () => {
    const ws = makeWorkspace();
    const other = makeWorkspace();
    const secret = makeCollection(ws, "Secret");
    const id = await uploadAndIngest(ws.ctx, secret.id, "a.txt", "Some secret text for admins only.");
    expect(viewableDocument(ws.ctx, id).id).toBe(id);
    expect(() => viewableDocument(addMember(ws, "member").ctx, id)).toThrow(expect.objectContaining({ code: "NOT_FOUND" }));
    expect(() => viewableDocument(other.ctx, id)).toThrow(expect.objectContaining({ code: "NOT_FOUND" }));
    expect(() => viewableDocument(ws.ctx, "nope")).toThrow(expect.objectContaining({ code: "NOT_FOUND" }));
  });

  it("list shows every status for permitted collections and fails stale processing rows", async () => {
    const ws = makeWorkspace();
    const col = makeCollection(ws);
    const res = await upload(ws.ctx, col.id, fileOf("a.txt", "Waiting to be processed forever."));
    expect(list(ws.ctx).map((d) => [d.name, d.status])).toEqual([["a.txt", "processing"]]);
    db.update(document).set({ updatedAt: new Date(Date.now() - STALE_PROCESSING_MS - 1000) }).where(eq(document.id, res.id)).run();
    expect(list(ws.ctx)[0]).toMatchObject({ status: "failed", failureReason: "Processing was interrupted. Re-process to try again." });
    expect(list(addMember(ws, "member").ctx)).toEqual([]);
    expect(list(makeWorkspace().ctx)).toEqual([]);
  });
});
