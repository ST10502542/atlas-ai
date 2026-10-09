import path from "node:path";
import Database from "better-sqlite3";
import { expect, test } from "./fixtures";
import type { Browser, Page } from "@playwright/test";

// SLICE-14 acceptance: re-process and move (AC-S12-2/3/4, AC-S10-4) as an admin and a member experience them.
// Demo workspace, ATLAS_LLM=extractive. Every test makes its own uniquely named documents/collections so parallel specs don't interfere.
// The unit-level move/reprocess matrix lives in tests/unit/documents-move.test.ts and is not repeated here.
const PW = "atlas-demo-2026";
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.replace(/[^a-z0-9]/g, "");
const GONE = "This source is no longer available";

function dbGet<T>(sql: string, ...args: unknown[]) {
  const db = new Database(path.resolve("data/e2e.db"), { readonly: true });
  try {
    return db.prepare(sql).get(...args) as T | undefined;
  } finally {
    db.close();
  }
}

async function loginAs(browser: Browser, who: "admin" | "member") {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.locator("#email").fill(`${who}@atlas-demo.example`);
  await page.locator("#password").fill(PW);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/chat$/);
  return page;
}

const rowOf = (page: Page, name: string) => page.getByRole("row").filter({ hasText: name });
const actionsOf = (page: Page, name: string) => rowOf(page, name).getByRole("button", { name: /^Actions for / });

async function createCollection(page: Page, name: string) {
  await page.goto("/collections");
  await page.getByRole("button", { name: "New collection" }).first().click();
  await page.locator("#collection-name").fill(name);
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(rowOf(page, name)).toBeVisible();
  const href = await rowOf(page, name).getByRole("link", { name }).getAttribute("href");
  return new URL(href!, "http://x").searchParams.get("collection")!;
}

async function allMembersCanView(page: Page, name: string) {
  await page.goto("/collections");
  await page.getByRole("button", { name: `Manage access for ${name}` }).click();
  const sw = page.getByRole("dialog").getByRole("switch", { name: "All members can view" });
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(rowOf(page, name)).toContainText("All members");
}

async function upload(page: Page, collectionId: string, name: string, body: Buffer, mimeType = "text/plain") {
  const res = await page.request.post(`/api/documents?collectionId=${collectionId}`, { multipart: { file: { name, mimeType, buffer: body } } });
  expect(res.status()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}
const status = (id: string) => dbGet<{ status: string }>("select status from document where id = ?", id)?.status;
const ready = (id: string) => expect.poll(() => status(id), { timeout: 30_000 }).toBe("ready");

async function ask(page: Page, q: string) {
  await page.goto("/chat");
  const box = page.getByLabel("Ask a question about your documents");
  await box.fill(q);
  await box.press("Enter");
  const answer = page.getByRole("article");
  await expect(answer).toBeVisible({ timeout: 30_000 });
  return answer;
}

async function moveTo(page: Page, docName: string, collection: string) {
  await page.goto("/documents");
  await actionsOf(page, docName).click();
  await page.getByRole("menuitem", { name: "Move to..." }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "Move to" }).click();
  await page.getByRole("option", { name: collection }).click();
  await dialog.getByRole("button", { name: "Move", exact: true }).click();
  return dialog;
}

const FIVE = (k: string) =>
  [1, 2, 3, 4, 5].map((n) => `Quillfern ${k} rule ${n}: every crate in bay ${n} must be labelled before the dock closes.`).join("\n");

test("AC-S12-2: a corrupt PDF ends Failed with a reason; a valid file uploaded separately is Ready; visible Re-process keeps focus on the row's actions trigger", async ({ browser }) => {
  const admin = await loginAs(browser, "admin");
  const k = `zq${uniq()}`;
  const cid = await createCollection(admin, `Fail ${k}`);
  const bad = `corrupt-${k}.pdf`;
  const good = `valid-${k}.txt`;
  const badId = await upload(admin, cid, bad, Buffer.from("%PDF-1.4\n\u0000\u0001 garbage not a real pdf " + k), "application/pdf");
  await expect.poll(() => status(badId), { timeout: 30_000 }).toBe("failed");

  await admin.goto(`/documents?collection=${cid}`);
  await expect(rowOf(admin, bad).getByText("Failed", { exact: true })).toBeVisible();
  await expect(rowOf(admin, bad)).toContainText("This file could not be read");

  // a valid upload is independent: it becomes Ready and the failed one stays Failed
  const goodId = await upload(admin, cid, good, Buffer.from(`The ${k} gate code rotates every Friday.`));
  await ready(goodId);
  expect(status(badId)).toBe("failed");
  await admin.reload();
  await expect(rowOf(admin, good).getByText("Ready", { exact: true })).toBeVisible();
  await expect(rowOf(admin, bad).getByText("Failed", { exact: true })).toBeVisible();
  // Ready rows get no visible Re-process button, only the menu
  await expect(rowOf(admin, good).getByRole("button", { name: /^Re-process / })).toHaveCount(0);

  // re-processing a still-corrupt file fails again, with the button usable and focus not lost to <body>
  const btn = rowOf(admin, bad).getByRole("button", { name: `Re-process ${bad} in Fail ${k}` });
  await btn.focus();
  await admin.keyboard.press("Enter");
  await expect(admin.getByText(`Re-processing ${bad}`)).toBeVisible();
  await expect(actionsOf(admin, bad)).toBeFocused();
  await expect.poll(() => status(badId), { timeout: 30_000 }).toBe("failed");
  await admin.reload();
  await expect(rowOf(admin, bad)).toContainText("This file could not be read");
  await admin.context().close();
});

test("AC-S12-2/S10-4: admin re-processes a ready doc from the row menu: it ends Ready, passages are not duplicated and its summary is cleared", async ({ browser }) => {
  const admin = await loginAs(browser, "admin");
  const k = `zq${uniq()}`;
  const cid = await createCollection(admin, `Reproc ${k}`);
  const name = `reproc-${k}.txt`;
  const id = await upload(admin, cid, name, Buffer.from(FIVE(k)));
  await ready(id);
  const chunks = () => dbGet<{ n: number }>("select count(*) as n from chunk where document_id = ?", id)!.n;
  const before = chunks();
  expect(before).toBeGreaterThan(0);

  // summarize so there is something to clear
  await admin.goto(`/documents/${id}`);
  const panel = admin.locator("section[aria-labelledby=summary-h]");
  await panel.getByRole("button", { name: "Summarize", exact: true }).click();
  await expect(panel.locator(".answer-prose li").first()).toBeVisible({ timeout: 30_000 });
  await admin.reload();
  await expect(panel.getByRole("button", { name: "Regenerate", exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Summarize", exact: true })).toHaveCount(0);

  await admin.goto(`/documents?collection=${cid}`);
  await actionsOf(admin, name).click();
  await admin.getByRole("menuitem", { name: "Re-process" }).click();
  await expect(admin.getByText(`Re-processing ${name}`)).toBeVisible();
  await expect(rowOf(admin, name).getByText("Ready", { exact: true })).toBeVisible({ timeout: 30_000 });
  await ready(id);
  expect(chunks()).toBe(before); // no duplicate passages

  // summary cleared: Summarize shows again, no bullets
  await admin.goto(`/documents/${id}`);
  await expect(panel.getByRole("button", { name: "Summarize", exact: true })).toBeVisible();
  await expect(panel.locator(".answer-prose li")).toHaveCount(0);

  // and the doc still answers questions
  const answer = await ask(admin, `What must be labelled in the ${k} rule 3?`);
  await expect(answer.getByRole("link", { name: new RegExp(`Source 1: ${name.replace(/\./g, "\\.")}`) }).first()).toBeVisible();
  await expect(answer.getByRole("link", { name: new RegExp(`^Source \\d+: ${name.replace(/\./g, "\\.")}`) })).not.toHaveCount(0);
  await admin.context().close();
});

test("AC-S12-3/S12-4/S3-4: moving a doc to an admins-only collection removes it from the member's list, search and file, and an earlier cited answer shows 'no longer available'", async ({ browser }) => {
  test.setTimeout(120_000);
  const admin = await loginAs(browser, "admin");
  const member = await loginAs(browser, "member");
  const k = `zq${uniq()}`;
  const from = `Open ${k}`;
  const to = `Locked ${k}`;
  const fromId = await createCollection(admin, from);
  await createCollection(admin, to); // admins only by default
  await allMembersCanView(admin, from);
  const name = `move-${k}.txt`;
  const id = await upload(admin, fromId, name, Buffer.from(`The ${k} vault opens at nine thirty sharp each morning.`));
  await ready(id);

  // before: member sees it in the list, in search, in the file route, and gets a cited answer
  await member.goto("/documents");
  await expect(rowOf(member, name)).toBeVisible();
  await member.goto(`/search?q=${k}`);
  await expect(member.getByRole("region", { name: "Search results" }).getByRole("listitem").filter({ hasText: name })).not.toHaveCount(0);
  const answer = await ask(member, `When does the ${k} vault open?`);
  await expect(answer).toContainText("nine thirty", { timeout: 30_000 });
  await expect(answer.getByRole("link", { name: new RegExp(`Source 1: ${name.replace(/\./g, "\\.")}`) }).first()).toBeVisible();
  await expect(member).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  const convUrl = member.url();

  // admin moves it (dialog restores focus to the row's trigger after a successful move)
  const dialog = await moveTo(admin, name, to);
  await expect(admin.getByText(`Moved to ${to}`)).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(rowOf(admin, name)).toContainText(to);
  expect(dbGet<{ n: number }>("select count(*) as n from document d join collection c on c.id = d.collection_id where d.id = ? and c.name = ?", id, to)!.n).toBe(1);

  // after: gone for the member everywhere, immediately
  await member.goto("/documents");
  await expect(rowOf(member, name)).toHaveCount(0);
  await expect(member.getByLabel("Documents", { exact: true }).getByRole("button", { name: /^Actions for / })).toHaveCount(0); // AC-S12-4: no manage controls for members
  await member.goto(`/search?q=${k}`);
  await expect(member.getByRole("region", { name: "Search results" }).getByRole("listitem").filter({ hasText: name })).toHaveCount(0);
  expect((await member.request.get(`/api/documents/${id}/file`)).status()).toBe(404);
  await member.goto(`/documents/${id}`);
  await expect(member.getByText(GONE)).toBeVisible();

  // the earlier answer still renders but the citation shows the unavailable chip and leaks no name
  await member.goto(convUrl);
  const old = member.getByRole("article");
  await expect(old).toBeVisible();
  await expect(old.getByText(GONE).first()).toBeAttached();
  await expect(old.getByRole("link", { name: new RegExp(k) })).toHaveCount(0);

  // new questions no longer find it for the member, while the admin still can (access follows the new collection)
  const again = await ask(member, `When does the ${k} vault open?`);
  await expect(again).toContainText("couldn't find", { timeout: 30_000 });
  const adminAns = await ask(admin, `When does the ${k} vault open?`);
  await expect(adminAns).toContainText("nine thirty", { timeout: 30_000 });
  await admin.context().close();
  await member.context().close();
});

test("AC-S12-3 (failure): moving a doc into a collection that already holds the same file shows an inline error and changes nothing", async ({ browser }) => {
  const admin = await loginAs(browser, "admin");
  const k = `zq${uniq()}`;
  const a = `ConfA ${k}`;
  const b = `ConfB ${k}`;
  const aId = await createCollection(admin, a);
  const bId = await createCollection(admin, b);
  const body = Buffer.from(`Identical conflict content ${k}.`);
  const docA = await upload(admin, aId, `conf-a-${k}.txt`, body);
  const docB = await upload(admin, bId, `conf-b-${k}.txt`, body);
  await ready(docA);
  await ready(docB);

  const dialog = await moveTo(admin, `conf-a-${k}.txt`, b);
  const err = dialog.getByRole("alert").filter({ hasText: /already/i });
  await expect(err).toBeVisible();
  await expect(dialog.getByRole("combobox", { name: "Move to" })).toHaveAttribute("aria-invalid", "true");
  await expect(dialog).toBeVisible(); // stays open
  await admin.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await admin.reload();
  await expect(rowOf(admin, `conf-a-${k}.txt`)).toContainText(a);
  expect(dbGet<{ collection_id: string }>("select collection_id from document where id = ?", docA)!.collection_id).toBe(aId);
  expect(dbGet<{ collection_id: string }>("select collection_id from document where id = ?", docB)!.collection_id).toBe(bId);
  await admin.context().close();
});

test("AC-S12-1 (keyboard): after a confirmed Delete focus stays inside the Documents table, not on <body>", async ({ browser }) => {
  const admin = await loginAs(browser, "admin");
  const k = `zq${uniq()}`;
  const cid = await createCollection(admin, `Del ${k}`);
  const keep = `keep-${k}.txt`;
  const del = `del-${k}.txt`;
  await ready(await upload(admin, cid, keep, Buffer.from(`Keep me ${k}.`)));
  await ready(await upload(admin, cid, del, Buffer.from(`Delete me ${k}.`)));

  await admin.goto(`/documents?collection=${cid}`);
  await actionsOf(admin, del).focus();
  await admin.keyboard.press("Enter");
  await admin.getByRole("menuitem", { name: "Delete" }).focus();
  await admin.keyboard.press("Enter");
  await admin.getByRole("alertdialog").getByRole("button", { name: "Delete" }).focus();
  await admin.keyboard.press("Enter");
  await expect(rowOf(admin, del)).toHaveCount(0);
  await expect(admin.getByRole("alertdialog")).toHaveCount(0);
  // focus is the Documents region itself or inside it; never <body>
  await expect.poll(() => admin.evaluate(() => { const r = document.querySelector('[aria-label="Documents"]'); return !!r && (r === document.activeElement || r.contains(document.activeElement)); })).toBe(true);
  await expect(rowOf(admin, keep)).toBeVisible();
  await admin.context().close();
});
