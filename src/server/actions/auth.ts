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
    const email = input.email.trim().toLowerCase();
    const keys = signInKeys(clientIp(await headers()), email);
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
  z.object({ next: z.string().optional() }),
  async ({ next }) => {
    await auth.api.signOut({ headers: await headers() });
    redirect(next && /^\/invite\/[\w-]+$/.test(next) ? next : "/login"); // only same-site invite links, never an open redirect
  },
  { public: true },
);
