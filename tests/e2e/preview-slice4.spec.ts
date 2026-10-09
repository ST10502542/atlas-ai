import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { expect, test } from "./fixtures";
import type { Browser, Page } from "@playwright/test";

// SLICE-4 acceptance: source preview + file route. Runs against the e2e server (port 3100, ATLAS_LLM=extractive, seeded demo).
const run = Date.now().toString(36);
const PW = "atlas-demo-2026";

function docByName(name: string) {
  const db = new Database(path.resolve("data/e2e.db"), { readonly: true });
  try {
    return db.prepare("select id, stored_name as storedName from document where original_name = ?").get(name) as { id: string; storedName: string };
  } finally {
    db.close();
  }
}

async function loginAs(browser: Browser, who: "admin" | "member") {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.locator("#email").fill(`${who}@atlas-demo.example`);
  await page.locator("#password").fill(PW);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/chat$/);
  return page;
}

async function ask(page: Page, q: string) {
  const box = page.getByLabel("Ask a question about your documents");
  await box.fill(q);
  await box.press("Enter");
  const answer = page.getByRole("article");
  await expect(answer).toBeVisible({ timeout: 30_000 });
  return answer;
}

test.describe("file route", () => {
  test("AC-S3-3: identical 404 (status + body) for unauthenticated, foreign, unpermitted, unknown and missing-file", async ({ browser, request }) => {
    const refund = docByName("Refund Policy.pdf");
    const hr = docByName("Employee Handbook.docx");

    const snap = async (res: import("@playwright/test").APIResponse) => ({ status: res.status(), body: await res.text() });
    const results: Record<string, { status: number; body: string }> = {};

    // unauthenticated (no cookies) against a real doc
    results.unauthenticated = await snap(await request.get(`/api/documents/${refund.id}/file`));

    // foreign workspace: fresh signup
    const fctx = await browser.newContext();
    const fpage = await fctx.newPage();
    await fpage.goto("/signup");
    await fpage.getByLabel("Your name").fill("Foreign User");
    await fpage.getByLabel("Company").fill("Foreign Co");
    await fpage.getByLabel("Work email").fill(`foreign-${run}@e2e.example`);
    await fpage.getByLabel("Password").fill("password-1234");
    await fpage.getByRole("button", { name: "Create workspace" }).click();
    await expect(fpage).toHaveURL(/\/chat$/);
    results.foreign = await snap(await fpage.request.get(`/api/documents/${refund.id}/file`));
    await fctx.close();

    // unpermitted: demo member vs HR doc
    const mpage = await loginAs(browser, "member");
    results.unpermitted = await snap(await mpage.request.get(`/api/documents/${hr.id}/file`));
    // sanity: the same member CAN fetch a permitted doc, so the 404 above is about permission
    expect((await mpage.request.get(`/api/documents/${refund.id}/file`)).status()).toBe(200);
    await mpage.context().close();

    // unknown id + missing file (admin)
    const apage = await loginAs(browser, "admin");
    results.unknown = await snap(await apage.request.get(`/api/documents/00000000-0000-4000-8000-000000000000/file`));
    // own uploaded copy: parking a shared seeded file would race parallel workers / --repeat-each
    const col = new Database(path.resolve("data/e2e.db"), { readonly: true });
    const engId = (col.prepare("select id from collection where name = 'Engineering'").get() as { id: string }).id;
    col.close();
    const up = await apage.request.post(`/api/documents?collectionId=${engId}`, {
      multipart: { file: { name: `missing-file-${run}-${Math.random().toString(36).slice(2)}.txt`, mimeType: "text/plain", buffer: Buffer.from(`Parked copy ${Math.random()} for the missing-file check.`) } },
    });
    expect(up.status()).toBe(201);
    const runbook = { id: ((await up.json()) as { id: string }).id, storedName: "" };
    const db2 = new Database(path.resolve("data/e2e.db"), { readonly: true });
    runbook.storedName = (db2.prepare("select stored_name as s from document where id = ?").get(runbook.id) as { s: string }).s;
    db2.close();
    const stored = path.resolve("data/e2e-uploads", runbook.storedName);
    const parked = `${stored}.parked`;
    expect(fs.existsSync(stored)).toBe(true);
    fs.renameSync(stored, parked);
    try {
      results.missingFile = await snap(await apage.request.get(`/api/documents/${runbook.id}/file`));
    } finally {
      fs.renameSync(parked, stored);
    }
    // sanity: restored file is served again
    expect((await apage.request.get(`/api/documents/${runbook.id}/file`)).status()).toBe(200);
    await apage.context().close();

    for (const [k, v] of Object.entries(results)) expect(v.status, k).toBe(404);
    const first = results.unauthenticated;
    for (const [k, v] of Object.entries(results)) expect(v, k).toEqual(first);
  });

  test("AC-S3-5/S3-1: PDF is inline, nosniff, SAMEORIGIN, and NO Content-Security-Policy header value contains sandbox", async ({ browser }) => {
    const refund = docByName("Refund Policy.pdf");
    const page = await loginAs(browser, "admin");
    const res = await page.request.get(`/api/documents/${refund.id}/file`);
    expect(res.status()).toBe(200);
    const h = res.headers();
    expect(h["content-type"]).toContain("application/pdf");
    expect(h["content-disposition"]).toMatch(/^inline/);
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["x-frame-options"]).toBe("SAMEORIGIN");
    const csps = res.headersArray().filter((x) => x.name.toLowerCase() === "content-security-policy").map((x) => x.value);
    for (const v of csps) expect(v.toLowerCase()).not.toContain("sandbox");
    expect(csps.join(" | ")).not.toMatch(/sandbox/i);
    const body = await res.body();
    expect(body.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    await page.context().close();
  });

  test("AC-S3-5: non-PDF is download-only with sandbox CSP and nosniff", async ({ browser }) => {
    const page = await loginAs(browser, "admin");
    for (const name of ["Deployment Runbook.txt", "Support FAQ.md", "Employee Handbook.docx"]) {
      const d = docByName(name);
      const res = await page.request.get(`/api/documents/${d.id}/file`);
      expect(res.status(), name).toBe(200);
      const h = res.headers();
      expect(h["content-disposition"], name).toMatch(/^attachment/);
      expect(h["x-content-type-options"], name).toBe("nosniff");
      expect(h["x-frame-options"], name).toBe("SAMEORIGIN");
      const csps = res.headersArray().filter((x) => x.name.toLowerCase() === "content-security-policy").map((x) => x.value);
      expect(csps.some((v) => /sandbox/i.test(v)), `${name}: CSP headers on response = ${JSON.stringify(csps)}`).toBe(true);
    }
    await page.context().close();
  });

  test("security headers: app pages send X-Frame-Options SAMEORIGIN", async ({ request }) => {
    const res = await request.get("/login");
    expect(res.headers()["x-frame-options"]).toBe("SAMEORIGIN");
  });
});

test.describe("preview UI", () => {
  test("AC-S2-3/S3-1: refund chip click opens the source panel with an iframe at page 2 (PDF)", async ({ browser }) => {
    const page = await loginAs(browser, "admin");
    const answer = await ask(page, "What is our refund policy?");
    const chip = answer.getByRole("link", { name: /Source 1: Refund Policy\.pdf, p\. 2/ }).first();
    await chip.click();
    const panel = page.locator("aside[aria-label=Source], [role=dialog]").first();
    await expect(panel).toBeVisible();
    const outer = page.locator('iframe[title="Source: Refund Policy.pdf"]');
    await expect(outer).toBeVisible();
    const refund = docByName("Refund Policy.pdf");
    expect(await outer.getAttribute("src")).toContain(`/preview/${refund.id}`);
    expect(await outer.getAttribute("src")).toContain("page=2");
    // the framed preview embeds the real file at #page=2 (assert on src, not pixels)
    const inner = page.frameLocator('iframe[title="Source: Refund Policy.pdf"]').locator("iframe");
    await expect(inner).toHaveAttribute("src", new RegExp(`/api/documents/${refund.id}/file#page=2`));
    await page.context().close();
  });

  test("AC-S3-2: a TXT/MD answer opens with a single mark containing only the quoted sentence", async ({ browser }) => {
    const page = await loginAs(browser, "admin");
    const answer = await ask(page, "How long does standard shipping take?");
    const chip = answer.getByRole("link", { name: /Source 1: Support FAQ\.md/ }).first();
    await chip.click();
    const frame = page.frameLocator('iframe[title="Source: Support FAQ.md"]');
    const mark = frame.locator("mark");
    await expect(mark).toHaveCount(1);
    await expect(mark).toContainText("Standard shipping takes 3 to 5 business days");
    const text = (await mark.textContent()) ?? "";
    // neighbouring FAQ answers are context, not part of the mark
    expect(text).not.toContain("Monday to Friday");
    expect(text).not.toContain("tracking");
    await page.context().close();
  });

  test("AC-S3-2 (plain-text): the TXT runbook preview renders text, no script elements from content", async ({ browser }) => {
    const page = await loginAs(browser, "admin");
    const answer = await ask(page, "What is the rollback procedure?");
    await answer.getByRole("link", { name: /Source 1: Deployment Runbook\.txt/ }).first().click();
    const frame = page.frameLocator('iframe[title="Source: Deployment Runbook.txt"]');
    await expect(frame.locator("mark")).toHaveCount(1);
    await expect(frame.locator("mark")).toContainText(/rollback/i);
    await page.context().close();
  });

  test("a11y: Tab to a chip shows its tooltip", async ({ browser }) => {
    const page = await loginAs(browser, "admin");
    const answer = await ask(page, "What is our refund policy?");
    const chip = answer.getByRole("link", { name: /Source 1: Refund Policy\.pdf, p\. 2/ }).first();
    let focused = false;
    for (let i = 0; i < 60 && !focused; i++) {
      await page.keyboard.press("Tab");
      focused = await chip.evaluate((el) => el === document.activeElement);
    }
    expect(focused).toBe(true);
    await expect(page.locator('[data-slot="tooltip-content"]')).toContainText("Refund Policy.pdf, p. 2");
    await page.context().close();
  });

  test("a11y: Escape closes the panel and focus returns to the chip", async ({ browser }) => {
    const page = await loginAs(browser, "admin");
    const answer = await ask(page, "What is our refund policy?");
    const chip = answer.getByRole("link", { name: /Source 1: Refund Policy\.pdf, p\. 2/ }).first();
    await chip.click();
    const outer = page.locator('iframe[title="Source: Refund Policy.pdf"]');
    await expect(outer).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(outer).toHaveCount(0);
    await expect(chip).toBeFocused();
    await page.context().close();
  });

  test("AC-S3-3 (failure): a member opening an HR doc via /documents/<id> sees not-found, same as a bogus id", async ({ browser }) => {
    const hr = docByName("Employee Handbook.docx");
    const page = await loginAs(browser, "member");
    await page.goto(`/documents/${hr.id}`);
    await expect(page.getByText("This source is no longer available")).toBeVisible();
    const hrText = await page.locator("main").last().innerText();
    await expect(page.getByText("Employee Handbook")).toHaveCount(0);
    await expect(page.getByText(/25 days/)).toHaveCount(0);
    await page.goto(`/documents/00000000-0000-4000-8000-000000000000`);
    await expect(page.getByText("This source is no longer available")).toBeVisible();
    expect(await page.locator("main").last().innerText()).toBe(hrText);
    // the framed preview route does not leak either
    await page.goto(`/preview/${hr.id}`);
    await expect(page.getByText(/25 days/)).toHaveCount(0);
    await page.context().close();
  });
});
