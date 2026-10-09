import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { demoExists } from "@/server/db/identity";
import { chunk, collection, collectionMember, document, member, workspace } from "@/server/db/schema";
import { DEMO_DOMAIN, DEMO_SLUG } from "@/server/seed/constants";
import { seedDemo } from "@/server/seed/demo";

describe("seedDemo", () => {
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

    // Documents: all 5 ready across the 4 collections; the second run reset rather than duplicated
    const docs = db.select().from(document).where(eq(document.workspaceId, id)).all();
    expect(docs.map((d) => d.originalName).sort()).toEqual(["Deployment Runbook.txt", "Employee Handbook.docx", "Master Services Agreement.pdf", "Refund Policy.pdf", "Support FAQ.md"]);
    expect(docs.every((d) => d.status === "ready")).toBe(true);
    expect(new Set(docs.map((d) => d.collectionId)).size).toBe(4);
    const refund = docs.find((d) => d.originalName === "Refund Policy.pdf")!;
    expect(refund.pageCount).toBe(3);
    expect(docs.find((d) => d.originalName === "Master Services Agreement.pdf")?.pageCount).toBe(2);
    expect(db.select().from(chunk).where(eq(chunk.documentId, refund.id)).all().map((c) => c.page)).toEqual([1, 2, 3]);
  });
});
