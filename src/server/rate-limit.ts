import { AppError } from "@/server/errors";
import { isDemoEmail } from "@/server/seed/constants";

// Better Auth's limiter only guards its HTTP routes; our actions call auth.api directly, so they need their own.
// shortcut: in-memory fixed window, per process; move to a shared store if the app ever runs multi-instance.
const hits = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, max: number, windowMs: number, now = Date.now()) {
  const entry = hits.get(key);
  if (!entry || now >= entry.resetAt) {
    if (hits.size > 10_000) for (const [k, v] of hits) if (now >= v.resetAt) hits.delete(k);
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (++entry.count > max) {
    throw new AppError("RATE_LIMITED", "Too many attempts. Please wait a few minutes and try again.");
  }
}

/** Refunds one `rateLimit` reservation (a successful sign-in must not count). Reserve BEFORE awaiting, release after, so parallel bursts are bounded. */
export function release(key: string) {
  const entry = hits.get(key);
  if (entry && entry.count > 0) entry.count--;
}

/**
 * Sign-in throttle keys. Reserve a slot synchronously BEFORE the (yielding) password check so a parallel burst cannot overshoot, and refund it on success:
 * only failures stay counted. Per (ip, email) at 10 so a stranger cannot easily lock someone out, plus a per-email cap at 50
 * because the client address is untrusted unless TRUST_PROXY is set. When the IP is unknown ("shared") only the per-email cap applies.
 * The seeded demo accounts (public password) are exempt.
 */
export function signInKeys(ip: string, email: string) {
  const perEmail = [`signin:${email}`, 50] as const;
  return isDemoEmail(email) ? [] : ip === "shared" ? [perEmail] : ([[`signin:${ip}:${email}`, 10], perEmail] as const);
}
