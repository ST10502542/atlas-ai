// Seeds the "Northwind Outfitters" demo workspace. Allowed raw-db user: only used to reset the demo.
// Users go through Better Auth; everything else is inserted through the scoped tenant helper.
import { and, eq, like, ne } from "drizzle-orm";
import { seedAgentPresets } from "@/server/agents/presets";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { createWorkspaceWithOwner, findUserByEmail } from "@/server/db/identity";
import { collection, collectionMember, document, member, user, workspace } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { ingestDocument } from "@/server/rag/ingest";
import { upload } from "@/server/services/documents";
import { removeStored } from "@/server/storage";
import { DEMO_PASSWORD } from "./constants";
import { DEMO_DOCS } from "./docs";

type Opts = { name: string; slug: string; emailDomain: string; timezone?: string };

export const DEMO_COLLECTIONS = ["HR Policies", "Legal Contracts", "Customer Support", "Engineering"] as const;

/** Deletes the demo workspace (by slug) and demo users (by email domain), then recreates everything. Other workspaces are untouched. */
export async function seedDemo({ name, slug, emailDomain, timezone = "America/New_York" }: Opts) {
  // 1. Reset. Fail closed if any @emailDomain account belongs to another workspace: never delete a non-demo user.
  const old = db.select({ id: workspace.id }).from(workspace).where(eq(workspace.slug, slug)).get();
  const foreign = db
    .select({ email: user.email })
    .from(member)
    .innerJoin(user, eq(member.userId, user.id))
    .where(and(like(user.email, `%@${emailDomain}`), old ? ne(member.workspaceId, old.id) : undefined))
    .all();
  if (foreign.length) throw new Error(`Refusing to reset the demo: ${foreign.map((f) => f.email).join(", ")} belong to another workspace`);
  const oldFiles = old ? db.select({ n: document.storedName }).from(document).where(eq(document.workspaceId, old.id)).all() : [];
  // One transaction: if the user delete fails (FK), the demo workspace is not left deleted.
  db.transaction((tx) => {
    if (old) tx.delete(workspace).where(eq(workspace.id, old.id)).run(); // cascades to every tenant table
    tx.delete(user).where(like(user.email, `%@${emailDomain}`)).run();
  });
  removeStored(oldFiles.map((f) => f.n));

  // 2. Users (Better Auth hashes the passwords)
  const people = [
    { key: "admin", name: "Ava Admin" },
    { key: "member", name: "Max Member" },
  ];
  const uid: Record<string, string> = {};
  for (const p of people) {
    const email = `${p.key}@${emailDomain}`;
    const res = await auth.api.signUpEmail({ body: { name: p.name, email, password: DEMO_PASSWORD } });
    if (findUserByEmail(email)?.id !== res.user.id) throw new Error(`Could not create demo user ${email}`);
    uid[p.key] = res.user.id;
  }

  // 3. Workspace (admin = owner) + collections + grants, atomically
  const workspaceId = crypto.randomUUID();
  createWorkspaceWithOwner({ id: workspaceId, name, slug, timezone }, uid.admin);
  const ids = Object.fromEntries(DEMO_COLLECTIONS.map((n) => [n, crypto.randomUUID()]));
  tenant({ workspaceId }).transaction((t) => {
    t.insert(member, { userId: uid.member, role: "member" });
    t.insertMany(
      collection,
      DEMO_COLLECTIONS.map((n) => ({ id: ids[n], name: n, nameKey: n.toLowerCase(), membersCanView: n === "Customer Support" })),
    );
    t.insertMany(collectionMember, [{ collectionId: ids.Engineering, userId: uid.member }]);
    seedAgentPresets(t);
  });

  // 4. Demo documents, through the real upload service, ingested before we return
  const ctx = { userId: uid.admin, userName: "Ava Admin", workspaceId, workspaceName: name, workspaceSlug: slug, role: "owner" as const, timezone };
  for (const d of DEMO_DOCS) {
    const bytes = d.build();
    const res = await upload(ctx, ids[d.collection], { name: d.name, size: bytes.length, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) as ArrayBuffer });
    await ingestDocument(workspaceId, res.id);
  }
  return { workspaceId, collectionIds: ids };
}
