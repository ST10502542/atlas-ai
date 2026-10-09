import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ ip: "shared", signInEmail: vi.fn(), getSession: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/server/client-ip", () => ({ clientIp: () => h.ip }));
vi.mock("@/server/auth", () => ({ auth: { api: { signInEmail: h.signInEmail, getSession: h.getSession, signOut: vi.fn() } } }));

import { db } from "@/server/db";
import { member, session, user, workspace } from "@/server/db/schema";
import { signIn } from "@/server/actions/auth";
import { requireCtx } from "@/server/context";
import { DEMO_DOMAIN, DEMO_SLUG } from "@/server/seed/constants";
import { seedDemo } from "@/server/seed/demo";
import { makeWorkspace } from "../helpers";

const attempt = (email: string, password = "wrong-password") => signIn({ email, password });

describe("signIn rate-limit keys (fix round 1)", () => {
  beforeEach(() => {
    h.signInEmail.mockReset();
    h.signInEmail.mockRejectedValue(new Error("bad creds"));
  });

  it("unknown IP (TRUST_PROXY=false): per-IP+email limiter is skipped, 10+ wrong passwords do not lock the email", async () => {
    h.ip = "shared";
    for (let i = 0; i < 12; i++) {
      expect(await attempt("victim-a@lock.example")).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
    }
  });

  it("unknown IP: only the per-email cap (50) applies", async () => {
    h.ip = "shared";
    for (let i = 0; i < 50; i++) await attempt("victim-b@lock.example");
    expect(await attempt("victim-b@lock.example")).toMatchObject({ ok: false, error: { code: "RATE_LIMITED" } });
  });

  it("known IP: per-IP+email cap of 10 still applies, and does not lock the same email from another IP", async () => {
    h.ip = "9.9.9.9";
    for (let i = 0; i < 10; i++) expect(await attempt("victim-c@lock.example")).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
    expect(await attempt("victim-c@lock.example")).toMatchObject({ ok: false, error: { code: "RATE_LIMITED" } });
    h.ip = "8.8.8.8";
    expect(await attempt("victim-c@lock.example")).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
  });
});

describe("signed-in user with no workspace (fix round 1)", () => {
  it("signIn rejects, deletes the user's sessions, and does not redirect", async () => {
    h.ip = "shared";
    const userId = crypto.randomUUID();
    db.insert(user).values({ id: userId, name: "Orphan", email: "orphan@nows.example" }).run();
    db.insert(session)
      .values({ id: crypto.randomUUID(), userId, token: crypto.randomUUID(), expiresAt: new Date(Date.now() + 3_600_000) })
      .run();
    h.signInEmail.mockReset();
    h.signInEmail.mockResolvedValue({ user: { id: userId } });
    expect(await attempt("orphan@nows.example", "whatever1")).toMatchObject({
      ok: false,
      error: { code: "UNAUTHENTICATED", message: expect.stringMatching(/no longer part of a workspace/) },
    });
    expect(db.select().from(session).where(eq(session.userId, userId)).all()).toHaveLength(0);
  });

  it("requireCtx throws UNAUTHENTICATED for a valid session whose user has no membership, and succeeds with one", async () => {
    const userId = crypto.randomUUID();
    db.insert(user).values({ id: userId, name: "Orphan2", email: "orphan2@nows.example" }).run();
    h.getSession.mockResolvedValue({ user: { id: userId, name: "Orphan2" } });
    await expect(requireCtx()).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    const ws = makeWorkspace();
    h.getSession.mockResolvedValue({ user: { id: ws.ctx.userId, name: ws.ctx.userName } });
    await expect(requireCtx()).resolves.toMatchObject({ workspaceId: ws.ctx.workspaceId, role: "owner" });
  });
});

describe("seedDemo guard (fix round 1)", () => {
  it("refuses to reset when an @demo-domain account belongs to another workspace, and deletes nothing", async () => {
    const userId = crypto.randomUUID();
    const wsId = crypto.randomUUID();
    const email = `real@${DEMO_DOMAIN}`;
    db.insert(user).values({ id: userId, name: "Real", email }).run();
    db.insert(workspace).values({ id: wsId, name: "Real Co", slug: "real-co", timezone: "UTC" }).run();
    db.insert(member).values({ workspaceId: wsId, userId, role: "owner" }).run();

    await expect(seedDemo({ name: "Northwind Outfitters", slug: DEMO_SLUG, emailDomain: DEMO_DOMAIN })).rejects.toThrow(
      /Refusing to reset the demo/,
    );
    expect(db.select().from(user).where(eq(user.email, email)).get()).toBeTruthy();
    expect(db.select().from(workspace).where(eq(workspace.id, wsId)).get()).toBeTruthy();
  });
});
