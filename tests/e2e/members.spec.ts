import { expect, test } from "./fixtures";
import type { Browser, Page } from "@playwright/test";

// SLICE-7 acceptance (AC-S5-4, AC-S5-5): invites and members as users experience them. Every test makes its own workspace.
// Signup/join redirect is slow under full-suite load; wait on the navigation itself, with headroom.
const JOIN_MS = 30_000;
const PW = "password-1234";
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.replace(/[^a-z0-9]/g, "");

async function fresh(browser: Browser) {
  const ctx = await browser.newContext();
  return ctx.newPage();
}

async function signupOwner(browser: Browser) {
  const id = uniq();
  const page = await fresh(browser);
  const company = `Members Co ${id}`;
  const email = `owner-${id}@e2e.example`;
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("Olive Owner");
  await page.getByLabel("Company").fill(company);
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(PW);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/chat$/);
  return { page, company, email };
}

async function createInvite(page: Page, role: "Member" | "Admin" = "Member") {
  await page.goto("/members");
  await page.getByRole("button", { name: "Invite" }).click();
  const dialog = page.getByRole("dialog");
  if (role === "Admin") {
    await dialog.getByRole("combobox").click();
    await page.getByRole("option", { name: "Admin" }).click();
  }
  await dialog.getByRole("button", { name: "Create link" }).click();
  const link = await dialog.locator("#invite-link").inputValue();
  expect(link).toMatch(/\/invite\/[\w-]+$/);
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  return link;
}

/** New user accepts in a brand-new browser context. */
async function acceptAsNew(browser: Browser, link: string, tag = uniq()) {
  const page = await fresh(browser);
  const email = `member-${tag}@e2e.example`;
  await page.goto(link);
  await page.locator("#name").fill(`Mia ${tag}`);
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(PW);
  await page.getByRole("button", { name: "Create account and join" }).click();
  await expect(page).toHaveURL(/\/chat$/, { timeout: JOIN_MS });
  return { page, email, name: `Mia ${tag}` };
}

const memberRow = (page: Page, text: string) => page.getByRole("row").filter({ hasText: text });

test("AC-S5-4: invite -> new user joins the owner's workspace as member; link is single-use; member is Forbidden on /members", async ({ browser }) => {
  const owner = await signupOwner(browser);
  const link = await createInvite(owner.page);
  await expect(owner.page.getByText("Member invite")).toBeVisible();

  await owner.page.goto(link.replace(/^https?:\/\/[^/]+/, "")); // owner viewing their own link must not consume it
  await owner.page.goto("/members");
  await expect(owner.page.getByText("Member invite")).toBeVisible();

  const joiner = await acceptAsNew(browser, link);
  await expect(joiner.page.getByText(owner.company).first()).toBeVisible();

  // Single use: a third party now sees the invalid page.
  const third = await fresh(browser);
  await third.goto(link);
  await expect(third.getByRole("heading", { name: "This invite link does not work" })).toBeVisible();

  // Joiner is a member of the owner's workspace; members cannot manage members.
  await joiner.page.goto("/members");
  await expect(joiner.page.getByText("You don't have access to this page.")).toBeVisible();

  // Owner sees them, pending invite is gone.
  await owner.page.goto("/members");
  await expect(memberRow(owner.page, joiner.email)).toBeVisible();
  await expect(owner.page.getByText("Member invite")).toHaveCount(0);
  // The owner row is fixed: no role select, no remove.
  const ownerRow = memberRow(owner.page, owner.email);
  await expect(ownerRow.getByRole("combobox")).toHaveCount(0);
  await expect(ownerRow.getByRole("button")).toHaveCount(0);
});

test("AC-S5-4 (failure): bogus invite token shows the invalid page", async ({ browser }) => {
  const page = await fresh(browser);
  await page.goto(`/invite/not-a-real-token-${uniq()}`);
  await expect(page.getByRole("heading", { name: "This invite link does not work" })).toBeVisible();
});

test("AC-S5-4 (failure): invite form validates and does not consume the invite", async ({ browser }) => {
  const owner = await signupOwner(browser);
  const link = await createInvite(owner.page);
  const page = await fresh(browser);
  await page.goto(link);
  await page.locator("#name").fill("Shorty");
  await page.locator("#email").fill(`short-${uniq()}@e2e.example`);
  await page.locator("#password").fill("1234567");
  await page.getByRole("button", { name: "Create account and join" }).click();
  await expect(page.getByText("Password must be at least 8 characters")).toBeVisible();
  await expect(page).toHaveURL(/\/invite\//);
  // Still usable afterwards.
  await page.locator("#password").fill(PW);
  await page.getByRole("button", { name: "Create account and join" }).click();
  await expect(page).toHaveURL(/\/chat$/, { timeout: JOIN_MS });
});

test("AC-S5-4: an admin invite makes the new user an admin who can open /members", async ({ browser }) => {
  const owner = await signupOwner(browser);
  const link = await createInvite(owner.page, "Admin");
  const joiner = await acceptAsNew(browser, link);
  await joiner.page.goto("/members");
  await expect(joiner.page.getByRole("heading", { name: "Members" })).toBeVisible();
  await expect(joiner.page.getByText("You don't have access to this page.")).toHaveCount(0);
});

test("AC-S5-5: owner changes a member's role; the new role takes effect", async ({ browser }) => {
  const owner = await signupOwner(browser);
  const joiner = await acceptAsNew(browser, await createInvite(owner.page));
  await joiner.page.goto("/members");
  await expect(joiner.page.getByText("You don't have access to this page.")).toBeVisible();

  await owner.page.goto("/members");
  const trigger = owner.page.getByRole("combobox", { name: `Role for ${joiner.name}` });
  await expect(trigger).toContainText("Member");
  await trigger.click();
  await owner.page.getByRole("option", { name: "Admin" }).click();
  await expect(owner.page.getByText("Role updated")).toBeVisible();
  await owner.page.reload();
  await expect(owner.page.getByRole("combobox", { name: `Role for ${joiner.name}` })).toContainText("Admin");

  await joiner.page.goto("/members");
  await expect(joiner.page.getByRole("heading", { name: "Members" })).toBeVisible();

  // Demote back.
  const t2 = owner.page.getByRole("combobox", { name: `Role for ${joiner.name}` });
  await t2.click();
  await owner.page.getByRole("option", { name: "Member" }).click();
  await expect(owner.page.getByText("Role updated")).toBeVisible();
  await joiner.page.goto("/members");
  await expect(joiner.page.getByText("You don't have access to this page.")).toBeVisible();
});

test("AC-S5-5: remove member -> session gone; re-invite -> 'I have an account' -> joins again", async ({ browser }) => {
  const owner = await signupOwner(browser);
  const joiner = await acceptAsNew(browser, await createInvite(owner.page));

  await owner.page.goto("/members");
  await owner.page.getByRole("button", { name: `Remove ${joiner.name}` }).click();
  await owner.page.getByRole("button", { name: "Remove member" }).click();
  // The action resolved (toast), its transaction is committed, and the refreshed table no longer lists the member.
  await expect(owner.page.getByText("Member removed")).toBeVisible();
  await expect(owner.page.getByRole("dialog")).toHaveCount(0);
  await expect(memberRow(owner.page, joiner.email)).toHaveCount(0);

  // Removed member loses access on their next request.
  await joiner.page.goto("/chat");
  await expect(joiner.page).toHaveURL(/\/login/);

  // Plain sign-in is refused: no workspace.
  await joiner.page.locator("#email").fill(joiner.email);
  await joiner.page.locator("#password").fill(PW);
  await joiner.page.getByRole("button", { name: "Sign in" }).click();
  await expect(joiner.page.getByText("no longer part of a workspace")).toBeVisible();
  await expect(joiner.page).not.toHaveURL(/\/chat/);

  // Re-invite: wrong password first (does not consume the link), then correct.
  const link2 = await createInvite(owner.page);
  await joiner.page.goto(link2);
  await joiner.page.getByRole("button", { name: "I have an account" }).click();
  await joiner.page.locator("#email").fill(joiner.email);
  await joiner.page.locator("#password").fill("wrong-password-99");
  await joiner.page.getByRole("button", { name: "Sign in and join" }).click();
  await expect(joiner.page.getByText("Invalid email or password")).toBeVisible();
  await expect(joiner.page).toHaveURL(/\/invite\//);

  await joiner.page.locator("#password").fill(PW);
  await joiner.page.getByRole("button", { name: "Sign in and join" }).click();
  await expect(joiner.page).toHaveURL(/\/chat$/, { timeout: JOIN_MS });
  await expect(joiner.page.getByText(owner.company).first()).toBeVisible();

  // Link is now used.
  const third = await fresh(browser);
  await third.goto(link2);
  await expect(third.getByRole("heading", { name: "This invite link does not work" })).toBeVisible();
});

test("AC-S5-4: a signed-in user who already has a workspace sees 'You already belong to ...'; the invite stays usable", async ({ browser }) => {
  const owner = await signupOwner(browser);
  const other = await signupOwner(browser);
  const link = await createInvite(owner.page);

  await other.page.goto(link);
  await expect(other.page.getByRole("heading", { name: `You already belong to ${other.company}` })).toBeVisible();
  await expect(other.page.getByRole("link", { name: `Back to ${other.company}` })).toBeVisible();
  await expect(other.page).toHaveURL(/\/invite\//);

  // Not consumed: still pending, and a new user can still use it.
  await owner.page.goto("/members");
  await expect(owner.page.getByText("Member invite")).toBeVisible();
  const joiner = await acceptAsNew(browser, link);
  await expect(joiner.page.getByText(owner.company).first()).toBeVisible();
});

test("AC-S5-4: revoking an invite makes the link invalid", async ({ browser }) => {
  const owner = await signupOwner(browser);
  const link = await createInvite(owner.page);
  await owner.page.goto("/members");
  await owner.page.getByRole("button", { name: /^Revoke member invite/ }).click();
  await owner.page.getByRole("button", { name: "Revoke invite" }).click();
  await expect(owner.page.getByText("No pending invites")).toBeVisible();

  const page = await fresh(browser);
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "This invite link does not work" })).toBeVisible();
});

test("AC-S5-4/5: demo workspace shows invite and member controls disabled; a demo member is Forbidden", async ({ browser }) => {
  const admin = await fresh(browser);
  await admin.goto("/login");
  await admin.locator("#email").fill("admin@atlas-demo.example");
  await admin.locator("#password").fill("atlas-demo-2026");
  await admin.getByRole("button", { name: "Sign in" }).click();
  await expect(admin).toHaveURL(/\/chat$/);
  await admin.goto("/members");
  await expect(admin.getByText("Disabled in the demo workspace")).toBeVisible();
  await expect(admin.getByRole("button", { name: "Invite" })).toBeDisabled();
  const removes = admin.getByRole("button", { name: /^Remove / });
  expect(await removes.count()).toBeGreaterThan(0);
  for (const b of await removes.all()) await expect(b).toBeDisabled();

  const member = await fresh(browser);
  await member.goto("/login");
  await member.locator("#email").fill("member@atlas-demo.example");
  await member.locator("#password").fill("atlas-demo-2026");
  await member.getByRole("button", { name: "Sign in" }).click();
  await expect(member).toHaveURL(/\/chat$/);
  await member.goto("/members");
  await expect(member.getByText("You don't have access to this page.")).toBeVisible();
});
