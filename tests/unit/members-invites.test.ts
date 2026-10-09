import { createHash } from "node:crypto";
import { and, count, eq } from "drizzle-orm";
import { claimInvite, unclaimInvite } from "@/server/db/identity";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { collectionMember, conversation, invite, member, session, user, workspace } from "@/server/db/schema";
import { DEMO_SLUG } from "@/server/seed/constants";
import { acceptInvite, acceptInviteAsUser, createInvite, getInviteState, list, revokeInvite } from "@/server/services/invites";
import { changeRole, list as listMembers, removeMember } from "@/server/services/members";
import { permittedCollectionIds } from "@/server/services/access";
import { addMember, makeCollection, makeWorkspace } from "../helpers";

const tokenOf = (url: string) => url.replace("/invite/", "");
const join = (token: string, email: string, now?: Date) => acceptInvite({ token, name: "New Person", email, password: "password123" }, now);
const mk = (ctx: Parameters<typeof createInvite>[0], role: "admin" | "member" = "member", now?: Date) => {
  const known = new Set(list(ctx, now).map((i) => i.id));
  const { url } = createInvite(ctx, { role }, now);
  return { token: tokenOf(url), id: list(ctx, now).find((i) => !known.has(i.id))!.id };
};
const users = () => db.select({ n: count() }).from(user).get()!.n;
const roleOf = (userId: string) => db.select().from(member).where(eq(member.userId, userId)).get()?.role;

describe("invites", () => {
  it("stores only the hash, valid for 7 days, member cannot create", () => {
    const { ctx } = makeWorkspace();
    const now = new Date();
    const { url, expiresAt } = createInvite(ctx, { role: "admin" }, now);
    const token = tokenOf(url);
    expect(expiresAt.getTime() - now.getTime()).toBe(7 * 86_400_000);
    const row = db.select().from(invite).where(eq(invite.workspaceId, ctx.workspaceId)).get()!;
    expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.tokenHash).not.toContain(token);
    expect(getInviteState(token)).toMatchObject({ state: "valid", role: "admin" });
    expect(() => createInvite(addMember({ ctx }, "member").ctx, { role: "member" })).toThrowError(expect.objectContaining({ code: "FORBIDDEN" }));
  });

  it("new user joins with the invited role; link is single use", async () => {
    const { ctx } = makeWorkspace();
    const { token } = mk(ctx, "admin");
    const { userId } = await join(token, "joiner@example.com");
    expect(db.select().from(member).where(eq(member.userId, userId)).get()).toMatchObject({ role: "admin", workspaceId: ctx.workspaceId });
    expect(list(ctx)).toHaveLength(0);
    await expect(join(token, "again@example.com")).rejects.toMatchObject({ code: "CONFLICT", message: "This invite link is invalid or has expired" });
  });

  it("expired, used and revoked invites are rejected and create no user", async () => {
    const { ctx } = makeWorkspace();
    const now = new Date();
    const expired = mk(ctx, "member", now);
    const used = mk(ctx);
    const revoked = mk(ctx);
    await join(used.token, "first@example.com");
    revokeInvite(ctx, { id: revoked.id });
    const before = users();
    const later = new Date(now.getTime() + 7 * 86_400_000 + 1);
    for (const [token, at] of [[expired.token, later], [used.token, undefined], [revoked.token, undefined]] as const) {
      await expect(join(token, `x${users()}@example.com`, at)).rejects.toMatchObject({ code: "CONFLICT" });
    }
    expect(users()).toBe(before);
    expect(getInviteState(expired.token, later).state).toBe("invalid");
    expect(getInviteState("nonsense").state).toBe("invalid");
  });

  it("existing email keeps the invite usable", async () => {
    const { ctx } = makeWorkspace();
    await join(mk(ctx).token, "taken@example.com");
    const { token } = mk(ctx);
    await expect(join(token, "taken@example.com")).rejects.toMatchObject({ code: "CONFLICT" });
    expect(getInviteState(token).state).toBe("valid");
    await expect(join(token, "fresh@example.com")).resolves.toBeTruthy();
  });

  it("concurrent double accept leaves exactly one new member", async () => {
    const { ctx } = makeWorkspace();
    const { token } = mk(ctx);
    const results = await Promise.allSettled([join(token, "p@example.com"), join(token, "q@example.com")]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(db.select({ n: count() }).from(member).where(eq(member.workspaceId, ctx.workspaceId)).get()!.n).toBe(2);
  });

  it("weak password is a validation error and does not consume the invite", async () => {
    const { ctx } = makeWorkspace();
    const { token } = mk(ctx);
    await expect(acceptInvite({ token, name: "A", email: "w@example.com", password: "short" })).rejects.toMatchObject({ code: "VALIDATION" });
    expect(getInviteState(token).state).toBe("valid");
  });

  it("a user already in a workspace is blocked and the invite stays usable", () => {
    const a = makeWorkspace();
    const b = makeWorkspace();
    const { token } = mk(a.ctx);
    expect(() => acceptInviteAsUser(b.ctx.userId, token)).toThrowError(expect.objectContaining({ code: "CONFLICT", message: "You already belong to a workspace" }));
    expect(getInviteState(token).state).toBe("valid");
  });

  it("a removed member (existing user, no workspace) can accept an invite", () => {
    const a = makeWorkspace();
    const m = addMember(a, "member");
    removeMember(a.ctx, { userId: m.ctx.userId });
    const { token } = mk(a.ctx, "admin");
    acceptInviteAsUser(m.ctx.userId, token);
    expect(roleOf(m.ctx.userId)).toBe("admin");
    expect(() => acceptInviteAsUser(m.ctx.userId, token)).toThrowError(expect.objectContaining({ code: "CONFLICT" }));
  });

  it("revoke is workspace scoped, and the demo workspace is guarded", () => {
    const a = makeWorkspace();
    const b = makeWorkspace();
    const { id } = mk(a.ctx);
    expect(() => revokeInvite(b.ctx, { id })).toThrowError(expect.objectContaining({ code: "NOT_FOUND" }));
    expect(() => revokeInvite(addMember(a, "member").ctx, { id })).toThrowError(expect.objectContaining({ code: "FORBIDDEN" }));
    const demo = makeWorkspace();
    db.update(workspace).set({ slug: DEMO_SLUG }).where(eq(workspace.id, demo.ctx.workspaceId)).run();
    const dctx = { ...demo.ctx, workspaceSlug: DEMO_SLUG };
    expect(() => createInvite(dctx, { role: "member" })).toThrowError(expect.objectContaining({ message: "Disabled in the demo workspace" }));
  });
});

describe("members", () => {
  it("lists members; plain members are forbidden", () => {
    const ws = makeWorkspace();
    const m = addMember(ws, "member");
    expect(listMembers(ws.ctx).map((x) => x.userId).sort()).toEqual([ws.ctx.userId, m.ctx.userId].sort());
    expect(() => listMembers(m.ctx)).toThrowError(expect.objectContaining({ code: "FORBIDDEN" }));
  });

  it("role matrix: owner and admin change members; owner, self and member actors are rejected", () => {
    const ws = makeWorkspace();
    const admin = addMember(ws, "admin");
    const admin2 = addMember(ws, "admin");
    const m = addMember(ws, "member");
    changeRole(ws.ctx, { userId: m.ctx.userId, role: "admin" });
    expect(roleOf(m.ctx.userId)).toBe("admin");
    changeRole(admin.ctx, { userId: m.ctx.userId, role: "member" });
    expect(roleOf(m.ctx.userId)).toBe("member");
    const forbid = expect.objectContaining({ code: "FORBIDDEN" });
    expect(() => changeRole(admin.ctx, { userId: ws.ctx.userId, role: "member" })).toThrowError(forbid); // admin cannot touch owner
    expect(() => removeMember(admin.ctx, { userId: ws.ctx.userId })).toThrowError(forbid);
    expect(() => changeRole(ws.ctx, { userId: ws.ctx.userId, role: "admin" })).toThrowError(forbid); // last owner cannot be demoted
    expect(() => removeMember(ws.ctx, { userId: ws.ctx.userId })).toThrowError(forbid); // nor removed
    expect(() => changeRole(admin.ctx, { userId: admin.ctx.userId, role: "member" })).toThrowError(forbid); // self
    expect(() => changeRole(m.ctx, { userId: admin2.ctx.userId, role: "member" })).toThrowError(forbid);
    expect(() => removeMember(m.ctx, { userId: admin2.ctx.userId })).toThrowError(forbid);
    expect(roleOf(ws.ctx.userId)).toBe("owner");
  });

  it("targets in another workspace are NOT_FOUND", () => {
    const a = makeWorkspace();
    const b = makeWorkspace();
    expect(() => changeRole(a.ctx, { userId: b.ctx.userId, role: "admin" })).toThrowError(expect.objectContaining({ code: "NOT_FOUND" }));
    expect(() => removeMember(a.ctx, { userId: b.ctx.userId })).toThrowError(expect.objectContaining({ code: "NOT_FOUND" }));
    expect(roleOf(b.ctx.userId)).toBe("owner");
  });

  it("remove deletes member, sessions and grants, revokes their invites; keeps user and conversations", () => {
    const ws = makeWorkspace();
    const victim = addMember(ws, "admin");
    const other = addMember(ws, "member");
    const col = makeCollection(ws, "Private");
    db.insert(collectionMember).values([
      { workspaceId: ws.ctx.workspaceId, collectionId: col.id, userId: victim.ctx.userId },
      { workspaceId: ws.ctx.workspaceId, collectionId: col.id, userId: other.ctx.userId },
    ]).run();
    for (const u of [victim, other])
      db.insert(session).values({ id: `s-${u.ctx.userId}`, token: `t-${u.ctx.userId}`, userId: u.ctx.userId, expiresAt: new Date(Date.now() + 1e6) }).run();
    const convId = crypto.randomUUID();
    db.insert(conversation).values({ id: convId, workspaceId: ws.ctx.workspaceId, userId: victim.ctx.userId, title: "t" }).run();
    const { token } = mk(victim.ctx);

    removeMember(ws.ctx, { userId: victim.ctx.userId });

    expect(roleOf(victim.ctx.userId)).toBeUndefined();
    expect(db.select().from(session).where(eq(session.userId, victim.ctx.userId)).all()).toHaveLength(0);
    expect(db.select().from(session).where(eq(session.userId, other.ctx.userId)).all()).toHaveLength(1);
    expect(db.select().from(collectionMember).where(eq(collectionMember.userId, victim.ctx.userId)).all()).toHaveLength(0);
    expect(db.select().from(collectionMember).where(eq(collectionMember.userId, other.ctx.userId)).all()).toHaveLength(1);
    expect(db.select().from(user).where(eq(user.id, victim.ctx.userId)).get()).toBeTruthy();
    expect(db.select().from(conversation).where(eq(conversation.id, convId)).get()).toBeTruthy();
    expect(getInviteState(token).state).toBe("invalid");
  });

  it("an invite mid-claim when its inviter is removed stays dead if the accept then fails (unclaim)", () => {
    const ws = makeWorkspace();
    const victim = addMember(ws, "admin");
    const { token, id } = mk(victim.ctx);
    const inv = claimInvite(createHash("sha256").update(token).digest("hex"), new Date())!; // acceptInvite is awaiting signUp
    removeMember(ws.ctx, { userId: victim.ctx.userId });
    unclaimInvite(inv.id); // signUp failed -> the invite is handed back
    expect(inv.id).toBe(id);
    expect(getInviteState(token).state).toBe("invalid");
  });

  it("demoting revokes the member's pending invites; promoting drops stale grants", () => {
    const ws = makeWorkspace();
    const admin = addMember(ws, "admin");
    const { token } = mk(admin.ctx);
    changeRole(ws.ctx, { userId: admin.ctx.userId, role: "member" });
    expect(getInviteState(token).state).toBe("invalid");
    const col = makeCollection(ws, "Granted");
    db.insert(collectionMember).values({ workspaceId: ws.ctx.workspaceId, collectionId: col.id, userId: admin.ctx.userId }).run();
    changeRole(ws.ctx, { userId: admin.ctx.userId, role: "admin" });
    changeRole(ws.ctx, { userId: admin.ctx.userId, role: "member" });
    expect(permittedCollectionIds({ ...admin.ctx, role: "member" })).not.toContain(col.id);
    expect(db.select({ n: count() }).from(collectionMember).where(and(eq(collectionMember.userId, admin.ctx.userId))).get()!.n).toBe(0);
  });

  it("the demo workspace blocks role changes and removal", () => {
    const ws = makeWorkspace();
    const m = addMember(ws, "member");
    const dctx = { ...ws.ctx, workspaceSlug: DEMO_SLUG };
    const demo = expect.objectContaining({ message: "Disabled in the demo workspace" });
    expect(() => changeRole(dctx, { userId: m.ctx.userId, role: "admin" })).toThrowError(demo);
    expect(() => removeMember(dctx, { userId: m.ctx.userId })).toThrowError(demo);
  });
});
