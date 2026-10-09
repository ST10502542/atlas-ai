import { env } from "@/server/env";

/**
 * Rate-limit key for the caller. x-forwarded-for is client-controlled unless a trusted proxy overwrites it, so it is only read
 * when TRUST_PROXY=true; otherwise every caller shares one key (a global cap, which is the safe direction).
 * The RIGHTMOST entry is used: it is the one the nearest (trusted) proxy wrote. Appending proxies (nginx's default
 * $proxy_add_x_forwarded_for) keep the client's own spoofed value on the left.
 */
export function clientIp(h: Headers, trustProxy: boolean = env.TRUST_PROXY) {
  return (trustProxy && h.get("x-forwarded-for")?.split(",").at(-1)?.trim()) || "shared";
}
