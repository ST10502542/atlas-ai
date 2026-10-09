"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { defineAction } from "@/server/action";
import { auth } from "@/server/auth";
import { clientIp } from "@/server/client-ip";
import { deleteSessions, findMembership } from "@/server/db/identity";
import { AppError } from "@/server/errors";
import { rateLimit, release, signInKeys } from "@/server/rate-limit";
import * as svc from "@/server/services/invites";

export const createInvite = defineAction(z.object({ role: z.enum(["admin", "member"]) }), (ctx, input) => {
  const { url } = svc.createInvite(ctx, input);
  return { url };
});
export const revokeInvite = defineAction(z.object({ id: z.string().min(1) }), (ctx, input) => svc.revokeInvite(ctx, input));

/** Public. Signed-in user: joins directly. Signed-out: name/email/password create the account. */
export const acceptInvite = defineAction(
  z.object({ token: z.string().min(1).max(200), name: z.string().optional(), email: z.string().optional(), password: z.string().optional() }),
  async (input) => {
    const ip = clientIp(await headers());
    // Unknown IP shares one bucket, so it gets a looser cap than a known client.
    rateLimit(`invite:${ip}`, ip === "shared" ? 200 : 20, 15 * 60_000);
    const session = await auth.api.getSession({ headers: await headers() });
    if (session) {
      svc.acceptInviteAsUser(session.user.id, input.token);
    } else {
      await svc.acceptInvite(input as z.input<typeof svc.acceptInviteSchema>);
      await auth.api.signInEmail({ body: { email: input.email!, password: input.password! }, headers: await headers() });
    }
    redirect("/chat");
  },
  { public: true },
);

/**
 * Public. For an existing account with no workspace (for example a removed member): verifies the password, then joins. Throttled like signIn.
 * The invite is claimed only after the password check succeeds; on any failure it stays usable and a workspace-less account keeps no session.
 */
export const acceptInviteWithPassword = defineAction(
  z.object({ token: z.string().min(1).max(200), email: z.string().min(1).max(254), password: z.string().min(1).max(128) }),
  async (input) => {
    const email = input.email.trim().toLowerCase();
    const keys = signInKeys(clientIp(await headers()), email);
    for (const [key, max] of keys) rateLimit(key, max, 15 * 60_000);
    let userId: string;
    try {
      userId = (await auth.api.signInEmail({ body: { email, password: input.password }, headers: await headers() })).user.id;
    } catch {
      throw new AppError("UNAUTHENTICATED", "Invalid email or password");
    }
    for (const [key] of keys) release(key);
    try {
      svc.acceptInviteAsUser(userId, input.token);
    } catch (e) {
      if (!findMembership(userId)) deleteSessions(userId);
      throw e;
    }
    redirect("/chat");
  },
  { public: true },
);
