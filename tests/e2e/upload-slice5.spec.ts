import path from "node:path";
import Database from "better-sqlite3";
import { expect, test } from "./fixtures";
import type { Browser, Page } from "@playwright/test";

// SLICE-5 acceptance: upload UI, document list, delete. Runs against the e2e server (port 3100, ATLAS_LLM=extractive, seeded demo).
const PW = "atlas-demo-2026";
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.replace(/[^a-z0-9]/g, "");

async function loginAs(browser: Browser, who: "admin" | "member", viewport?: { width: number; height: number }) {
  const ctx = await browser.newContext(viewport ? { viewport } : {});
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.locator("#email").fill(`${who}@atlas-demo.example`);
  await page.locator("#password").fill(PW);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/chat$/);
  return page;
}

/** Opens the dialog and selects a file through the drop zone's input. Does not submit. */
async function pick(page: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  await page.goto("/documents");
  await page.getByRole("button", { name: "Upload" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Choose a file or drop it here")).toBeVisible();
  await dialog.locator("#upload-file").setInputFiles(file);
  return dialog;
}

const txt = (name: string, text: string) => ({ name, mimeType: "text/plain", buffer: Buffer.from(text) });

async function uploadOk(page: Page, file: ReturnType<typeof txt>) {
  const dialog = await pick(page, file);
  const resP = page.waitForResponse((r) => r.url().includes("/api/documents?") && r.request().method() === "POST");
  await dialog.getByRole("button", { name: "Upload" }).click();
  const res = await resP;
  expect(res.status()).toBe(201);
  const body = (await res.json()) as { id: string; name: string; status: string };
  await expect(page.getByRole("dialog")).toHaveCount(0);
  return body;
}

const rowOf = (page: Page, name: string) => page.getByRole("row").filter({ hasText: name });

async function ask(page: Page, q: string) {
  await page.goto("/chat");
  const box = page.getByLabel("Ask a question about your documents");
  await box.fill(q);
  await box.press("Enter");
  const answer = page.getByRole("article");
  await expect(answer).toBeVisible({ timeout: 30_000 });
  return answer;
}

test.describe("admin upload", () => {
  test("AC-S1-1/S1-2/S1-10: .txt via the drop zone input goes processing -> ready, list shows all columns, answers a question with a citation", async ({ browser }) => {
    const page = await loginAs(browser, "admin");
    const key = `zq${uniq()}`;
    const name = `ac-s1-${key}.txt`;
    const dialog = await pick(
      page,
      txt(name, `The ${key} escalation window is seventeen minutes. The on-call lead must acknowledge a ${key} escalation inside that window.`),
    );
    const resP = page.waitForResponse((r) => r.url().includes("/api/documents?") && r.request().method() === "POST");
    await dialog.getByRole("button", { name: "Upload" }).click();
    const res = await resP;
    expect(res.status()).toBe(201);
    const body = (await res.json()) as { id: string; name: string; status: string };
    expect(body).toMatchObject({ name, status: "processing" });

    // row appears; status is processing (or already ready on a fast box) and ends ready without a manual reload
    const row = rowOf(page, name);
    await expect(row).toBeVisible();
    await expect(row.getByText(/^(Processing|Ready)$/)).toBeVisible();
    await expect(row.getByText("Ready", { exact: true })).toBeVisible({ timeout: 30_000 });

    // AC-S1-10: name, type/size, collection, status, uploader, date (desktop viewport shows all columns)
    await expect(row).toContainText("Customer Support");
    await expect(row).toContainText(/\d+(\.\d)? ?(B|KB)/);
    await expect(row).toContainText(/Admin|admin/i);
    await expect(row).toContainText(/\b(20\d\d)\b/);
    await expect(page.getByRole("columnheader", { name: "Collection" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Uploaded by" })).toBeVisible();

    // answerable + cited once ready
    const answer = await ask(page, `What is the ${key} escalation window?`);
    await expect(answer).toContainText("seventeen minutes", { timeout: 30_000 });
    const chip = answer.getByRole("link", { name: new RegExp(`Source 1: ${name.replace(/\./g, "\\.")}`) }).first();
    await expect(chip).toBeVisible();
    expect(await chip.getAttribute("href")).toContain(`/documents/${body.id}`);
    await page.context().close();
  });

  test("AC-S3-6: the row's name link opens the document preview", async ({ browser }) => {
    const page = await loginAs(browser, "admin");
    const key = `zq${uniq()}`;
    const name = `preview-${key}.txt`;
    const { id } = await uploadOk(page, txt(name, `Preview body for ${key}. Second sentence here.`));
    await expect(rowOf(page, name).getByText("Ready", { exact: true })).toBeVisible({ timeout: 30_000 });
    await rowOf(page, name).getByRole("link", { name }).click();
    await expect(page).toHaveURL(new RegExp(`/documents/${id}$`));
    await expect(page.getByRole("heading", { name })).toBeVisible();
    await expect(page.getByText(`Preview body for ${key}`).first()).toBeVisible();
    await page.context().close();
  });

  test("AC-S1-8 (failure): identical content in the same collection shows the 409 message and creates no second row", async ({ browser }) => {
    const page = await loginAs(browser, "admin");
    const key = uniq();
    const name = `dupe-${key}.txt`;
    const content = `Duplicate detection content ${key}.`;
    await uploadOk(page, txt(name, content));
    await expect(rowOf(page, name)).toHaveCount(1);

    // same bytes, different file name, same (default) collection
    const dialog = await pick(page, txt(`dupe-copy-${key}.txt`, content));
    const resP = page.waitForResponse((r) => r.url().includes("/api/documents?") && r.request().method() === "POST");
    await dialog.getByRole("button", { name: "Upload" }).click();
    expect((await resP).status()).toBe(409);
    await expect(dialog.getByText("Already uploaded in this collection")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.reload();
    await expect(rowOf(page, `dupe-copy-${key}.txt`)).toHaveCount(0);
    await expect(rowOf(page, name)).toHaveCount(1);
    await page.context().close();
  });

  test("AC-S1-4/S1-5 (failure): bad type, oversized and empty files are rejected client-side with no request and no row", async ({ browser }) => {
    const page = await loginAs(browser, "admin");
    const posts: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().includes("/api/documents")) posts.push(r.url());
    });
    await page.goto("/documents");
    const key = uniq(); // own file names only: other tests upload into the shared demo workspace in parallel

    const cases: Array<[string, { name: string; mimeType: string; buffer: Buffer }, string]> = [
      ["bad type", { name: `evil-${key}.exe`, mimeType: "application/octet-stream", buffer: Buffer.from("MZ not allowed") }, "Unsupported file type"],
      ["xlsx", { name: `sheet-${key}.xlsx`, mimeType: "application/vnd.ms-excel", buffer: Buffer.from("x") }, "Unsupported file type"],
      ["oversized", { name: `big-${key}.txt`, mimeType: "text/plain", buffer: Buffer.alloc(25 * 1024 * 1024 + 1, 97) }, "Files must be between 1 byte and 25 MB"],
      ["empty", { name: `empty-${key}.txt`, mimeType: "text/plain", buffer: Buffer.alloc(0) }, "Files must be between 1 byte and 25 MB"],
    ];
    for (const [label, file, msg] of cases) {
      const dialog = await pick(page, file);
      // empty file: submit stays enabled only when a File object exists
      await dialog.getByRole("button", { name: "Upload" }).click();
      await expect(dialog.getByText(msg), label).toBeVisible();
      await page.keyboard.press("Escape");
    }
    expect(posts).toEqual([]);
    await page.goto("/documents");
    await expect(page.getByRole("row").filter({ hasText: key })).toHaveCount(0);
    await page.context().close();
  });

  test("AC-S1-4/S1-5 (server side): disallowed type and empty file posted directly are rejected 400, no row", async ({ browser }) => {
    const page = await loginAs(browser, "admin");
    const db = new Database(path.resolve("data/e2e.db"), { readonly: true });
    const colId = (db.prepare("select id from collection where name = 'Customer Support'").get() as { id: string }).id;
    const count = () => (db.prepare("select count(*) as n from document where original_name in ('evil.exe','empty.txt')").get() as { n: number }).n;
    const before = count();
    const bad = await page.request.post(`/api/documents?collectionId=${colId}`, {
      multipart: { file: { name: "evil.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") } },
    });
    expect(bad.status()).toBe(400);
    expect(await bad.text()).toContain("Unsupported file type");
    const empty = await page.request.post(`/api/documents?collectionId=${colId}`, {
      multipart: { file: { name: "empty.txt", mimeType: "text/plain", buffer: Buffer.alloc(0) } },
    });
    expect(empty.status()).toBe(400);
    expect(await empty.text()).toContain("between 1 byte and 25 MB");
    const unknown = await page.request.post(`/api/documents?collectionId=00000000-0000-4000-8000-000000000000`, {
      multipart: { file: { name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("x" + uniq()) } },
    });
    expect(unknown.status()).toBe(404);
    expect(count()).toBe(before);
    db.close();
    await page.context().close();
  });

  test("AC-S12-1/S3-4/S7-6: delete removes the row and file, and an earlier answer shows the 'no longer available' chip", async ({ browser }) => {
    const page = await loginAs(browser, "admin");
    const key = `zq${uniq()}`;
    const name = `del-${key}.txt`;
    const { id } = await uploadOk(page, txt(name, `The ${key} retention period is ninety days for archived tickets.`));
    await expect(rowOf(page, name).getByText("Ready", { exact: true })).toBeVisible({ timeout: 30_000 });

    const answer = await ask(page, `What is the ${key} retention period?`);
    await expect(answer).toContainText("ninety days", { timeout: 30_000 });
    await expect(answer.getByRole("link", { name: new RegExp(`Source 1: del-${key}\\.txt`) }).first()).toBeVisible();
    await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
    const convUrl = page.url();
    expect((await page.request.get(`/api/documents/${id}/file`)).status()).toBe(200);

    await page.goto("/documents");
    await rowOf(page, name).getByRole("button", { name: /^Actions for / }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText("Delete this document?");
    // cancel first: nothing is removed
    await confirm.getByRole("button", { name: "Cancel" }).click();
    await expect(rowOf(page, name)).toHaveCount(1);
    await rowOf(page, name).getByRole("button", { name: /^Actions for / }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await expect(rowOf(page, name)).toHaveCount(0);
    // focus is the Documents region itself or inside it; never <body>
    await expect.poll(() => page.evaluate(() => { const r = document.querySelector('[aria-label="Documents"]'); return !!r && (r === document.activeElement || r.contains(document.activeElement)); })).toBe(true);

    // file route and preview are gone
    expect((await page.request.get(`/api/documents/${id}/file`)).status()).toBe(404);
    await page.goto(`/documents/${id}`);
    await expect(page.getByText("This source is no longer available")).toBeVisible();

    // the earlier answer still renders, citation shows unavailable and reveals no text
    await page.goto(convUrl);
    const old = page.getByRole("article");
    await expect(old).toBeVisible();
    await expect(old.getByText("This source is no longer available").first()).toBeAttached();
    await expect(old.getByRole("link", { name: new RegExp(`del-${key}`) })).toHaveCount(0);

    // and it no longer answers new questions
    const again = await ask(page, `What is the ${key} retention period?`);
    await expect(again).toContainText("couldn't find", { timeout: 30_000 });
    await page.context().close();
  });

  test("AC-S1-9 (server side): direct POST by a member is 403", async ({ browser }) => {
    const member = await loginAs(browser, "member");
    const res = await member.request.post(`/api/documents?collectionId=00000000-0000-4000-8000-000000000000`, {
      multipart: { file: { name: "m.txt", mimeType: "text/plain", buffer: Buffer.from("member upload " + uniq()) } },
    });
    expect(res.status()).toBe(403);
    await member.context().close();
  });
});

test.describe("member", () => {
  test("AC-S1-9/S12-4/S1-10: sees the document list but no Upload or Delete controls", async ({ browser }) => {
    const page = await loginAs(browser, "member");
    await page.goto("/documents");
    await expect(page.getByRole("heading", { name: "Documents" })).toBeVisible();
    await expect(page.getByRole("row").nth(1)).toBeVisible(); // at least one permitted doc listed
    await expect(page.getByRole("button", { name: "Upload" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Delete / })).toHaveCount(0);
    await expect(page.getByRole("columnheader", { name: "Actions" })).toHaveCount(0);
    // unpermitted collection's doc is not listed
    await expect(page.getByText("Employee Handbook.docx")).toHaveCount(0);
    // S3-6: member can open a permitted document from the list
    await page.getByRole("link", { name: "Refund Policy.pdf" }).click();
    await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: "Refund Policy.pdf" })).toBeVisible();
    await page.context().close();
  });
});

test.describe("mobile", () => {
  test("AC-S1-10: at 390px Status and Delete are visible within the row", async ({ browser }) => {
    const admin = await loginAs(browser, "admin");
    const key = uniq();
    const name = `mobile-${key}.txt`;
    await uploadOk(admin, txt(name, `Mobile row check ${key}.`));
    await admin.context().close();

    const page = await loginAs(browser, "admin", { width: 390, height: 844 });
    await page.goto("/documents");
    const row = rowOf(page, name);
    await expect(row).toBeVisible();
    const status = row.getByText(/^(Processing|Ready|Failed)$/);
    const del = row.getByRole("button", { name: /^Actions for / });
    await expect(status).toBeVisible();
    await expect(del).toBeVisible();
    for (const el of [status, del]) {
      const box = (await el.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    // no horizontal page scroll
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // secondary columns hidden, name + collection line remain
    await expect(page.getByRole("columnheader", { name: "Uploaded by" })).toBeHidden();
    await page.context().close();
  });

  test("S14: at 360px the table does not scroll sideways and row actions stay on screen", async ({ browser }) => {
    const page = await loginAs(browser, "admin", { width: 360, height: 800 });
    await page.goto("/documents");
    const trigger = page.getByRole("button", { name: /^Actions for / }).first();
    await expect(trigger).toBeVisible();
    expect(await page.locator("[data-slot=table-container]").first().evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const box = (await trigger.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    await page.context().close();
  });
});
