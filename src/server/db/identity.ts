// Pre-tenant identity lookups (before a ctx exists). Lives in db/** so raw db access stays contained.
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "./index";
import { invite, member, session, user, workspace } from "./schema";
import { DEMO_SLUG } from "@/server/seed/constants";
import { unscopedDb, type Tenant } from "./tenant";

export const findUserByEmail = (email: string) =>
  db.select().from(user).where(eq(user.email, email.toLowerCase())).get();

export const deleteUser = (userId: string) => db.delete(user).where(eq(user.id, userId)).run();

/** Pass the caller's tenant to run inside its transaction. */
export const deleteSessions = (userId: string, t?: Tenant) =>
  (t ? unscopedDb(t) : db).delete(session).where(eq(session.userId, userId)).run();

export const findMembership = (userId: string) =>
  db
    .select({
      role: member.role,
      workspaceId: workspace.id,
      workspaceName: workspace.name,
      workspaceSlug: workspace.slug,
      timezone: workspace.timezone,
    })
    .from(member)
    .innerJoin(workspace, eq(workspace.id, member.workspaceId))
    .where(eq(member.userId, userId))
    .get();

// Invite lookups happen before any ctx exists (the invitee is signed out), keyed by token hash.
export const findInviteByHash = (tokenHash: string) =>
  db
    .select({
      id: invite.id,
      workspaceId: invite.workspaceId,
      workspaceName: workspace.name,
      tokenHash: invite.tokenHash,
      role: invite.role,
      expiresAt: invite.expiresAt,
      usedAt: invite.usedAt,
      revokedAt: invite.revokedAt,
    })
    .from(invite)
    .innerJoin(workspace, eq(workspace.id, invite.workspaceId))
    .where(eq(invite.tokenHash, tokenHash))
    .get();

/** Atomic single-use claim: exactly one caller gets the row back. */
export const claimInvite = (tokenHash: string, now: Date) =>
  db
    .update(invite)
    .set({ usedAt: now })
    .where(and(eq(invite.tokenHash, tokenHash), isNull(invite.usedAt), isNull(invite.revokedAt), gt(invite.expiresAt, now)))
    .returning()
    .get();

export const unclaimInvite = (inviteId: string) =>
  db.update(invite).set({ usedAt: null, usedByUserId: null }).where(eq(invite.id, inviteId)).run();

/** Signup: the workspace does not exist yet, so no tenant() is possible. One transaction: workspace + owner member. */
export const createWorkspaceWithOwner = (w: { id: string; name: string; slug: string; timezone: string }, userId: string) =>
  db.transaction((tx) => {
    tx.insert(workspace).values(w).run();
    tx.insert(member).values({ workspaceId: w.id, userId, role: "owner" }).run();
  });

/** Login page: show the demo credentials card only when the demo workspace has been seeded. */
export const demoExists = () =>
  !!db.select({ id: workspace.id }).from(workspace).where(eq(workspace.slug, DEMO_SLUG)).get();
