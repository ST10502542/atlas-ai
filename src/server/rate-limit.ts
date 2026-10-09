import { AppError } from "@/server/errors";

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
