import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/server/context";
import { agent, agentCollection, collection } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { notFound, validation } from "@/server/errors";
import { assertCan } from "@/server/rbac";
import { permittedCollectionIds } from "./access";

// Strips C0/C1 control chars plus zero-width and bidi-override chars (spoofed names shown to members, hidden text in prompts).
export const clean = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]/g, "");

export const agentSchema = z.object({
  id: z.uuid(),
  name: z.string().transform(clean).pipe(z.string().trim().min(1, "Name is required").max(60, "Name must be at most 60 characters")),
  description: z.string().transform(clean).pipe(z.string().trim().min(1, "Description is required").max(200, "Description must be at most 200 characters")),
  // Capped at 1000 chars: the same cap the prompt builder applies. Style guidance only.
  instructions: z.string().transform(clean).pipe(z.string().trim().min(1, "Instructions are required").max(1000, "Instructions must be at most 1000 characters")),
  collectionIds: z.array(z.string().min(1)).max(100),
  enabled: z.boolean(),
});
export const agentIdSchema = z.object({ id: z.uuid() });

const bound = (ctx: Ctx, agentId?: string) =>
  tenant(ctx).select({ agentId: agentCollection.agentId, collectionId: agentCollection.collectionId }, agentCollection, agentId ? eq(agentCollection.agentId, agentId) : undefined).all();

/** Agents the user may pick: enabled and bound to at least one collection the user may read. */
export function listVisible(ctx: Ctx) {
  const permitted = new Set(permittedCollectionIds(ctx));
  const visibleIds = new Set(bound(ctx).filter((b) => permitted.has(b.collectionId)).map((b) => b.agentId));
  return tenant(ctx)
    .select({ id: agent.id, key: agent.key, name: agent.name, description: agent.description }, agent, eq(agent.enabled, true))
    .orderBy(agent.name)
    .all()
    .filter((a) => visibleIds.has(a.id));
}

/** Used by ask: enabled and visible, else NOT_FOUND. Returns the snapshot name and the collections to search (bound ∩ permitted). */
export function resolveAgent(ctx: Ctx, agentId: string) {
  const a = tenant(ctx).select({ name: agent.name, instructions: agent.instructions }, agent, eq(agent.id, agentId), eq(agent.enabled, true)).get();
  if (!a) throw notFound();
  const permitted = new Set(permittedCollectionIds(ctx));
  const collectionIds = bound(ctx, agentId).map((b) => b.collectionId).filter((id) => permitted.has(id));
  if (!collectionIds.length) throw notFound();
  return { name: a.name, instructions: a.instructions, collectionIds };
}

/** Admin editor list (agent.manage): every agent with its instructions and bound collection ids. */
export function listForAdmin(ctx: Ctx) {
  assertCan(ctx, "agent.manage");
  const all = bound(ctx);
  return tenant(ctx)
    .select({ id: agent.id, key: agent.key, name: agent.name, description: agent.description, instructions: agent.instructions, enabled: agent.enabled }, agent)
    .orderBy(agent.name)
    .all()
    .map((a) => ({ ...a, collectionIds: all.filter((b) => b.agentId === a.id).map((b) => b.collectionId) }));
}

export function update(ctx: Ctx, raw: z.input<typeof agentSchema>) {
  assertCan(ctx, "agent.manage");
  const { id, collectionIds, ...fields } = agentSchema.parse(raw);
  const ids = [...new Set(collectionIds)];
  return tenant(ctx).transaction((t) => {
    t.get(agent, id);
    if (ids.length && t.select({ id: collection.id }, collection, inArray(collection.id, ids)).all().length !== ids.length) {
      throw validation({ collectionIds: ["Choose collections from this workspace"] });
    }
    t.update(agent, id, { ...fields, updatedAt: new Date() });
    t.deleteWhere(agentCollection, eq(agentCollection.agentId, id));
    t.insertMany(agentCollection, ids.map((collectionId) => ({ agentId: id, collectionId })));
    return { id };
  });
}
