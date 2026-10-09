import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/server/auth";
import { findMembership } from "@/server/db/identity";
import { UnauthenticatedError } from "@/server/errors";
import type { Role } from "@/server/rbac";

export type Ctx = {
  userId: string;
  userName: string;
  workspaceId: string;
  workspaceName: string;
  workspaceSlug?: string; // optional so test ctx literals stay valid
  role: Role;
  timezone: string;
};

/** Session + member row, checked on every request (a removed member loses access immediately). */
export const requireCtx = cache(async (): Promise<Ctx> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) throw new UnauthenticatedError();
  const m = findMembership(session.user.id);
  if (!m) throw new UnauthenticatedError();
  return {
    userId: session.user.id,
    userName: session.user.name,
    workspaceId: m.workspaceId,
    workspaceName: m.workspaceName,
    workspaceSlug: m.workspaceSlug,
    role: m.role,
    timezone: m.timezone,
  };
});

export async function requirePageCtx(): Promise<Ctx> {
  try {
    return await requireCtx();
  } catch (e) {
    if (e instanceof UnauthenticatedError) redirect("/login");
    throw e;
  }
}
