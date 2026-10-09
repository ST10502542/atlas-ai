import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/server/context";
import { collection, collectionMember, document, member, user } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { conflict, validation } from "@/server/errors";
import { assertCan } from "@/server/rbac";
import { removeStored } from "@/server/storage";
import { assertCollection, permittedCollectionIds } from "./access";

const DUP = "A collection with this name already exists";
const name = z.string().trim().min(1, "Name is required").max(80, "Name must be at most 80 characters");
const description = z.string().trim().max(500, "Description must be at most 500 characters").optional();
export const collectionSchema = z.object({ name, description });
export const renameSchema = collectionSchema.extend({ id: z.string().min(1) });

const isUnique = (e: unknown) => (e as { code?: string })?.code === "SQLITE_CONSTRAINT_UNIQUE";
const body = (input: z.infer<typeof collectionSchema>) => ({
  name: input.name,
  nameKey: input.name.toLowerCase(),
  description: input.description || null,
});

export function create(ctx: Ctx, input: z.infer<typeof collectionSchema>) {
  assertCan(ctx, "collection.manage");
  try {
    return { id: tenant(ctx).insert(collection, body(input)).id };
  } catch (e) {
    if (isUnique(e)) throw conflict(DUP);
    throw e;
  }
}

export function rename(ctx: Ctx, id: string, input: z.infer<typeof collectionSchema>) {
  assertCan(ctx, "collection.manage");
  try {
    tenant(ctx).update(collection, id, body(input));
    return { id };
  } catch (e) {
    if (isUnique(e)) throw conflict(DUP);
    throw e;
  }
}

/** Documents, passages (FK cascade; FTS trigger), grants and agent links go with the row; files are unlinked after commit. */
export function remove(ctx: Ctx, id: string) {
  assertCan(ctx, "collection.manage");
  const stored = tenant(ctx).transaction((t) => {
    t.get(collection, id);
    const names = t.select({ s: document.storedName }, document, eq(document.collectionId, id)).all().map((r) => r.s);
    t.remove(collection, id);
    return names;
  });
  removeStored(stored);
  return { id };
}

export function setMembersCanView(ctx: Ctx, id: string, value: boolean) {
  assertCan(ctx, "collection.manage");
  tenant(ctx).update(collection, id, { membersCanView: value });
  return { id };
}

function assertGrantable(ctx: Ctx, id: string, userId: string) {
  assertCan(ctx, "collection.manage");
  assertCollection(ctx, id);
  const t = tenant(ctx);
  t.assertMember(userId);
  const m = t.select({ role: member.role }, member, eq(member.userId, userId)).get();
  if (m?.role !== "member") throw validation({ userId: ["Admins already see every collection"] });
}

/** Idempotent. */
export function grant(ctx: Ctx, id: string, userId: string) {
  assertGrantable(ctx, id, userId);
  const t = tenant(ctx);
  const has = t.select({ u: collectionMember.userId }, collectionMember, eq(collectionMember.collectionId, id), eq(collectionMember.userId, userId)).get();
  if (!has) t.insertMany(collectionMember, [{ collectionId: id, userId }]);
  return { id };
}

/** Idempotent; also works for a user who has since been promoted. */
export function revoke(ctx: Ctx, id: string, userId: string) {
  assertCan(ctx, "collection.manage");
  assertCollection(ctx, id);
  tenant(ctx).deleteWhere(collectionMember, eq(collectionMember.collectionId, id), eq(collectionMember.userId, userId));
  return { id };
}

/**
 * Collections the caller may see (via permittedCollectionIds), with document counts.
 * Admins also get the personal grants; members never see who else has access.
 */
export function list(ctx: Ctx) {
  const t = tenant(ctx);
  const ids = new Set(permittedCollectionIds(ctx));
  const isAdmin = ctx.role !== "member";
  const grants = isAdmin
    ? t
        .select({ collectionId: collectionMember.collectionId, userId: user.id, name: user.name, email: user.email }, collectionMember)
        .innerJoin(user, eq(user.id, collectionMember.userId))
        .all()
    : [];
  const counts = new Map(
    t.select({ id: document.collectionId, n: count() }, document).groupBy(document.collectionId).all().map((r) => [r.id, r.n]),
  );
  return t
    .list(collection)
    .filter((c) => ids.has(c.id))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      membersCanView: c.membersCanView,
      documentCount: counts.get(c.id) ?? 0,
      grants: grants.filter((g) => g.collectionId === c.id).map(({ userId, name, email }) => ({ userId, name, email })),
    }));
}

/** Plain members a collection can be granted to (admin only), for the grant picker. */
export function grantableMembers(ctx: Ctx) {
  assertCan(ctx, "collection.manage");
  return tenant(ctx)
    .select({ userId: user.id, name: user.name, email: user.email }, member, eq(member.role, "member"))
    .innerJoin(user, and(eq(user.id, member.userId)))
    .orderBy(user.name)
    .all();
}

