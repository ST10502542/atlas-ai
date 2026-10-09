import { eq, isNull } from "drizzle-orm";
import type { Ctx } from "@/server/context";
import { deleteSessions } from "@/server/db/identity";
import { collectionMember, invite, member, user } from "@/server/db/schema";
import { tenant, type Tenant } from "@/server/db/tenant";
import { forbidden, notFound } from "@/server/errors";
import { assertCan, assertNotDemo, canChangeRole, canRemove } from "@/server/rbac";

/** A removed or demoted inviter must not keep working links to bring people in. Claimed ones too: a failed accept unclaims them. */
const revokeInvitesBy = (t: Tenant, userId: string) =>
  t.updateWhere(invite, { revokedAt: new Date() }, eq(invite.createdById, userId), isNull(invite.revokedAt));

const targetOf = (t: Tenant, userId: string) => {
  const row = t.select({ id: member.id, userId: member.userId, role: member.role }, member, eq(member.userId, userId)).get();
  if (!row) throw notFound(); // also covers a user id from another workspace
  return row;
};

export function list(ctx: Ctx) {
  assertCan(ctx, "member.manage");
  return tenant(ctx)
    .select({ userId: user.id, name: user.name, email: user.email, role: member.role, joinedAt: member.createdAt }, member)
    .innerJoin(user, eq(user.id, member.userId))
    .all()
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function changeRole(ctx: Ctx, input: { userId: string; role: "admin" | "member" }) {
  assertNotDemo(ctx);
  assertCan(ctx, "member.manage");
  tenant(ctx).transaction((t) => {
    const target = targetOf(t, input.userId);
    if (!canChangeRole(ctx.role, target.role, input.role, target.userId === ctx.userId)) throw forbidden();
    if (target.role === input.role) return;
    t.update(member, target.id, { role: input.role });
    if (input.role === "member") revokeInvitesBy(t, target.userId);
    else t.deleteWhere(collectionMember, eq(collectionMember.userId, target.userId)); // admins see everything; stale grants would resurface on demotion
  });
  return { userId: input.userId };
}

export function removeMember(ctx: Ctx, input: { userId: string }) {
  assertNotDemo(ctx);
  assertCan(ctx, "member.manage");
  tenant(ctx).transaction((t) => {
    const target = targetOf(t, input.userId);
    if (!canRemove(ctx.role, target.role, target.userId === ctx.userId)) throw forbidden();
    t.remove(member, target.id);
    deleteSessions(target.userId, t);
    revokeInvitesBy(t, target.userId);
    t.deleteWhere(collectionMember, eq(collectionMember.userId, target.userId));
    // Their conversations stay in the DB (workspace-scoped) but nobody can reach them without a membership.
  });
  return { userId: input.userId };
}
