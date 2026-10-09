import { expect, test } from "./fixtures";
import type { Page } from "@playwright/test";

async function signInAdmin(page: Page) {
  await page.goto("/login");
  await page.locator("#email").fill("admin@atlas-demo.example");
  await page.locator("#password").fill("atlas-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/chat$/);
}

test("SLICE-3: /chat loads without the error boundary and shows the empty state", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await signInAdmin(page);
  await expect(page.getByRole("heading", { name: /Ask anything/ })).toBeVisible();
  await expect(page.getByText("couldn't load this page")).toHaveCount(0);
  await expect(page.getByLabel("Ask a question about your documents")).toBeVisible();
  expect(errors).toEqual([]);
});

test("AC-S2-1/S2-3/S2-6/S2-11: refund question gets a cited extractive answer whose chip points to Refund Policy page 2", async ({ page }) => {
  await signInAdmin(page);
  const box = page.getByLabel("Ask a question about your documents");
  await box.fill("What is our refund policy?");
  await box.press("Enter"); // Enter submits
  const answer = page.getByRole("article");
  await expect(answer).toBeVisible({ timeout: 30_000 });
  await expect(answer).toContainText("30 days");
  const chip = answer.getByRole("link", { name: /Source 1: Refund Policy\.pdf, p\. 2/ }).first();
  await expect(chip).toBeVisible();
  const href = (await chip.getAttribute("href")) ?? "";
  expect(href).toMatch(/^\/documents\/[^?]+\?chunk=\d+&page=2(&quote=\d+-\d+)?$/);
  await expect(answer.getByRole("region", { name: "Sources" })).toBeVisible();
  await expect(answer.getByText("Extractive")).toBeVisible();
  await expect(page.locator("[aria-live=polite]").first()).toBeAttached();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
});

test("AC-S2-4: unanswerable question shows the couldn't-find text and no Sources", async ({ page }) => {
  await signInAdmin(page);
  const box = page.getByLabel("Ask a question about your documents");
  await box.fill("What is the airspeed velocity of an unladen swallow?");
  await box.press("Enter");
  const answer = page.getByRole("article");
  await expect(answer).toContainText("Atlas couldn't find this in your documents.", { timeout: 30_000 });
  await expect(page.getByRole("region", { name: "Sources" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Sources" })).toHaveCount(0);
});

test("AC-S2-9 (failure): a question over 2000 characters disables Ask and shows the counter warning", async ({ page }) => {
  await signInAdmin(page);
  const box = page.getByLabel("Ask a question about your documents");
  await box.fill("x".repeat(2001));
  await expect(page.getByText(/2001 \/ 2000/)).toBeVisible();
  await expect(page.getByText(/too long/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Ask", exact: true })).toBeDisabled();
});
