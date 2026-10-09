import { randomInt } from "node:crypto";
import { expect, test as base } from "@playwright/test";

// The server runs with TRUST_PROXY=true (playwright.config.ts) and keys per-IP limits on the rightmost x-forwarded-for entry.
// Each test gets its own client IP, so limits apply per test as they would per real client. Throttle tests stay on one IP
// because every context/request in a test shares this header.
export const test = base.extend({
  // `provide` (not `use`) so react-hooks/rules-of-hooks does not mistake Playwright's fixture callback for React's use()
  extraHTTPHeaders: async ({}, provide) => {
    await provide({ "x-forwarded-for": `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}` });
  },
});
export { expect };
