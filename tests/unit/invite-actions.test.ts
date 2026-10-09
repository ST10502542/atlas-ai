import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ ip: "shared" }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ set() {}, get() {}, delete() {} }) }));
vi.mock("@/server/client-ip", () => ({ clientIp: () => h.ip }));

import { acceptInvite, acceptInviteWithPassword } from "@/server/actions/invites";
import { signOut } from "@/server/actions/auth";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { findUserByEmail } from "@/server/db/identity";
import { member, session } from "@/server/db/schema";
import { createInvite, getInviteState, viewerWorkspaceName, acceptInvite as joinNew } from "@/server/services/invites";
import { removeMember } from "@/server/services/members";
import { makeWorkspace } from "../helpers";

const mk = (ctx: Parameters<typeof createInvite>[0], role: "admin" | "member" = "member") => createInvite(ctx, { role }).url.replace("/invite/", "");
const rowOf = (userId: string) => db.select().from(member).where(eq(member.userId, userId)).get();
const sessionsOf = (userId: string) => db.select().from(session).where(eq(session.userId, userId)).all().length;
const redirectOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return (e as { digest?: string }).digest?.split(";")[2];
  }
};
/** A real account (Better Auth) that joined through an invite, with a live session, then gets removed. */
async function removedMember(ws: ReturnType<typeof makeWorkspace>, email: string) {
  const { userId } = await joinNew({ token: mk(ws.ctx), name: "Rem Oved", email, password: "password123" });
  await auth.api.signInEmail({ body: { email, password: "password123" } });
  expect(sessionsOf(userId)).toBe(1);
  removeMember(ws.ctx, { userId });
  return userId;
}

describe("remove -> re-invite -> sign in and join", () => {
  it("full loop: plain accept says has-account, wrong password keeps the invite, right password joins with the new role", async () => {
    h.ip = "shared";
    const ws = makeWorkspace();
    const userId = await removedMember(ws, "loop@example.com");
    expect(rowOf(userId)).toBeUndefined();
    expect(sessionsOf(userId)).toBe(0);

    const token = mk(ws.ctx, "admin");
    const asNew = await acceptInvite({ token, name: "Rem", email: "loop@example.com", password: "password123" });
    expect(asNew).toMatchObject({ ok: false, error: { code: "CONFLICT", message: expect.stringContaining("already has an account") } });

    const bad = await acceptInviteWithPassword({ token, email: "loop@example.com", password: "nope-nope" });
    expect(bad).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED", message: "Invalid email or password" } });
    expect(getInviteState(token).state).toBe("valid");
    expect(rowOf(userId)).toBeUndefined();

    expect(await redirectOf(acceptInviteWithPassword({ token, email: " Loop@Example.com ", password: "password123" }))).toBe("/chat");
    expect(rowOf(userId)).toMatchObject({ role: "admin", workspaceId: ws.ctx.workspaceId });
    expect(sessionsOf(userId)).toBe(1); // signed in for the redirect
    expect(getInviteState(token).state).toBe("invalid");
    expect(findUserByEmail("loop@example.com")?.id).toBe(userId); // same account, no duplicate
  });

  it("invalid invite after a correct password: nothing is joined and no session is kept", async () => {
    const ws = makeWorkspace();
    const userId = await removedMember(ws, "inv@example.com");
    const res = await acceptInviteWithPassword({ token: "bogus", email: "inv@example.com", password: "password123" });
    expect(res).toMatchObject({ ok: false, error: { code: "CONFLICT", message: "This invite link is invalid or has expired" } });
    expect(rowOf(userId)).toBeUndefined();
    expect(sessionsOf(userId)).toBe(0);
  });

  it("account that already has a workspace is refused, the invite stays usable, its session is kept", async () => {
    const a = makeWorkspace();
    const b = makeWorkspace();
    const { userId } = await joinNew({ token: mk(b.ctx), name: "Has Ws", email: "hasws@example.com", password: "password123" });
    const token = mk(a.ctx);
    const res = await acceptInviteWithPassword({ token, email: "hasws@example.com", password: "password123" });
    expect(res).toMatchObject({ ok: false, error: { code: "CONFLICT", message: "You already belong to a workspace" } });
    expect(getInviteState(token).state).toBe("valid");
    expect(rowOf(userId)?.workspaceId).toBe(b.ctx.workspaceId);
    expect(viewerWorkspaceName(userId)).toBe(b.ctx.workspaceName);
  });

  it("is throttled like signIn: 10 failures per (ip,email), then RATE_LIMITED even with the right password", async () => {
    h.ip = "7.7.7.7";
    const ws = makeWorkspace();
    await removedMember(ws, "thr@example.com");
    const token = mk(ws.ctx);
    for (let i = 0; i < 10; i++) {
      expect(await acceptInviteWithPassword({ token, email: "thr@example.com", password: "wrong-pass" })).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
    }
    expect(await acceptInviteWithPassword({ token, email: "thr@example.com", password: "password123" })).toMatchObject({ error: { code: "RATE_LIMITED" } });
    expect(getInviteState(token).state).toBe("valid");
    h.ip = "shared";
  });
});

describe("acceptInvite action", () => {
  it("rate limit: 20 per 15 min per known IP, looser (200) when the IP is unknown", async () => {
    h.ip = "8.8.8.8";
    for (let i = 0; i < 20; i++) expect(await acceptInvite({ token: "bogus" })).toMatchObject({ error: { code: "VALIDATION" } });
    expect(await acceptInvite({ token: "bogus" })).toMatchObject({ error: { code: "RATE_LIMITED" } });
    h.ip = "shared";
    for (let i = 0; i < 30; i++) expect(await acceptInvite({ token: "bogus" })).toMatchObject({ error: { code: "VALIDATION" } });
  });

  it("session branch: a signed-in workspace-less user joins directly; one with a workspace is refused", async () => {
    h.ip = "shared";
    const ws = makeWorkspace();
    const userId = await removedMember(ws, "sess@example.com");
    const spy = vi.spyOn(auth.api, "getSession");
    spy.mockResolvedValue({ user: { id: userId } } as never);
    const token = mk(ws.ctx);
    expect(await redirectOf(acceptInvite({ token }))).toBe("/chat");
    expect(rowOf(userId)).toMatchObject({ role: "member" });
    const t2 = mk(ws.ctx);
    expect(await acceptInvite({ token: t2 })).toMatchObject({ ok: false, error: { code: "CONFLICT", message: "You already belong to a workspace" } });
    expect(getInviteState(t2).state).toBe("valid");
    spy.mockRestore();
  });
});

describe("signOut next", () => {
  it("returns to an invite link, but ignores anything else", async () => {
    expect(await redirectOf(signOut({ next: "/invite/abc_DEF-123" }))).toBe("/invite/abc_DEF-123");
    for (const next of ["https://evil.example/invite/x", "//evil.example", "/chat", "/invite/a/../b"]) expect(await redirectOf(signOut({ next }))).toBe("/login");
    expect(await redirectOf(signOut({}))).toBe("/login");
  });
});
