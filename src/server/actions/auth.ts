"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { defineAction } from "@/server/action";
import { auth } from "@/server/auth";
import { clientIp } from "@/server/client-ip";
import { deleteSessions, findMembership } from "@/server/db/identity";
import { AppError } from "@/server/errors";
import { rateLimit, release } from "@/server/rate-limit";
import { isDemoEmail } from "@/server/seed/constants";
import { signUpSchema, signupWithWorkspace } from "@/server/services/account";

export const signUp = defineAction(
  signUpSchema,
  async (input) => {
    const ip = clientIp(await headers());
    rateLimit(`signup:${ip}`, 20, 15 * 60_000);
    await signupWithWorkspace(input);
    await auth.api.signInEmail({
      body: { email: input.email, password: input.password },
      headers: await headers(),
    });
    redirect("/chat");
  },
  { public: true },
);

export const signIn = defineAction(
  z.object({ email: z.string().min(1).max(254), password: z.string().min(1).max(128) }),
  async (input) => {
    // Reserve a slot synchronously BEFORE the (yielding) password check so a parallel burst cannot overshoot, and refund it on success:
    // only failures stay counted. Per (ip, email) at 10 so a stranger cannot easily lock someone out, plus a per-email cap at 50
    // because the client address is untrusted unless TRUST_PROXY is set. When the IP is unknown ("shared") the per-IP key would
    // be one global key per email (a lockout of any known email at 10), so only the per-email cap applies. The seeded demo accounts (public password) are exempt.
    const ip = clientIp(await headers());
    const email = input.email.trim().toLowerCase();
    const perEmail = [`signin:${email}`, 50] as const;
    const keys = isDemoEmail(email) ? [] : ip === "shared" ? [perEmail] : ([[`signin:${ip}:${email}`, 10], perEmail] as const);
    for (const [key, max] of keys) rateLimit(key, max, 15 * 60_000);
    let userId: string;
    try {
      const res = await auth.api.signInEmail({ body: input, headers: await headers() });
      userId = res.user.id;
    } catch {
      throw new AppError("UNAUTHENTICATED", "Invalid email or password");
    }
    for (const [key] of keys) release(key);
    if (!findMembership(userId)) {
      deleteSessions(userId); // no session is kept for a removed member
      throw new AppError("UNAUTHENTICATED", "This account is no longer part of a workspace.");
    }
    redirect("/chat");
  },
  { public: true },
);

export const signOut = defineAction(
  z.object({}),
  async () => {
    await auth.api.signOut({ headers: await headers() });
    redirect("/login");
  },
  { public: true },
);
