import { AppError, forbidden } from "./errors";
import { DEMO_SLUG } from "./seed/constants";

export const ROLES = ["owner", "admin", "member"] as const;
export type Role = (typeof ROLES)[number];

export type Permission =
  | "document.manage"
  | "collection.manage"
  | "agent.manage"
  | "invite.manage"
  | "member.manage"
  | "usage.view";

const ADMINS: Role[] = ["owner", "admin"];

const MATRIX: Record<Permission, Role[]> = {
  "document.manage": ADMINS,
  "collection.manage": ADMINS,
  "agent.manage": ADMINS,
  "invite.manage": ADMINS,
  "member.manage": ADMINS,
  "usage.view": ADMINS,
};

export const can = (role: Role, perm: Permission) => MATRIX[perm].includes(role);

const isAdmin = (r: Role) => r === "owner" || r === "admin";

export function canInviteRole(actor: Role, invite: Role) {
  return isAdmin(actor) && (invite === "admin" || invite === "member");
}

/** The single owner can never be changed; nobody changes their own role. */
export function canChangeRole(actor: Role, target: Role, next: Role, self: boolean) {
  return isAdmin(actor) && target !== "owner" && !self && (next === "admin" || next === "member");
}

export function canRemove(actor: Role, target: Role, self: boolean) {
  return isAdmin(actor) && target !== "owner" && !self;
}

export function assertCan(ctx: { role: Role }, perm: Permission) {
  if (!can(ctx.role, perm)) throw forbidden();
}

/** The shared demo workspace has a public admin login; member/role/invite changes there are disabled so visitors cannot wreck it. */
export function assertNotDemo(ctx: { workspaceSlug?: string }) {
  if (ctx.workspaceSlug === DEMO_SLUG) throw new AppError("FORBIDDEN", "Disabled in the demo workspace");
}
