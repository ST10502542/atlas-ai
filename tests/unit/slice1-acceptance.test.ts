import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { demoExists } from "@/server/db/identity";
import { collection, member, user, workspace } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { rateLimit, release } from "@/server/rate-limit";
import { DEMO_ADMIN, DEMO_DOMAIN, DEMO_MEMBER, DEMO_PASSWORD, DEMO_SLUG } from "@/server/seed/constants";
import { seedDemo } from "@/server/seed/demo";
import { signupWithWorkspace } from "@/server/services/account";
import { makeCollection, makeWorkspace } from "../helpers";

const base = { name: "Sam", email: "sam@accept.example", password: "12345678", company: "Accept Co", timezone: "UTC" };

describe("SLICE-1 acceptance", () => {
  it("AC-S5-1: signup with an 8-char password creates a workspace with the user as owner", async () => {
    const { userId, workspaceId } = await signupWithWorkspace(base);
    expect(db.select().from(member).where(eq(member.userId, userId)).get()).toMatchObject({ role: "owner", workspaceId });
    expect(db.select().from(workspace).where(eq(workspace.id, workspaceId)).get()?.name).toBe("Accept Co");
  });

  it("AC-S5-1 (failure): a 7-char password is rejected and no rows are created", async () => {
    const err = await signupWithWorkspace({ ...base, email: "short@accept.example", password: "1234567" }).catch((e) => e);
    expect(err.code).toBe("VALIDATION");
    expect(db.select().from(user).where(eq(user.email, "short@accept.example")).get()).toBeUndefined();
  });

  it("AC-S5-2: existing email (also with different case) creates no second account or workspace", async () => {
    const count = () => ({ u: db.select().from(user).all().length, w: db.select().from(workspace).all().length });
    await signupWithWorkspace({ ...base, email: "dupe@accept.example" });
    const before = count();
    for (const email of ["dupe@accept.example", "DUPE@accept.example"]) {
      await expect(signupWithWorkspace({ ...base, email, company: "Other Co" })).rejects.toMatchObject({ code: "CONFLICT" });
    }
    expect(count()).toEqual(before);
  });

  it("AC-S5-6: workspace B cannot list, read or modify workspace A's rows", () => {
    const a = makeWorkspace();
    const b = makeWorkspace();
    const col = makeCollection(a, "Secret Docs");
    expect(tenant(b.ctx).list(collection).map((c) => c.id)).not.toContain(col.id);
    expect(() => tenant(b.ctx).get(collection, col.id)).toThrow();
    expect(() => tenant(b.ctx).update(collection, col.id, { name: "pwned" })).toThrow();
    tenant(b.ctx).deleteWhere(collection, eq(collection.id, col.id));
    expect(tenant(a.ctx).get(collection, col.id).name).toBe("Secret Docs");
  });

  it("AC-S5-7: repeated failures are throttled at the limit, refunds free a slot, window resets", () => {
    const k = `accept:${Math.random()}`;
    const t0 = 1_000_000;
    for (let i = 0; i < 10; i++) rateLimit(k, 10, 60_000, t0);
    expect(() => rateLimit(k, 10, 60_000, t0)).toThrow(/Too many attempts/);
    expect(() => rateLimit(k, 10, 60_000, t0 + 60_001)).not.toThrow();
    const k2 = `accept2:${Math.random()}`;
    rateLimit(k2, 1, 60_000, t0);
    release(k2);
    expect(() => rateLimit(k2, 1, 60_000, t0)).not.toThrow();
  });

  it("AC-S4-1 (data side): seeded demo exposes the published admin and member creds; demo domain is reserved", async () => {
    await seedDemo({ name: "Northwind Outfitters", slug: DEMO_SLUG, emailDomain: DEMO_DOMAIN });
    expect(demoExists()).toBe(true);
    expect([DEMO_ADMIN, DEMO_MEMBER]).toEqual(["admin@atlas-demo.example", "member@atlas-demo.example"]);
    expect(DEMO_PASSWORD).toBe("atlas-demo-2026");
    for (const e of [DEMO_ADMIN, DEMO_MEMBER]) expect(db.select().from(user).where(eq(user.email, e)).get()).toBeTruthy();
    await expect(signupWithWorkspace({ ...base, email: "evil@atlas-demo.example" })).rejects.toMatchObject({ code: "VALIDATION" });
  });
});
