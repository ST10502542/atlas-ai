import { expect, test } from "./fixtures";
import type { Browser, Page } from "@playwright/test";

// SLICE-11 acceptance (S9 search + S6-4/5 carryover) as a user experiences it. Demo workspace, ATLAS_LLM=extractive.
// Search is limited to 30/min per user; the admin tests below issue well under that.
const PW = "atlas-demo-2026";
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.replace(/[^a-z0-9]/g, "");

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

const results = (page: Page) => page.getByRole("region", { name: "Search results" }).getByRole("listitem");
const rowOf = (page: Page, name: string) => page.getByRole("row").filter({ hasText: name });

test.describe("search (admin)", () => {
  test("AC-S9-1/3/4: 'refund' returns ranked passages with doc, collection, page and <mark> terms (incl. refunded/refundable on p.3)", async ({ browser }) => {
    const admin = await loginAs(browser, "admin");
    await admin.goto("/search?q=refund");
    const list = results(admin);
    await expect(list.first()).toBeVisible();
    const n = await list.count();
    expect(n).toBeGreaterThanOrEqual(2);
    // every result: has a document name link, a collection label, and at least one mark containing the term
    for (let i = 0; i < n; i++) {
      const li = list.nth(i);
      await expect(li.getByRole("link")).toHaveCount(1);
      const marks = await li.locator("mark").allTextContents();
      expect(marks.length, `result ${i} has marks`).toBeGreaterThan(0);
      expect(marks.join(" ")).toMatch(/refund/i);
    }
    const p3 = list.filter({ hasText: "Page 3" }).filter({ hasText: "Refund Policy.pdf" });
    await expect(p3).toHaveCount(1);
    await expect(p3).toContainText("Customer Support");
    expect((await p3.locator("mark").allTextContents()).join(" ")).toMatch(/refund(ed|able)/i);
    await expect(list.filter({ hasText: "Refund Policy.pdf" }).filter({ hasText: "Page 2" })).toHaveCount(1);
    await admin.context().close();
  });

  test("AC-S9-2: clicking a PDF result opens the preview at the matched page", async ({ browser }) => {
    const admin = await loginAs(browser, "admin");
    await admin.goto("/search?q=refund");
    await results(admin).filter({ hasText: "Page 3" }).getByRole("link", { name: "Refund Policy.pdf" }).click();
    await expect(admin).toHaveURL(/\/documents\/[^?]+\?chunk=\d+&page=3/);
    await expect(admin.locator('iframe[title="Refund Policy.pdf"]')).toHaveAttribute("src", /\/api\/documents\/[^/]+\/file#page=3$/);
    await admin.context().close();
  });

  test("AC-S9-1/2/4: 'deploy' finds the runbook (stemmed match) and the result opens with the passage highlighted", async ({ browser }) => {
    const admin = await loginAs(browser, "admin");
    await admin.goto("/search?q=deploy");
    const hit = results(admin).filter({ hasText: "Deployment Runbook.txt" });
    await expect(hit).toHaveCount(1);
    await expect(hit).toContainText("Engineering");
    await expect(hit).toContainText("Passage");
    expect((await hit.locator("mark").allTextContents()).join(" ")).toMatch(/deploy/i);
    await hit.getByRole("link", { name: "Deployment Runbook.txt" }).click();
    await expect(admin).toHaveURL(/\/documents\/[^?]+\?chunk=\d+.*&quote=\d+-\d+/);
    const mark = admin.locator("mark.mark-passage");
    await expect(mark).toHaveCount(1);
    await expect(mark).toBeVisible();
    await expect(mark).toContainText(/deploy/i);
    await admin.context().close();
  });

  test("AC-S9-5: a query with no matches shows the empty state", async ({ browser }) => {
    const admin = await loginAs(browser, "admin");
    await admin.goto("/search?q=xyzzy");
    await expect(admin.getByRole("heading", { name: 'No results for "xyzzy"' })).toBeVisible();
    await expect(admin.getByRole("region", { name: "Search results" })).toHaveCount(0);
    await admin.context().close();
  });

  test("AC-S9-5: an empty or blank query is rejected (prompt, no results; blank submit does not navigate)", async ({ browser }) => {
    const admin = await loginAs(browser, "admin");
    await admin.goto("/search");
    await expect(admin.getByText("Enter a search term")).toBeVisible();
    await admin.goto("/search?q=%20%20");
    await expect(admin.getByText("Enter a search term")).toBeVisible();
    await expect(admin.getByRole("region", { name: "Search results" })).toHaveCount(0);
    const box = admin.locator("#search-q");
    await box.fill("   ");
    await box.press("Enter");
    await expect(admin).toHaveURL(/\/search\?q=%20%20$/);
    await expect(box).toBeFocused();
    await admin.context().close();
  });

  test("Enter submits the search; the collection filter narrows results (AC-S9-3)", async ({ browser }) => {
    const admin = await loginAs(browser, "admin");
    await admin.goto("/search");
    const box = admin.locator("#search-q");
    await box.fill("refund");
    await box.press("Enter");
    await expect(admin).toHaveURL(/\/search\?q=refund$/);
    await expect(results(admin).first()).toBeVisible();
    // filter to Engineering via the URL id taken from the select flow: refund has no engineering hits
    await admin.goto("/collections");
    const href = await rowOf(admin, "Engineering").getByRole("link", { name: "Engineering" }).getAttribute("href");
    const eng = new URL(href!, "http://x").searchParams.get("collection")!;
    await admin.goto(`/search?q=refund&collection=${eng}`);
    await expect(admin.getByRole("heading", { name: /No results for "refund"/ })).toBeVisible();
    await admin.goto(`/search?q=deploy&collection=${eng}`);
    await expect(results(admin).filter({ hasText: "Deployment Runbook.txt" })).toHaveCount(1);
    await admin.context().close();
  });

  test("'/' focuses the search box without typing a slash", async ({ browser }) => {
    const admin = await loginAs(browser, "admin");
    await admin.goto("/search");
    const box = admin.locator("#search-q");
    await expect(box).toBeVisible();
    await expect(box).not.toBeFocused();
    // retry until the client has hydrated and attached the key handler
    await expect(async () => {
      await admin.keyboard.press("/");
      await expect(box).toBeFocused({ timeout: 500 });
    }).toPass({ timeout: 10_000 });
    await expect(box).toHaveValue("");
    await admin.context().close();
  });

  test("390px layout has no horizontal scroll (results and empty state)", async ({ browser }) => {
    const admin = await loginAs(browser, "admin");
    await admin.setViewportSize({ width: 390, height: 844 });
    for (const url of ["/search?q=refund", "/search?q=xyzzy"]) {
      await admin.goto(url);
      await expect(admin.locator("#search-q")).toBeVisible();
      await expect(admin.getByRole("button", { name: "Search", exact: true })).toBeVisible();
      const [sw, iw] = await admin.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
      expect(sw, `scrollWidth at ${url}`).toBeLessThanOrEqual(iw);
    }
    await admin.context().close();
  });
});

test.describe("search respects collection access (AC-S9-3, AC-S6-4/5)", () => {
  test("member searching 'liability' (Legal not permitted) gets no results and no hint of the Legal doc", async ({ browser }) => {
    const admin = await loginAs(browser, "admin");
    const member = await loginAs(browser, "member");
    // control: the admin does see the Legal doc
    await admin.goto("/search?q=liability");
    await expect(results(admin).filter({ hasText: "Master Services Agreement.pdf" })).toHaveCount(1);

    await member.goto("/search?q=liability");
    await expect(member.getByRole("heading", { name: 'No results for "liability"' })).toBeVisible();
    const body = (await member.locator("body").innerText()) + (await member.content());
    expect(body).not.toMatch(/Master Services Agreement|Legal Contracts/);
    // the collection picker does not list Legal either
    await member.locator("#search-collection").click();
    await expect(member.getByRole("option", { name: "Engineering" })).toBeVisible();
    await expect(member.getByRole("option", { name: "Legal Contracts" })).toHaveCount(0);
    await admin.context().close();
    await member.context().close();
  });

  test("?collection= with a forbidden or unknown id leaks nothing", async ({ browser }) => {
    const admin = await loginAs(browser, "admin");
    const member = await loginAs(browser, "member");
    await admin.goto("/collections");
    const href = await rowOf(admin, "Legal Contracts").getByRole("link", { name: "Legal Contracts" }).getAttribute("href");
    const legal = new URL(href!, "http://x").searchParams.get("collection")!;
    const unknown = "00000000-0000-4000-8000-000000000000";

    for (const id of [legal, unknown]) {
      await member.goto(`/search?q=liability&collection=${id}`);
      await expect(member.getByRole("heading", { name: 'No results for "liability"' })).toBeVisible();
      await expect(member.getByText(/Master Services Agreement|Legal Contracts/)).toHaveCount(0);
    }
    // a bogus id is not an error page for anyone
    await admin.goto(`/search?q=liability&collection=${unknown}`);
    await expect(admin.getByRole("heading", { name: "Search" })).toBeVisible();
    await admin.context().close();
    await member.context().close();
  });

  test("revoking a member's grant removes that collection's docs from their search", async ({ browser }) => {
    test.setTimeout(120_000);
    const admin = await loginAs(browser, "admin");
    const member = await loginAs(browser, "member");
    const key = `zq${uniq()}`;
    const name = `Searchvault ${key}`;
    const file = `searchvault-${key}.txt`;

    await admin.goto("/collections");
    await admin.getByRole("button", { name: "New collection" }).first().click();
    await admin.locator("#collection-name").fill(name);
    await admin.getByRole("button", { name: "Create" }).click();
    await expect(rowOf(admin, name)).toBeVisible();
    const href = await rowOf(admin, name).getByRole("link", { name }).getAttribute("href");
    const id = new URL(href!, "http://x").searchParams.get("collection")!;

    await admin.goto(`/documents?collection=${id}`);
    await admin.getByRole("button", { name: "Upload" }).first().click();
    const dialog = admin.getByRole("dialog");
    await dialog.locator("#upload-file").setInputFiles({ name: file, mimeType: "text/plain", buffer: Buffer.from(`The ${key} ledger is stored in the north cellar.`) });
    const resP = admin.waitForResponse((r) => r.url().includes("/api/documents?") && r.request().method() === "POST");
    await dialog.getByRole("button", { name: "Upload" }).click();
    expect((await resP).status()).toBe(201);
    await expect(rowOf(admin, file).getByText("Ready", { exact: true })).toBeVisible({ timeout: 30_000 });

    // not granted: member finds nothing
    await member.goto(`/search?q=${key}`);
    await expect(member.getByRole("heading", { name: new RegExp(`No results for`) })).toBeVisible();
    // admin finds it
    await admin.goto(`/search?q=${key}`);
    await expect(results(admin).filter({ hasText: file })).toHaveCount(1);

    // grant Max individually
    await admin.goto("/collections");
    await admin.getByRole("button", { name: `Manage access for ${name}` }).click();
    const access = admin.getByRole("dialog");
    await access.getByRole("combobox", { name: "Individual members" }).click();
    await admin.getByRole("option", { name: /Max Member/ }).click();
    await access.getByRole("button", { name: "Grant" }).click();
    await expect(access.getByRole("button", { name: "Revoke access for Max Member" })).toBeVisible();

    await member.goto(`/search?q=${key}`);
    const hit = results(member).filter({ hasText: file });
    await expect(hit).toHaveCount(1);
    await expect(hit).toContainText(name);
    expect((await hit.locator("mark").allTextContents()).join(" ")).toContain(key);

    // revoke: next search excludes it
    await access.getByRole("button", { name: "Revoke access for Max Member" }).click();
    await expect(access.getByText("No individual grants.")).toBeVisible();
    await member.goto(`/search?q=${key}`);
    await expect(member.getByRole("heading", { name: new RegExp(`No results for`) })).toBeVisible();
    await expect(member.getByText(file)).toHaveCount(0);

    await admin.context().close();
    await member.context().close();
  });
});
