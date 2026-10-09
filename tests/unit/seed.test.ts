import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { demoExists } from "@/server/db/identity";
import { collection, collectionMember, member, workspace } from "@/server/db/schema";
import { DEMO_DOMAIN, DEMO_SLUG } from "@/server/seed/constants";
import { seedDemo } from "@/server/seed/demo";

describe("seedDemo (skeleton)", () => {
  it("creates the demo workspace idempotently: admin owner, member, 4 collections, grants", async () => {
    expect(demoExists()).toBe(false);
    for (let i = 0; i < 2; i++) await seedDemo({ name: "Northwind Outfitters", slug: DEMO_SLUG, emailDomain: DEMO_DOMAIN });
    expect(demoExists()).toBe(true);
    const ws = db.select().from(workspace).where(eq(workspace.slug, DEMO_SLUG)).all();
    expect(ws).toHaveLength(1);
    expect(ws[0].timezone).toBe("America/New_York");
    const id = ws[0].id;
    expect(db.select().from(member).where(eq(member.workspaceId, id)).all().map((m) => m.role).sort()).toEqual(["member", "owner"]);
    const cols = db.select().from(collection).where(eq(collection.workspaceId, id)).all();
    expect(cols.map((c) => c.name).sort()).toEqual(["Customer Support", "Engineering", "HR Policies", "Legal Contracts"]);
    expect(cols.filter((c) => c.membersCanView).map((c) => c.name)).toEqual(["Customer Support"]);
    const grants = db.select().from(collectionMember).where(eq(collectionMember.workspaceId, id)).all();
    expect(grants).toHaveLength(1);
    expect(cols.find((c) => c.id === grants[0].collectionId)?.name).toBe("Engineering");
  });
});
