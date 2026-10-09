import { eq, inArray } from "drizzle-orm";
import type { Ctx } from "@/server/context";
import { collection, collectionMember } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";

/**
 * The single source of truth for "which collections may this user read".
 * Owner/admin: every workspace collection. Member: membersCanView UNION personal grants. Always workspace-filtered.
 */
export function permittedCollectionIds(ctx: Ctx): string[] {
  const t = tenant(ctx);
  if (ctx.role !== "member") return t.select({ id: collection.id }, collection).all().map((r) => r.id);
  const open = t.select({ id: collection.id }, collection, eq(collection.membersCanView, true)).all();
  const granted = t.select({ id: collectionMember.collectionId }, collectionMember, eq(collectionMember.userId, ctx.userId)).all();
  return [...new Set([...open, ...granted].map((r) => r.id))];
}

/** NOT_FOUND for unknown or foreign collections. */
export const assertCollection = (ctx: Ctx, collectionId: string) => tenant(ctx).get(collection, collectionId);

/** Collections the caller may read (upload picker), via the single access function. */
export function listCollections(ctx: Ctx): { id: string; name: string }[] {
  return tenant(ctx)
    .select({ id: collection.id, name: collection.name }, collection, inArray(collection.id, permittedCollectionIds(ctx)))
    .orderBy(collection.name)
    .all();
}
