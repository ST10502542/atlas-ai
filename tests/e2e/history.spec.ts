import { expect, test } from "./fixtures";
import type { Browser, Page } from "@playwright/test";

// SLICE-8 acceptance (AC-S7-2..5): conversation history as a user experiences it.
// Parallel-safe: list/order/rename/delete tests use a fresh signup workspace; demo-user tests locate rows by their own conversation id.
const PW = "password-1234";
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.replace(/[^a-z0-9]/g, "");
const NOT_FOUND = "This page doesn't exist";

async function signup(browser: Browser, opts: { mobile?: boolean } = {}) {
  const ctx = await browser.newContext(opts.mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : {});
  const page = await ctx.newPage();
  const id = uniq();
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("Hana History");
  await page.getByLabel("Company").fill(`History Co ${id}`);
  await page.getByLabel("Work email").fill(`hist-${id}@e2e.example`);
  await page.getByLabel("Password").fill(PW);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/chat$/);
  return page;
}

async function loginDemo(browser: Browser, who: "admin" | "member") {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.locator("#email").fill(`${who}@atlas-demo.example`);
  await page.locator("#password").fill("atlas-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/chat$/);
  return page;
}

/** Ask on the current page; resolves to the conversation id once the URL has moved to /chat/<id>. */
async function ask(page: Page, q: string) {
  const box = page.getByLabel("Ask a question about your documents");
  await box.fill(q);
  await box.press("Enter");
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  await expect(page.getByRole("article").last()).toBeVisible({ timeout: 30_000 });
  const id = page.url().split("/").pop()!;
  // Let the answer settle (list refresh). The mobile sheet is closed, so its rows are not in the DOM: wait instead.
  if ((page.viewportSize()?.width ?? 1280) < 768) await page.waitForTimeout(1500);
  else await expect(page.locator(`[data-conv-link="${id}"]`)).toHaveCount(1);
  return id;
}

const link = (page: Page, id: string) => page.locator(`[data-conv-link="${id}"]`);
const rowOf = (page: Page, id: string) => page.locator("li").filter({ has: link(page, id) });
const newChat = (page: Page) => page.getByRole("link", { name: "New chat" });
const panel = (page: Page) => page.locator("aside[aria-label=Source]");

async function openSidebarIfMobile(page: Page) {
  const link0 = page.locator("[data-conv-link]").first();
  if (!(await link0.isVisible())) await page.getByRole("button", { name: "Toggle sidebar" }).first().click();
}

test("AC-S7-2: each ask creates a conversation; the list shows them newest first, and a row reopens its conversation", async ({ browser }) => {
  const page = await signup(browser);
  await expect(page.getByText("No conversations yet. Ask a question to start one.")).toBeVisible();
  const first = await ask(page, "What is the capital of France?");
  await newChat(page).click();
  await expect(page).toHaveURL(/\/chat$/);
  const second = await ask(page, "How do I bake sourdough bread?");
  const ids = await page.locator("[data-conv-link]").evaluateAll((els) => els.map((e) => e.getAttribute("data-conv-link")));
  expect(ids).toEqual([second, first]);
  await expect(link(page, second)).toHaveAttribute("aria-current", "page");
  await expect(link(page, first)).toContainText("What is the capital of France?"); // titled from the first question
  await link(page, first).click();
  await expect(page).toHaveURL(new RegExp(`/chat/${first}$`));
  await expect(page.getByText("What is the capital of France?").first()).toBeVisible();
  await expect(page.getByText("sourdough")).toHaveCount(1); // only the sidebar title, not the open thread
});

test("AC-S7-1/S7-2: reopening a conversation restores messages and citations, and follow-ups still work", async ({ browser }) => {
  const page = await loginDemo(browser, "admin");
  const id = await ask(page, "What is our refund policy?");
  const chip = page.getByRole("article").first().getByRole("link", { name: /Source 1: Refund Policy\.pdf, p\. 2/ }).first();
  await expect(chip).toBeVisible();
  await page.goto(`/chat/${id}`); // full reload
  await expect(page.getByText("What is our refund policy?").first()).toBeVisible();
  const answer = page.getByRole("article").first();
  await expect(answer).toContainText("30 days");
  await expect(answer.getByRole("link", { name: /Source 1: Refund Policy\.pdf, p\. 2/ }).first()).toBeVisible();
  await expect(answer.getByText("Extractive")).toBeVisible();
  // AC-S7-3: keep asking in the reopened conversation
  const box = page.getByLabel("Ask a question about your documents");
  await box.fill("and for digital products?");
  await box.press("Enter");
  const follow = page.getByRole("article").nth(1);
  await expect(follow.getByRole("link", { name: /Source 1: Refund Policy\.pdf, p\. 3/ }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(new RegExp(`/chat/${id}$`));
});

test("AC-S7-4: rename at desktop - Enter saves, focus returns to the row link; empty title is rejected; Escape cancels", async ({ browser }) => {
  const page = await signup(browser);
  const id = await ask(page, "What is the capital of France?");
  const actions = rowOf(page, id).getByRole("button", { name: /^Actions for/ });
  await rowOf(page, id).hover();
  await actions.click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  const input = page.getByLabel("Conversation title");
  await expect(input).toBeVisible();
  await expect(input).toBeFocused();
  await input.fill("");
  await input.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "Enter a title" })).toBeVisible();
  await input.fill("Renamed on desktop");
  await input.press("Enter");
  await expect(link(page, id)).toContainText("Renamed on desktop");
  await expect(link(page, id)).toBeFocused();
  // persists across reload
  await page.reload();
  await expect(link(page, id)).toContainText("Renamed on desktop");
  // Escape cancels without saving
  await rowOf(page, id).hover();
  await rowOf(page, id).getByRole("button", { name: /^Actions for/ }).click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.getByLabel("Conversation title").fill("Should not stick");
  await page.getByLabel("Conversation title").press("Escape");
  await expect(link(page, id)).toContainText("Renamed on desktop");
  await expect(link(page, id)).toBeFocused();
});

test("AC-S7-4: rename at 390px (mobile sheet) - menu, Rename, input appears focused, Enter saves, focus returns to the row link", async ({ browser }) => {
  const page = await signup(browser, { mobile: true });
  const id = await ask(page, "What is the capital of France?");
  await openSidebarIfMobile(page);
  await expect(link(page, id)).toBeVisible();
  await rowOf(page, id).getByRole("button", { name: /^Actions for/ }).click(); // always visible below md
  await page.getByRole("menuitem", { name: "Rename" }).click();
  const input = page.getByLabel("Conversation title");
  await expect(input).toBeVisible();
  await page.waitForTimeout(500); // the original bug cancelled the edit shortly after it opened
  await expect(input).toBeVisible();
  await expect(input).toBeFocused();
  await input.fill("Renamed on mobile");
  await input.press("Enter");
  await expect(link(page, id)).toContainText("Renamed on mobile");
  await expect(link(page, id)).toBeFocused();
  // Escape only cancels the input; the sheet stays open
  await rowOf(page, id).getByRole("button", { name: /^Actions for/ }).click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.getByLabel("Conversation title").press("Escape");
  await expect(page.getByLabel("Conversation title")).toHaveCount(0);
  await expect(link(page, id)).toBeVisible();
});

test("AC-S7-4: delete requires confirmation; Cancel keeps it; confirming the open conversation goes to /chat and it is gone for good", async ({ browser }) => {
  const page = await signup(browser);
  const id = await ask(page, "What is the capital of France?");
  const del = async () => {
    await rowOf(page, id).hover();
    await rowOf(page, id).getByRole("button", { name: /^Actions for/ }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
  };
  await del();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("permanently");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(link(page, id)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/chat/${id}$`));
  await del();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page).toHaveURL(/\/chat$/);
  await expect(link(page, id)).toHaveCount(0);
  await expect(page.getByText("No conversations yet. Ask a question to start one.")).toBeVisible();
  await page.goto(`/chat/${id}`);
  await expect(page.getByText(NOT_FOUND)).toBeVisible();
});

test("AC-S7-5: conversations are private - a member never sees the admin's, and a direct URL is not-found for member and for another workspace", async ({ browser }) => {
  const admin = await loginDemo(browser, "admin");
  const id = await ask(admin, "What is the capital of France?");
  const member = await loginDemo(browser, "member");
  await expect(member.locator("[data-conv-link]").filter({ hasText: "capital of France" })).toHaveCount(0);
  await expect(link(member, id)).toHaveCount(0);
  await member.goto(`/chat/${id}`);
  await expect(member.getByText(NOT_FOUND)).toBeVisible();
  await expect(member.getByText("capital of France")).toHaveCount(0);
  const outsider = await signup(browser);
  await outsider.goto(`/chat/${id}`);
  await expect(outsider.getByText(NOT_FOUND)).toBeVisible();
  // the owner can still open it
  await admin.goto(`/chat/${id}`);
  await expect(admin.getByText("capital of France").first()).toBeVisible();
});

test.describe("source panel vs. conversation changes (desktop >=1280)", () => {
  test("stays open across the first-answer navigation and across a follow-up; closes on New chat and on switching conversation", async ({ browser }) => {
    const page = await loginDemo(browser, "admin");
    const first = await (async () => {
      const box = page.getByLabel("Ask a question about your documents");
      await box.fill("What is our refund policy?");
      await box.press("Enter");
      const chip = page.getByRole("article").first().getByRole("link", { name: /Source 1: Refund Policy\.pdf, p\. 2/ }).first();
      await chip.click(); // as soon as it exists; the URL moves to /chat/<id> around now
      await expect(panel(page)).toBeVisible();
      await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/, { timeout: 30_000 });
      await page.waitForTimeout(500);
      await expect(panel(page)).toBeVisible();
      return page.url().split("/").pop()!;
    })();
    // follow-up in the same conversation keeps it open
    const box = page.getByLabel("Ask a question about your documents");
    await box.fill("and for digital products?");
    await box.press("Enter");
    await expect(page.getByRole("article").nth(1)).toBeVisible({ timeout: 30_000 });
    await expect(panel(page)).toBeVisible();
    // New chat closes it
    await newChat(page).click();
    await expect(page).toHaveURL(/\/chat$/);
    await expect(panel(page)).toHaveCount(0);
    // second conversation, open its source, then switch to the first
    const second = await ask(page, "What is our refund policy?");
    await page.getByRole("article").first().getByRole("link", { name: /Source 1: Refund Policy\.pdf/ }).first().click();
    await expect(panel(page)).toBeVisible();
    await link(page, first).click();
    await expect(page).toHaveURL(new RegExp(`/chat/${first}$`));
    await expect(panel(page)).toHaveCount(0);
    expect(second).not.toBe(first);
  });
});

test("AC-S7-2: New chat clicked the moment the first answer appears starts a blank chat (not the stale thread)", async ({ browser }) => {
  const page = await signup(browser);
  const box = page.getByLabel("Ask a question about your documents");
  await box.fill("What is the capital of France?");
  await box.press("Enter");
  await expect(page.getByRole("article")).toBeVisible({ timeout: 30_000 });
  await newChat(page).click(); // no waiting for the sidebar refresh
  await expect(page).toHaveURL(/\/chat$/);
  await page.waitForTimeout(1500);
  await expect(page.getByRole("article")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /Ask anything/ })).toBeVisible();
});

test("AC-S7-1: the sidebar Chat link clicked the moment the first answer appears gives a blank chat, and the next ask is a NEW conversation", async ({ browser }) => {
  const page = await signup(browser);
  const box = page.getByLabel("Ask a question about your documents");
  await box.fill("What is the capital of France?");
  await box.press("Enter");
  await expect(page.getByRole("article")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "Chat", exact: true }).click(); // no waiting for the router to catch up
  await expect(page).toHaveURL(/\/chat$/);
  await page.waitForTimeout(1500);
  await expect(page.getByRole("article")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /Ask anything/ })).toBeVisible();
  await box.fill("What is the capital of Spain?");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(page.locator("[data-conv-link]")).toHaveCount(2, { timeout: 15_000 });
});
