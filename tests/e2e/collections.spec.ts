import path from "node:path";
import Database from "better-sqlite3";
import { expect, test } from "./fixtures";
import type { Browser, Page } from "@playwright/test";

// SLICE-6 acceptance: collections admin UI + permissions as a member experiences them. Demo workspace, ATLAS_LLM=extractive.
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

const rowOf = (page: Page, name: string) => page.getByRole("row").filter({ hasText: name });

async function createCollection(page: Page, name: string) {
  await page.goto("/collections");
  await page.getByRole("button", { name: "New collection" }).first().click();
  await page.locator("#collection-name").fill(name);
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(rowOf(page, name)).toBeVisible();
}

async function collectionId(page: Page, name: string) {
  await page.goto("/collections");
  const href = await rowOf(page, name).getByRole("link", { name }).getAttribute("href");
  return new URL(href!, "http://x").searchParams.get("collection")!;
}

async function uploadInto(page: Page, id: string, fileName: string, text: string) {
  await page.goto(`/documents?collection=${id}`);
  await page.getByRole("button", { name: "Upload" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("#upload-file").setInputFiles({ name: fileName, mimeType: "text/plain", buffer: Buffer.from(text) });
  const resP = page.waitForResponse((r) => r.url().includes("/api/documents?") && r.request().method() === "POST");
  await dialog.getByRole("button", { name: "Upload" }).click();
  const res = await resP;
  expect(res.status()).toBe(201);
  expect(res.url()).toContain(id);
  const body = (await res.json()) as { id: string };
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(rowOf(page, fileName).getByText("Ready", { exact: true })).toBeVisible({ timeout: 30_000 });
  return body.id;
}

async function openAccess(page: Page, name: string) {
  await page.goto("/collections");
  await page.getByRole("button", { name: `Manage access for ${name}` }).click();
  return page.getByRole("dialog");
}

async function ask(page: Page, q: string) {
  await page.goto("/chat");
  const box = page.getByLabel("Ask a question about your documents");
  await box.fill(q);
  await box.press("Enter");
  const answer = page.getByRole("article");
  await expect(answer).toBeVisible({ timeout: 30_000 });
  // chat-view router.replace()s to /chat/<id> after the first answer; a goto before it lands aborts with ERR_ABORTED.
  await page.waitForURL(/\/chat\/[^/?]+$/);
  return answer;
}

async function toggleAll(page: Page, name: string, on: boolean) {
  const dialog = await openAccess(page, name);
  const sw = dialog.getByRole("switch", { name: "All members can view" });
  if ((await sw.getAttribute("aria-checked")) !== String(on)) await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", String(on));
  await page.keyboard.press("Escape");
  await expect(rowOf(page, name)).toContainText(on ? "All members" : "Admins only");
}

async function grantMember(page: Page, name: string) {
  const dialog = await openAccess(page, name);
  await dialog.getByRole("combobox", { name: "Individual members" }).click();
  await page.getByRole("option", { name: /Max Member/ }).click();
  await dialog.getByRole("button", { name: "Grant" }).click();
  await expect(dialog.getByRole("button", { name: "Revoke access for Max Member" })).toBeVisible();
  await page.keyboard.press("Escape");
}

async function revokeMember(page: Page, name: string) {
  const dialog = await openAccess(page, name);
  await dialog.getByRole("button", { name: "Revoke access for Max Member" }).click();
  await expect(dialog.getByText("No individual grants.")).toBeVisible();
  await page.keyboard.press("Escape");
}

async function seesDoc(member: Page, docId: string, fileName: string) {
  await member.goto("/documents");
  const listed = (await rowOf(member, fileName).count()) > 0;
  const file = (await member.request.get(`/api/documents/${docId}/file`)).status();
  return { listed, file };
}

test.describe("collections admin", () => {
  test("AC-S6-1/2/3/4/5: create, duplicate error, rename, upload, all-members switch, member answer, revoke, delete", async ({ browser }) => {
    // Genuinely long journey (~60 navigations, upload+ingest, 2 asks, delete) that exceeds 30s under parallel load.
    test.setTimeout(120_000);
    const admin = await loginAs(browser, "admin");
    const member = await loginAs(browser, "member");
    const key = `zq${uniq()}`;
    const name = `Vault ${key}`;
    const name2 = `${name} v2`;
    const file = `vault-${key}.txt`;

    // create + duplicate (case-insensitive) shows inline error, no second row
    await createCollection(admin, name);
    await admin.getByRole("button", { name: "New collection" }).first().click();
    await admin.locator("#collection-name").fill(name.toUpperCase());
    await admin.getByRole("button", { name: "Create" }).click();
    await expect(admin.getByRole("dialog").getByText("A collection with this name already exists")).toBeVisible();
    await admin.keyboard.press("Escape");
    await admin.reload();
    await expect(rowOf(admin, name)).toHaveCount(1);

    // rename
    await admin.getByRole("button", { name: `Rename ${name}` }).click();
    await admin.locator("#collection-name").fill(name2);
    await admin.getByRole("button", { name: "Save" }).click();
    await expect(rowOf(admin, name2)).toBeVisible();

    // upload a doc into it
    const id = await collectionId(admin, name2);
    const docId = await uploadInto(admin, id, file, `The ${key} vault opens at nine thirty sharp each morning.`);

    // not granted yet: member cannot see or preview it
    expect(await seesDoc(member, docId, file)).toEqual({ listed: false, file: 404 });

    // admin toggles all-members
    await toggleAll(admin, name2, true);

    // member sees it and gets a cited answer
    expect(await seesDoc(member, docId, file)).toEqual({ listed: true, file: 200 });
    const answer = await ask(member, `When does the ${key} vault open?`);
    await expect(answer).toContainText("nine thirty", { timeout: 30_000 });
    await expect(answer.getByRole("link", { name: new RegExp(`Source 1: ${file.replace(/\./g, "\\.")}`) }).first()).toBeVisible();

    // revoke: next ask is couldn't-find, preview is not found
    await toggleAll(admin, name2, false);
    const again = await ask(member, `When does the ${key} vault open?`);
    await expect(again).toContainText("couldn't find", { timeout: 30_000 });
    await member.goto(`/documents/${docId}`);
    await expect(member.getByText("This source is no longer available")).toBeVisible();
    expect(await seesDoc(member, docId, file)).toEqual({ listed: false, file: 404 });

    // delete with confirm: cancel keeps it, confirm removes docs + file route
    await admin.goto("/collections");
    await admin.getByRole("button", { name: `Delete ${name2}` }).click();
    const confirm = admin.getByRole("alertdialog");
    await expect(confirm).toContainText("Delete this collection?");
    await expect(confirm).toContainText("1 document");
    await confirm.getByRole("button", { name: "Cancel" }).click();
    await expect(rowOf(admin, name2)).toHaveCount(1);
    expect((await admin.request.get(`/api/documents/${docId}/file`)).status()).toBe(200);
    await admin.getByRole("button", { name: `Delete ${name2}` }).click();
    await admin.getByRole("alertdialog").getByRole("button", { name: "Delete collection" }).click();
    await expect(rowOf(admin, name2)).toHaveCount(0);
    expect((await admin.request.get(`/api/documents/${docId}/file`)).status()).toBe(404);
    await admin.goto("/documents");
    await expect(rowOf(admin, file)).toHaveCount(0);
    await admin.goto(`/documents/${docId}`);
    await expect(admin.getByText("This source is no longer available")).toBeVisible();
    const db = new Database(path.resolve("data/e2e.db"), { readonly: true });
    expect((db.prepare("select count(*) as n from document where id = ?").get(docId) as { n: number }).n).toBe(0);
    expect((db.prepare("select count(*) as n from chunk where document_id = ?").get(docId) as { n: number }).n).toBe(0);
    db.close();
    await admin.context().close();
    await member.context().close();
  });

  test("AC-S6-3/5: per-member grant then revoke controls the member's list, answer and preview", async ({ browser }) => {
    test.slow(); // long multi-user journey (grant, answer, revoke, re-check); exceeds default timeout under load
    const admin = await loginAs(browser, "admin");
    const member = await loginAs(browser, "member");
    const key = `zq${uniq()}`;
    const name = `Personal ${key}`;
    const file = `personal-${key}.txt`;
    await createCollection(admin, name);
    const id = await collectionId(admin, name);
    const docId = await uploadInto(admin, id, file, `The ${key} archive key is kept in drawer forty two.`);
    expect(await seesDoc(member, docId, file)).toEqual({ listed: false, file: 404 });

    await grantMember(admin, name);
    await expect(rowOf(admin, name)).toContainText("1 member");
    expect(await seesDoc(member, docId, file)).toEqual({ listed: true, file: 200 });
    await expect(await ask(member, `Where is the ${key} archive key kept?`)).toContainText("drawer forty two", { timeout: 30_000 });

    await revokeMember(admin, name);
    await expect(rowOf(admin, name)).toContainText("Admins only");
    await expect(await ask(member, `Where is the ${key} archive key kept?`)).toContainText("couldn't find", { timeout: 30_000 });
    await member.goto(`/documents/${docId}`);
    await expect(member.getByText("This source is no longer available")).toBeVisible();
    expect((await member.request.get(`/api/documents/${docId}/file`)).status()).toBe(404);

    await admin.context().close();
    await member.context().close();
  });

  test("?collection= filters the document list; an unknown id lists nothing", async ({ browser }) => {
    const admin = await loginAs(browser, "admin");
    const key = uniq();
    const name = `Filter ${key}`;
    const file = `filter-${key}.txt`;
    await createCollection(admin, name);
    const id = await collectionId(admin, name);
    await uploadInto(admin, id, file, `Filter body ${key}.`);

    await admin.goto("/documents");
    await expect(rowOf(admin, "Refund Policy.pdf")).toBeVisible();
    await admin.goto(`/documents?collection=${id}`);
    await expect(rowOf(admin, file)).toBeVisible();
    await expect(rowOf(admin, "Refund Policy.pdf")).toHaveCount(0);

    // the name link on /collections lands on the same filtered view
    await admin.goto("/collections");
    await rowOf(admin, name).getByRole("link", { name }).click();
    await expect(admin).toHaveURL(new RegExp(`/documents\\?collection=${id}$`));
    await expect(rowOf(admin, file)).toBeVisible();

    await admin.goto("/documents?collection=00000000-0000-4000-8000-000000000000");
    await expect(rowOf(admin, file)).toHaveCount(0);
    await expect(rowOf(admin, "Refund Policy.pdf")).toHaveCount(0);
    await admin.context().close();
  });
});

test.describe("member (failure cases)", () => {
  test("AC-S6-6: member sees Forbidden on /collections and no way to create", async ({ browser }) => {
    const member = await loginAs(browser, "member");
    await member.goto("/collections");
    await expect(member.getByText("You don't have access to this page.")).toBeVisible();
    await expect(member.getByRole("button", { name: "New collection" })).toHaveCount(0);
    await member.context().close();
  });

  test("AC-S6-4: member's ?collection= for an ungranted collection lists nothing", async ({ browser }) => {
    const admin = await loginAs(browser, "admin");
    const member = await loginAs(browser, "member");
    const key = uniq();
    const name = `Hidden ${key}`;
    const file = `hidden-${key}.txt`;
    await createCollection(admin, name);
    const id = await collectionId(admin, name);
    await uploadInto(admin, id, file, `Hidden body ${key}.`);
    await member.goto(`/documents?collection=${id}`);
    await expect(rowOf(member, file)).toHaveCount(0);
    await member.goto("/documents");
    await expect(rowOf(member, file)).toHaveCount(0);
    await admin.context().close();
    await member.context().close();
  });
});
