import { count, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { account, agent, agentCollection, member, user, workspace } from "@/server/db/schema";
import { signupWithWorkspace } from "@/server/services/account";

const counts = () => ({
  users: db.select({ n: count() }).from(user).get()!.n,
  workspaces: db.select({ n: count() }).from(workspace).get()!.n,
  members: db.select({ n: count() }).from(member).get()!.n,
});

const valid = { name: "Ada", email: "ada@example.com", password: "password123", company: "Acme Co", timezone: "America/New_York" };

describe("signupWithWorkspace", () => {
  it("creates user, workspace and owner member", async () => {
    const { userId, workspaceId } = await signupWithWorkspace(valid);
    const m = db.select().from(member).where(eq(member.userId, userId)).get();
    expect(m?.role).toBe("owner");
    expect(m?.workspaceId).toBe(workspaceId);
    const ws = db.select().from(workspace).where(eq(workspace.id, workspaceId)).get();
    expect(ws?.name).toBe("Acme Co");
    expect(ws?.timezone).toBe("America/New_York");
    expect(ws?.slug).toMatch(/^acme-co-[a-z0-9]{6}$/);
    // password is hashed, never stored raw
    const acc = db.select().from(account).where(eq(account.userId, userId)).get();
    expect(acc?.password).toBeTruthy();
    expect(acc?.password).not.toBe(valid.password);
  });

  it("seeds the 4 agents with no collections (AC-S8-1)", async () => {
    const { workspaceId } = await signupWithWorkspace({ ...valid, email: "agents@example.com" });
    expect(db.select({ k: agent.key }).from(agent).where(eq(agent.workspaceId, workspaceId)).all().map((a) => a.k).sort()).toEqual(["hr", "legal", "support", "technical"]);
    expect(db.select().from(agentCollection).where(eq(agentCollection.workspaceId, workspaceId)).all()).toEqual([]);
  });

  it("rejects a duplicate email and creates nothing", async () => {
    await signupWithWorkspace({ ...valid, email: "dup@example.com" });
    const before = counts();
    await expect(signupWithWorkspace({ ...valid, email: "dup@example.com" })).rejects.toMatchObject({
      code: "CONFLICT",
      message: "An account with this email already exists",
    });
    expect(counts()).toEqual(before);
  });

  it.each([
    ["password", { password: "short" }, "Password must be at least 8 characters"],
    ["email", { email: "not-an-email" }, undefined],
    ["company", { company: "   " }, "Company name is required"],
    ["email", { email: "x@atlas-demo.example" }, "This email domain is reserved for the demo"],
  ])("rejects invalid %s with a field error and creates nothing", async (field, patch, msg) => {
    const before = counts();
    const err = await signupWithWorkspace({ ...valid, email: "v@example.com", ...patch }).catch((e) => e);
    expect(err.code).toBe("VALIDATION");
    expect(err.fieldErrors[field]?.length).toBeGreaterThan(0);
    if (msg) expect(err.fieldErrors[field]).toContain(msg);
    expect(counts()).toEqual(before);
  });

  it("double submit creates exactly one user, workspace and member", async () => {
    const before = counts();
    const input = { ...valid, email: "race@example.com" };
    const results = await Promise.allSettled([signupWithWorkspace(input), signupWithWorkspace(input)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { code: "CONFLICT" } });
    const after = counts();
    expect(after.users - before.users).toBe(1);
    expect(after.workspaces - before.workspaces).toBe(1);
    expect(after.members - before.members).toBe(1);
  });

  it("cleans up the user when workspace creation fails", async () => {
    // A trigger makes the workspace insert fail after the user exists.
    db.run(sql`CREATE TRIGGER fail_ws BEFORE INSERT ON workspace WHEN NEW.name = 'Boom Co' BEGIN SELECT RAISE(ABORT, 'boom'); END`);
    try {
      const before = counts();
      await expect(signupWithWorkspace({ ...valid, email: "boom@example.com", company: "Boom Co" })).rejects.toThrow();
      expect(counts()).toEqual(before);
      expect(db.select().from(user).where(eq(user.email, "boom@example.com")).get()).toBeUndefined();
      db.run(sql`DROP TRIGGER fail_ws`);
      await expect(signupWithWorkspace({ ...valid, email: "boom@example.com", company: "Boom Co" })).resolves.toBeTruthy();
    } finally {
      db.run(sql`DROP TRIGGER IF EXISTS fail_ws`);
    }
  });

  it("stores an invalid timezone as UTC", async () => {
    const { workspaceId } = await signupWithWorkspace({ ...valid, email: "tz@example.com", timezone: "Mars/Olympus" });
    expect(db.select().from(workspace).where(eq(workspace.id, workspaceId)).get()?.timezone).toBe("UTC");
  });
});
