import path from "node:path";
import Database from "better-sqlite3";
import { expect, test } from "./fixtures";
import type { Browser, Page } from "@playwright/test";

// SLICE-12 acceptance (S10, AC-S10-1..5): document summaries as a user experiences them.
// Runs against the e2e server (ATLAS_LLM=extractive). Summaries persist in the e2e DB across tests, so tests that need the
// "not yet summarized" state use a freshly uploaded document; the seeded-doc tests accept either state and use Regenerate.
const PW = "atlas-demo-2026";
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.replace(/[^a-z0-9]/g, "");
const NOT_FOUND = "This source is no longer available";

function dbGet<T>(sql: string, ...args: unknown[]) {
  const db = new Database(path.resolve("data/e2e.db"), { readonly: true });
  try {
    return db.prepare(sql).get(...args) as T | undefined;
  } finally {
    db.close();
  }
}
const docId = (name: string) => dbGet<{ id: string }>("select id from document where original_name = ?", name)!.id;

async function loginAs(browser: Browser, who: "admin" | "member") {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.locator("#email").fill(`${who}@atlas-demo.example`);
  await page.locator("#password").fill(PW);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/chat$/);
  return page;
}

const panel = (page: Page) => page.locator("section[aria-labelledby=summary-h]");
const bullets = (page: Page) => panel(page).locator(".answer-prose li");
const heading = (page: Page) => page.getByRole("heading", { name: "Summary", exact: true });

/** Opens the document and makes sure a summary is showing (Summarize when none is cached, else Regenerate as admin). */
async function summarized(page: Page, id: string) {
  await page.goto(`/documents/${id}`);
  await expect(heading(page)).toBeVisible();
  const summarize = panel(page).getByRole("button", { name: "Summarize", exact: true });
  const regenerate = panel(page).getByRole("button", { name: "Regenerate", exact: true });
  await expect(summarize.or(regenerate)).toBeVisible();
  if (await summarize.isVisible()) await summarize.click();
  else await regenerate.click();
  await expect(bullets(page).first()).toBeVisible({ timeout: 30_000 });
  await expect(heading(page)).toBeFocused();
}

const chipHrefs = async (page: Page) =>
  page.locator(".answer-prose").first().getByRole("link", { name: /^Source \d+:/ }).evaluateAll((els) => els.map((e) => e.getAttribute("href")!));

async function upload(page: Page, collectionId: string, name: string, text: string) {
  const res = await page.request.post(`/api/documents?collectionId=${collectionId}`, {
    multipart: { file: { name, mimeType: "text/plain", buffer: Buffer.from(text) } },
  });
  expect(res.status()).toBe(201);
  const { id } = (await res.json()) as { id: string };
  await expect.poll(() => dbGet<{ status: string }>("select status from document where id = ?", id)?.status, { timeout: 30_000 }).toBe("ready");
  return id;
}

const FRESH = (tag: string) =>
  [
    `Zephyrquartz ${tag} rule one: every crate must be labelled before it leaves the dock.`,
    `Zephyrquartz ${tag} rule two: forklift drivers must complete the annual safety course.`,
    `Zephyrquartz ${tag} rule three: damaged pallets are quarantined and photographed immediately.`,
    `Zephyrquartz ${tag} rule four: night shift supervisors sign the handover log every morning.`,
    `Zephyrquartz ${tag} rule five: temperature sensors are calibrated on the first Monday monthly.`,
  ].join("\n");

test("AC-S10-1/2/3: admin summarizes the Employee Handbook: 5 labelled bullets, each chip opens a different quote, Sources groups the shared passage, focus lands on Summary", async ({ browser }) => {
  const page = await loginAs(browser, "admin");
  const id = docId("Employee Handbook.docx");
  await summarized(page, id);

  await expect(bullets(page)).toHaveCount(5);
  await expect(panel(page).getByText(/Extractive/)).toBeVisible(); // AC-S10-3 label
  const hrefs = await chipHrefs(page);
  expect(hrefs).toHaveLength(5);
  const quotes = hrefs.map((h) => new URL(h, "http://x").searchParams.get("quote"));
  expect(quotes.every((q) => q && /^\d+-\d+$/.test(q))).toBe(true);
  expect(new Set(quotes).size).toBe(5); // every chip a different quote

  // Sources: the single handbook passage is listed once, carrying all five chip numbers.
  const sources = panel(page).locator("section[aria-label=Sources] li");
  await expect(sources).toHaveCount(1);
  await expect(sources.first()).toContainText("Employee Handbook.docx");
  await expect(sources.first()).toContainText("1, 2, 3, 4, 5");

  // Chip 2 opens the preview highlighting bullet 2's sentence (not the first or the best-scoring one).
  const bullet2 = (await bullets(page).nth(1).innerText()).replace(/\s*\d+\s*$/, "").trim();
  await page.getByRole("link", { name: /^Source 2:/ }).first().click();
  await expect(page).toHaveURL(new RegExp(`quote=${quotes[1]}`));
  await expect(page.locator("mark.mark-passage")).toContainText(bullet2.slice(0, 25));
});

test("AC-S10-1: a fresh document: Summarize produces the summary, reload shows it cached with no Summarize button", async ({ browser }) => {
  const page = await loginAs(browser, "admin");
  const cid = dbGet<{ id: string }>("select c.id from collection c join workspace w on w.id = c.workspace_id where w.slug = 'atlas-demo' and c.name = 'Engineering'")!.id;
  const tag = uniq();
  const id = await upload(page, cid, `Fresh ${tag}.txt`, FRESH(tag));

  await page.goto(`/documents/${id}`);
  await expect(bullets(page)).toHaveCount(0);
  await panel(page).getByRole("button", { name: "Summarize", exact: true }).click();
  await expect(bullets(page)).toHaveCount(5, { timeout: 30_000 });
  await expect(heading(page)).toBeFocused(); // keyboard focus moves to the Summary heading when it completes
  const before = await bullets(page).allInnerTexts();

  await page.reload();
  await expect(bullets(page)).toHaveCount(5);
  await expect(panel(page).getByRole("button", { name: "Summarize", exact: true })).toHaveCount(0);
  expect(await bullets(page).allInnerTexts()).toEqual(before);
  await expect(panel(page).getByRole("button", { name: "Regenerate", exact: true })).toBeVisible(); // admin
});

test("AC-S10-4/5: Regenerate is admin only; a member sees the cached summary without it", async ({ browser }) => {
  const admin = await loginAs(browser, "admin");
  const id = docId("Refund Policy.pdf");
  await summarized(admin, id); // ensures a saved summary exists
  await admin.reload();
  await expect(panel(admin).getByRole("button", { name: "Regenerate", exact: true })).toBeVisible();

  const member = await loginAs(browser, "member");
  await member.goto(`/documents/${id}`);
  await expect(bullets(member).first()).toBeVisible(); // cached, shown immediately
  await expect(panel(member).getByRole("button", { name: "Summarize", exact: true })).toHaveCount(0);
  await expect(panel(member).getByRole("button", { name: "Regenerate", exact: true })).toHaveCount(0);
  await expect(panel(member).getByText(/Extractive/)).toBeVisible();
});

test("AC-S10-5: a member opening a document in a forbidden collection gets not-found and no summary", async ({ browser }) => {
  const member = await loginAs(browser, "member");
  for (const name of ["Employee Handbook.docx", "Master Services Agreement.pdf"]) {
    await member.goto(`/documents/${docId(name)}`);
    await expect(member.getByText(NOT_FOUND)).toBeVisible();
    await expect(heading(member)).toHaveCount(0);
    await expect(member.getByRole("button", { name: "Summarize" })).toHaveCount(0);
  }
  await member.goto(`/documents/${crypto.randomUUID()}`);
  await expect(member.getByText(NOT_FOUND)).toBeVisible(); // unknown id looks identical
});

test("AC-S10-2: runbook summary bullets contain no fused headings and chips open distinct quotes", async ({ browser }) => {
  const page = await loginAs(browser, "admin");
  await summarized(page, docId("Deployment Runbook.txt"));
  const texts = await bullets(page).allInnerTexts();
  expect(texts.length).toBeGreaterThanOrEqual(3);
  const joined = texts.join("\n");
  for (const bad of ["Rollback Rollback", "Schedule Deployments", "Incidents For"]) expect(joined).not.toContain(bad);
  expect(joined).toContain("Deployments happen on Tuesday and Thursday.");
  const quotes = (await chipHrefs(page)).map((h) => new URL(h, "http://x").searchParams.get("quote"));
  expect(new Set(quotes).size).toBe(texts.length);
});

test("AC-S10-1: rate limit shows inline and keeps the summary (isolated fresh workspace)", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  const id = uniq();
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("Rita Rate");
  await page.getByLabel("Company").fill(`Rate Co ${id}`);
  await page.getByLabel("Work email").fill(`rate-${id}@e2e.example`);
  await page.getByLabel("Password").fill("password-1234");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/chat$/);

  await page.goto("/collections");
  await page.getByRole("button", { name: "New collection" }).first().click();
  await page.locator("#collection-name").fill("Ops");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const href = await page.getByRole("row").filter({ hasText: "Ops" }).getByRole("link", { name: "Ops" }).getAttribute("href");
  const cid = new URL(href!, "http://x").searchParams.get("collection")!;
  const docIdNew = await upload(page, cid, `Rate ${id}.txt`, FRESH(id));

  await page.goto(`/documents/${docIdNew}`);
  await panel(page).getByRole("button", { name: "Summarize", exact: true }).click();
  await expect(bullets(page)).toHaveCount(5, { timeout: 30_000 });
  // Generation limit is 10/min per user: Summarize was run 1; 9 more Regenerates pass, the 10th extra is limited.
  const regen = panel(page).getByRole("button", { name: "Regenerate", exact: true });
  for (let i = 0; i < 9; i++) {
    await regen.click();
    await expect(page.getByText("Regenerating...")).toHaveCount(0, { timeout: 30_000 });
  }
  await regen.click();
  await expect(page.getByRole("alert").filter({ hasText: "summarized a lot" })).toBeVisible({ timeout: 30_000 });
  await expect(bullets(page)).toHaveCount(5); // previous summary stays
});
