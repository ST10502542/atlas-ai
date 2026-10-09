import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ftsMatch } from "@/server/db/retrieval";
import { collection, collectionMember, document } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { ask } from "@/server/services/chat";
import { addMember, makeCollection, makeWorkspace, uploadAndIngest } from "../helpers";

const TEXT = "Zanzibar quarterly lanterns must be inspected every ninth week by the lantern wardens.";
const Q = "How often are zanzibar lanterns inspected?";

describe("retrieval scope", () => {
  it("never returns another workspace chunks (identical text in both)", async () => {
    const a = makeWorkspace();
    const b = makeWorkspace();
    const docA = await uploadAndIngest(a.ctx, makeCollection(a).id, "a.txt", TEXT);
    const docB = await uploadAndIngest(b.ctx, makeCollection(b).id, "b.txt", TEXT);
    const ra = await ask(a.ctx, { question: Q });
    const rb = await ask(b.ctx, { question: Q });
    expect(ra.message.citations.map((c) => c.documentId)).toEqual([docA]);
    expect(rb.message.citations.map((c) => c.documentId)).toEqual([docB]);
  });

  it("member needs a grant or membersCanView; revoke applies on the next ask", async () => {
    const ws = makeWorkspace();
    const m = addMember(ws, "member");
    const col = makeCollection(ws, "Secret", false);
    await uploadAndIngest(ws.ctx, col.id, "s.txt", TEXT);
    expect((await ask(ws.ctx, { question: Q })).message.answered).toBe(true);
    expect((await ask(m.ctx, { question: Q })).message.answered).toBe(false);

    tenant(ws.ctx).insertMany(collectionMember, [{ collectionId: col.id, userId: m.ctx.userId }]);
    expect((await ask(m.ctx, { question: Q })).message.answered).toBe(true);
    tenant(ws.ctx).deleteWhere(collectionMember, eq(collectionMember.userId, m.ctx.userId));
    expect((await ask(m.ctx, { question: Q })).message.answered).toBe(false);

    tenant(ws.ctx).update(collection, col.id, { membersCanView: true });
    expect((await ask(m.ctx, { question: Q })).message.answered).toBe(true);
  });

  it("never cites processing or failed documents", async () => {
    const ws = makeWorkspace();
    const id = await uploadAndIngest(ws.ctx, makeCollection(ws).id, "a.txt", TEXT);
    for (const status of ["processing", "failed"] as const) {
      tenant(ws.ctx).update(document, id, { status });
      expect((await ask(ws.ctx, { question: Q })).message.citations).toEqual([]);
    }
  });

  it("no permitted collections gives couldn't-find", async () => {
    const ws = makeWorkspace({ role: "member" });
    const r = await ask(ws.ctx, { question: Q });
    expect(r.message).toMatchObject({ answered: false, citations: [] });
  });

  it("FTS MATCH is built only from quoted alphanumeric tokens", () => {
    expect(ftsMatch(["foo", "bar"])).toBe('"foo" OR "bar"');
    expect(ftsMatch(['"foo" OR bar* NEAR(', "a-b", "x:y", "ok1"])).toBe('"ok1"');
  });

  it("hostile question text does not break the search", async () => {
    const ws = makeWorkspace();
    await uploadAndIngest(ws.ctx, makeCollection(ws).id, "a.txt", TEXT);
    const r = await ask(ws.ctx, { question: '"zanzibar" OR lanterns* NEAR( inspected' });
    expect(r.message.answered).toBe(true);
  });
});
