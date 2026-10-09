import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { chunk, document } from "@/server/db/schema";
import { permittedCollectionIds } from "@/server/services/access";
import * as c from "@/server/services/collections";
import { list as listDocs, getForPreview } from "@/server/services/documents";
import { storedPath } from "@/server/storage";
import { addMember, makeCollection, makeWorkspace, uploadAndIngest } from "../helpers";

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as { code?: string }).code;
  }
};

describe("collections", () => {
  it("create/rename: unique ignoring case, members forbidden", () => {
    const ws = makeWorkspace();
    const m = addMember(ws, "member");
    const { id } = c.create(ws.ctx, { name: "Legal" });
    expect(code(() => c.create(ws.ctx, { name: "LEGAL" }))).toBe("CONFLICT");
    const other = c.create(ws.ctx, { name: "HR" });
    expect(code(() => c.rename(ws.ctx, other.id, { name: "legal" }))).toBe("CONFLICT");
    c.rename(ws.ctx, id, { name: "LEGAL", description: "x" }); // own name, new case
    expect(code(() => c.create(m.ctx, { name: "Nope" }))).toBe("FORBIDDEN");
    expect(code(() => c.rename(m.ctx, id, { name: "Nope" }))).toBe("FORBIDDEN");
    expect(code(() => c.remove(m.ctx, id))).toBe("FORBIDDEN");
    expect(code(() => c.grant(m.ctx, id, m.ctx.userId))).toBe("FORBIDDEN");
    expect(code(() => c.setMembersCanView(m.ctx, id, true))).toBe("FORBIDDEN");
    expect(code(() => c.revoke(m.ctx, id, m.ctx.userId))).toBe("FORBIDDEN");
    expect(code(() => c.grantableMembers(m.ctx))).toBe("FORBIDDEN");
  });

  it("same name allowed in another workspace; foreign ids are NOT_FOUND", () => {
    const a = makeWorkspace();
    const b = makeWorkspace();
    c.create(a.ctx, { name: "Shared" });
    const bc = c.create(b.ctx, { name: "Shared" });
    expect(code(() => c.rename(a.ctx, bc.id, { name: "X" }))).toBe("NOT_FOUND");
    expect(code(() => c.remove(a.ctx, bc.id))).toBe("NOT_FOUND");
    expect(code(() => c.grant(a.ctx, bc.id, a.ctx.userId))).toBe("NOT_FOUND");
    expect(code(() => c.revoke(a.ctx, bc.id, a.ctx.userId))).toBe("NOT_FOUND");
    expect(code(() => c.setMembersCanView(a.ctx, bc.id, true))).toBe("NOT_FOUND");
    expect(listDocs(a.ctx, { collectionId: bc.id })).toEqual([]); // ?collection= with a foreign id: same as empty
  });

  it("grant/revoke drive permittedCollectionIds, documents.list and preview", async () => {
    const ws = makeWorkspace();
    const m = addMember(ws, "member");
    const other = addMember(ws, "member");
    const { id } = makeCollection(ws, "Contracts");
    const docId = await uploadAndIngest(ws.ctx, id, "a.txt", "Termination needs thirty days notice.");
    expect(permittedCollectionIds(m.ctx)).not.toContain(id);
    expect(listDocs(m.ctx, { collectionId: id })).toEqual([]);

    c.grant(ws.ctx, id, m.ctx.userId);
    c.grant(ws.ctx, id, m.ctx.userId); // idempotent
    expect(permittedCollectionIds(m.ctx)).toContain(id);
    expect(listDocs(m.ctx, { collectionId: id })).toHaveLength(1);
    expect(getForPreview(m.ctx, docId).id).toBe(docId);
    expect(permittedCollectionIds(other.ctx)).not.toContain(id);
    expect(c.list(m.ctx).map((x) => x.id)).toEqual([id]);
    expect(c.list(m.ctx)[0].grants).toEqual([]); // members never see grants
    expect(c.list(ws.ctx)[0].grants.map((g) => g.userId)).toEqual([m.ctx.userId]);

    c.revoke(ws.ctx, id, m.ctx.userId);
    expect(permittedCollectionIds(m.ctx)).not.toContain(id);
    expect(code(() => getForPreview(m.ctx, docId))).toBe("NOT_FOUND");
    expect(listDocs(m.ctx)).toEqual([]);
  });

  it("members-can-view flag opens to all members and closes again", () => {
    const ws = makeWorkspace();
    const m = addMember(ws, "member");
    const { id } = makeCollection(ws, "Open");
    c.setMembersCanView(ws.ctx, id, true);
    expect(permittedCollectionIds(m.ctx)).toContain(id);
    c.setMembersCanView(ws.ctx, id, false);
    expect(permittedCollectionIds(m.ctx)).not.toContain(id);
  });

  it("grant rejects admins/owners, non-members and foreign users", () => {
    const ws = makeWorkspace();
    const admin = addMember(ws, "admin");
    const stranger = makeWorkspace();
    const { id } = makeCollection(ws, "C");
    expect(code(() => c.grant(ws.ctx, id, admin.ctx.userId))).toBe("VALIDATION");
    expect(code(() => c.grant(ws.ctx, id, ws.ctx.userId))).toBe("VALIDATION");
    expect(code(() => c.grant(ws.ctx, id, stranger.ctx.userId))).toBe("VALIDATION");
    expect(c.grantableMembers(ws.ctx)).toEqual([]);
  });

  it("delete removes documents, passages, FTS rows, grants and stored files", async () => {
    const ws = makeWorkspace();
    const m = addMember(ws, "member");
    const { id } = makeCollection(ws, "Doomed");
    const keep = makeCollection(ws, "Keep");
    c.grant(ws.ctx, id, m.ctx.userId);
    const docId = await uploadAndIngest(ws.ctx, id, "d.txt", "Zebracorn quarterly figures.");
    await uploadAndIngest(ws.ctx, keep.id, "k.txt", "Zebracorn stays.");
    const file = storedPath(db.select().from(document).where(eq(document.id, docId)).get()!.storedName);
    expect(fs.existsSync(file)).toBe(true);

    c.remove(ws.ctx, id);
    expect(fs.existsSync(file)).toBe(false);
    expect(db.select().from(document).where(eq(document.id, docId)).all()).toEqual([]);
    expect(db.select().from(chunk).where(eq(chunk.documentId, docId)).all()).toEqual([]);
    expect(permittedCollectionIds(m.ctx)).not.toContain(id);
    expect(c.list(ws.ctx).map((x) => x.name)).toEqual(["Keep"]);
    expect(c.list(ws.ctx)[0].documentCount).toBe(1);
    expect(code(() => c.remove(ws.ctx, id))).toBe("NOT_FOUND");
  });
});
