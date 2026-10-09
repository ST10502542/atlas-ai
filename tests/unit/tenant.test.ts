import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { TENANT_TABLES, member, user } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { addMember, makeWorkspace } from "../helpers";

describe("tenant()", () => {
  it("every tenant table has a workspaceId column", () => {
    for (const table of TENANT_TABLES) expect(table.workspaceId).toBeDefined();
  });

  it("insert overrides a forged workspaceId", () => {
    const a = makeWorkspace();
    const b = makeWorkspace();
    const uid = crypto.randomUUID();
    db.insert(user).values({ id: uid, name: "X", email: `${uid}@t.dev` }).run();
    const row = tenant(a.ctx).insert(member, { userId: uid, role: "member", workspaceId: b.ctx.workspaceId });
    expect(row.workspaceId).toBe(a.ctx.workspaceId);
  });

  it("get/update/remove on another tenant's id throw NOT_FOUND and leave the row unchanged", () => {
    const a = makeWorkspace();
    const b = makeWorkspace();
    const bRow = db.select().from(member).where(eq(member.userId, b.ctx.userId)).get()!;
    const t = tenant(a.ctx);
    for (const fn of [
      () => t.get(member, bRow.id),
      () => t.update(member, bRow.id, { role: "admin" }),
      () => t.remove(member, bRow.id),
    ]) {
      expect(fn).toThrowError(expect.objectContaining({ code: "NOT_FOUND" }));
    }
    expect(db.select().from(member).where(eq(member.id, bRow.id)).get()).toEqual(bRow);
  });

  it("update never changes workspaceId", () => {
    const a = makeWorkspace();
    const b = makeWorkspace();
    const row = db.select().from(member).where(eq(member.userId, a.ctx.userId)).get()!;
    const out = tenant(a.ctx).update(member, row.id, { role: "admin", workspaceId: b.ctx.workspaceId });
    expect(out.workspaceId).toBe(a.ctx.workspaceId);
    expect(out.role).toBe("admin");
  });

  it("assertMember accepts members and rejects outsiders", () => {
    const a = makeWorkspace();
    const b = makeWorkspace();
    const m = addMember(a, "member");
    const t = tenant(a.ctx);
    expect(() => t.assertMember(m.ctx.userId)).not.toThrow();
    expect(() => t.assertMember(b.ctx.userId)).toThrowError(expect.objectContaining({ code: "VALIDATION" }));
  });

  it("list returns only this workspace's rows", () => {
    const a = makeWorkspace();
    makeWorkspace();
    addMember(a, "admin");
    expect(tenant(a.ctx).list(member)).toHaveLength(2);
  });

  it("select / updateWhere / deleteWhere never touch another workspace's rows", () => {
    const a = makeWorkspace();
    const b = makeWorkspace();
    const t = tenant(a.ctx);
    expect(t.select({ id: member.id }, member).all()).toHaveLength(1);
    t.updateWhere(member, { role: "admin", workspaceId: b.ctx.workspaceId }, eq(member.role, "owner"));
    expect(db.select().from(member).where(eq(member.workspaceId, b.ctx.workspaceId)).get()?.role).toBe("owner");
    expect(db.select().from(member).where(eq(member.userId, a.ctx.userId)).get()?.role).toBe("admin");
    t.deleteWhere(member);
    expect(db.select().from(member).where(eq(member.workspaceId, b.ctx.workspaceId)).all()).toHaveLength(1);
    expect(db.select().from(member).where(eq(member.workspaceId, a.ctx.workspaceId)).all()).toHaveLength(0);
  });

  it("transaction rolls back on throw", () => {
    const a = makeWorkspace();
    expect(() =>
      tenant(a.ctx).transaction((t) => {
        t.deleteWhere(member);
        throw new Error("boom");
      }),
    ).toThrow("boom");
    expect(tenant(a.ctx).list(member)).toHaveLength(1);
  });
});
