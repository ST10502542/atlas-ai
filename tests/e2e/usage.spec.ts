import { randomInt } from "node:crypto";
import { expect, test } from "./fixtures";
import type { Browser, BrowserContext, Page } from "@playwright/test";

// SLICE-13 acceptance (S11, AC-S11-1..8): the admin usage dashboard as an admin/member experiences it.
// One FRESH signup workspace for the whole file (deterministic counts; the demo workspace accumulates events from parallel
// tests). Serial: empty state first, then ask 4 questions, then assert the numbers. ATLAS_LLM=extractive in e2e.
test.describe.configure({ mode: "serial" });

const PW = "password-1234";
const JOIN_MS = 30_000;
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.replace(/[^a-z0-9]/g, "");
const KEY = `ulx${uniq()}`;
const DOC = `usage-${KEY}.txt`;
const ANSWERABLE = [
  `What is the ${KEY} escalation window?`,
  `Who must acknowledge a ${KEY} escalation?`,
  `How long is the ${KEY} escalation window in minutes?`,
];
const UNANSWERABLE = "Zzqwv plorbnak xylophonic gribblesnatch frumpwazzle?";
const ASKED = [...ANSWERABLE, UNANSWERABLE];

let ctx: BrowserContext;
let admin: Page;
let docId = "";
let inviteLink = "";

const kpi = (page: Page, label: string) => page.locator("dl > div").filter({ has: page.getByText(label, { exact: true }) });
const list = (page: Page, name: string) => page.getByRole("list", { name });

async function ask(page: Page, q: string) {
  await page.goto("/chat");
  const box = page.getByLabel("Ask a question about your documents");
  await box.fill(q);
  await box.press("Enter");
  await expect(page.getByRole("article")).toBeVisible({ timeout: 30_000 });
}

test.beforeAll(async ({ browser }: { browser: Browser }) => {
  const ip = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
  ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ip } });
  admin = await ctx.newPage();
  const id = uniq();
  await admin.goto("/signup");
  await admin.getByLabel("Your name").fill("Una Usage");
  await admin.getByLabel("Company").fill(`Usage Co ${id}`);
  await admin.getByLabel("Work email").fill(`owner-${id}@e2e.example`);
  await admin.getByLabel("Password").fill(PW);
  await admin.getByRole("button", { name: "Create workspace" }).click();
  await expect(admin).toHaveURL(/\/chat$/, { timeout: JOIN_MS });
});

test.afterAll(async () => {
  await ctx?.close();
});

test("AC-S11-8: empty workspace shows zeros, a dash for unanswered, empty copy and no chart, not errors", async () => {
  await admin.goto("/admin/usage");
  await expect(admin.getByRole("heading", { name: "Usage", exact: true })).toBeVisible();
  await expect(kpi(admin, "Questions, 30 days")).toContainText("0");
  await expect(kpi(admin, "Active users")).toContainText("0");
  await expect(kpi(admin, "Unanswered")).toContainText("—");
  await expect(kpi(admin, "Unanswered")).toContainText("No questions yet");
  await expect(kpi(admin, "Unanswered")).not.toContainText("%");
  await expect(admin.getByText("No questions in the last 30 days.")).toBeVisible();
  await expect(admin.locator(".recharts-surface")).toHaveCount(0);
  await expect(admin.getByText("Nothing asked yet.")).toBeVisible();
  await expect(admin.getByText("No citations yet.")).toBeVisible();
  await expect(admin.getByText("Something went wrong")).toHaveCount(0);
});

test("setup: create a collection, upload a document, invite a member", async () => {
  await admin.goto("/collections");
  await admin.getByRole("button", { name: "New collection" }).first().click();
  await admin.locator("#collection-name").fill("Ops");
  await admin.getByRole("button", { name: "Create" }).click();
  await expect(admin.getByRole("dialog")).toHaveCount(0);
  const href = await admin.getByRole("row").filter({ hasText: "Ops" }).getByRole("link", { name: "Ops" }).getAttribute("href");
  const colId = new URL(href!, "http://x").searchParams.get("collection")!;

  const res = await admin.request.post(`/api/documents?collectionId=${colId}`, {
    multipart: {
      file: {
        name: DOC,
        mimeType: "text/plain",
        buffer: Buffer.from(`The ${KEY} escalation window is seventeen minutes. The on-call lead must acknowledge a ${KEY} escalation inside that ${KEY} escalation window.`),
      },
    },
  });
  expect(res.status()).toBe(201);
  docId = ((await res.json()) as { id: string }).id;
  await expect.poll(async () => {
    await admin.goto(`/documents?collection=${colId}`);
    return admin.getByRole("row").filter({ hasText: DOC }).getByText("Ready", { exact: true }).count();
  }, { timeout: 30_000 }).toBe(1);

  await admin.goto("/members");
  await admin.getByRole("button", { name: "Invite" }).click();
  const dialog = admin.getByRole("dialog");
  await dialog.getByRole("button", { name: "Create link" }).click();
  inviteLink = await dialog.locator("#invite-link").inputValue();
  expect(inviteLink).toMatch(/\/invite\/[\w-]+$/);
});

test("AC-S11-1/2/3/4/5: after 3 answerable + 1 unanswerable questions the KPIs, top document, mode split and per-agent counts are exact", async () => {
  for (const q of ASKED) await ask(admin, q);
  await admin.goto("/admin/usage");

  await expect(kpi(admin, "Questions, 30 days")).toContainText("4");
  await expect(kpi(admin, "Active users")).toContainText("1");
  await expect(kpi(admin, "Unanswered")).toContainText("25%");
  await expect(kpi(admin, "Unanswered")).toContainText("1 of 4");
  await expect(kpi(admin, "Documents ready")).toContainText("1");

  // questions per day: chart present now, caption states the total
  await expect(admin.getByText(/^4 questions in 30 days\./)).toBeVisible();
  await expect(admin.locator(".recharts-surface").first()).toBeVisible();
  await expect(admin.locator("table tbody tr")).toHaveCount(30);

  // top cited doc links to its preview and carries the 3 answered citations
  const top = list(admin, "Most cited documents").getByRole("listitem").filter({ hasText: DOC });
  await expect(top).toContainText("3");
  const link = top.getByRole("link", { name: DOC });
  await expect(link).toHaveAttribute("href", `/documents/${docId}`);
  await link.click();
  await expect(admin).toHaveURL(new RegExp(`/documents/${docId}`));

  await admin.goto("/admin/usage");
  // mode split counts answered questions only: 3 extractive, 0 local-ai (the unanswered one is not counted)
  await expect(admin.getByText("Answered questions only: 3 of 4.")).toBeVisible();
  const modes = list(admin, "Answered questions by mode");
  await expect(modes.getByRole("listitem").filter({ hasText: "Extractive" })).toContainText("3");
  await expect(modes.getByRole("listitem").filter({ hasText: "Local AI" })).toContainText("0");

  await expect(list(admin, "Questions per agent").getByRole("listitem").filter({ hasText: "All documents" })).toContainText("4");
  await expect(list(admin, "Documents by status").getByRole("listitem").filter({ hasText: "Ready" })).toContainText("1");
  await expect(list(admin, "Documents by collection").getByRole("listitem").filter({ hasText: "Ops" })).toContainText("1");
});

test("AC-S11-6: AI status card reads turned off (extractive mode) when ATLAS_LLM=extractive", async () => {
  await admin.goto("/admin/usage");
  const card = admin.locator("section").filter({ has: admin.getByRole("heading", { name: "AI status" }) });
  await expect(card).toContainText("Local AI is turned off (extractive mode).");
  await expect(card).toContainText("Extractive");
  await expect(card).not.toContainText("not reachable");
});

test("AC-S11-4 privacy: no asked question text appears in the dashboard content (the sidebar's own chat history is a separate feature)", async () => {
  await admin.goto("/admin/usage");
  await expect(kpi(admin, "Questions, 30 days")).toContainText("4");
  const main = admin.locator("main main");
  const html = await main.evaluate((el) => el.outerHTML);
  const text = await main.innerText();
  for (const q of ASKED) {
    expect(html).not.toContain(q);
    expect(text).not.toContain(q);
  }
  for (const frag of ["Who must acknowledge", "How long is the", "What is the"]) expect(html).not.toContain(frag); // question stems (the doc name legitimately contains KEY)
  expect(html).not.toContain("Zzqwv");
});

test("a11y: Tab never lands on an aria-hidden element", async () => {
  await admin.goto("/admin/usage");
  await expect(admin.locator(".recharts-surface").first()).toBeVisible();
  for (let i = 0; i < 40; i++) {
    await admin.keyboard.press("Tab");
    const hidden = await admin.evaluate(() => {
      const el = document.activeElement;
      return !!el && el !== document.body && !!el.closest("[aria-hidden='true'], [aria-hidden='']");
    });
    expect(hidden, `Tab stop ${i + 1} is inside aria-hidden`).toBe(false);
  }
});

test("responsive: no horizontal overflow at 360px", async () => {
  await admin.setViewportSize({ width: 360, height: 800 });
  await admin.goto("/admin/usage");
  await expect(admin.getByRole("heading", { name: "Usage", exact: true })).toBeVisible();
  await expect(admin.locator(".recharts-surface").first()).toBeVisible();
  const w = await admin.evaluate(() => document.documentElement.scrollWidth);
  expect(w).toBeLessThanOrEqual(360);
  await admin.setViewportSize({ width: 1280, height: 720 });
});

test("AC-S11-7 (failure): a member gets Forbidden on /admin/usage and sees no Usage nav link", async ({ browser }) => {
  const m = await (await browser.newContext()).newPage();
  const id = uniq();
  await m.goto(inviteLink);
  await m.locator("#name").fill(`Mia ${id}`);
  await m.locator("#email").fill(`member-${id}@e2e.example`);
  await m.locator("#password").fill(PW);
  await m.getByRole("button", { name: "Create account and join" }).click();
  await expect(m).toHaveURL(/\/chat$/, { timeout: JOIN_MS });

  await m.goto("/admin/usage");
  await expect(m.getByText("You don't have access to this page.")).toBeVisible();
  await expect(m.getByRole("heading", { name: "Usage", exact: true })).toHaveCount(0);
  await expect(m.getByText("Questions, 30 days")).toHaveCount(0);
  await expect(m.getByRole("link", { name: "Usage", exact: true })).toHaveCount(0);
  await m.context().close();
});
