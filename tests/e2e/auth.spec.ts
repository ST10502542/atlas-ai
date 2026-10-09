import { expect, test } from "@playwright/test";

const run = Date.now().toString(36);
const pw = "atlas-demo-2026";

async function signup(page: import("@playwright/test").Page, email: string, company = "E2E Co") {
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("Eve Tester");
  await page.getByLabel("Company").fill(company);
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill("password-1234");
  await page.getByRole("button", { name: "Create workspace" }).click();
}

test("AC-S4-1: login page shows demo admin and member credentials", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByTestId("demo-admin-email")).toHaveText("admin@atlas-demo.example");
  await expect(page.getByTestId("demo-member-email")).toHaveText("member@atlas-demo.example");
  await expect(page.getByTestId("demo-password")).toHaveText(pw);
});

test("AC-S4-1: demo admin and demo member can sign in with the shown credentials and sign out", async ({ page }) => {
  for (const who of ["admin", "member"]) {
    await page.goto("/login");
    await page.locator("#email").fill(`${who}@atlas-demo.example`);
    await page.locator("#password").fill(pw);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/chat$/);
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: /sign out/i }).click();
    await expect(page).toHaveURL(/\/login$/);
  }
});

test("AC-S5-1: signup creates a workspace and lands on /chat", async ({ page }) => {
  await signup(page, `owner-${run}@e2e.example`, "Fresh Workspace Ltd");
  await expect(page).toHaveURL(/\/chat$/);
  await expect(page.getByText("Fresh Workspace Ltd").first()).toBeVisible();
});

test("AC-S5-1 (failure): short password does not create an account", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("Short");
  await page.getByLabel("Company").fill("Short Co");
  await page.getByLabel("Work email").fill(`short-${run}@e2e.example`);
  await page.getByLabel("Password").fill("1234567");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.getByText("Password must be at least 8 characters")).toBeVisible();
});

test("AC-S5-2: signing up with an existing email shows an error and does not enter the app", async ({ page }) => {
  await signup(page, `dupe-${run}@e2e.example`);
  await expect(page).toHaveURL(/\/chat$/);
  await page.context().clearCookies();
  await signup(page, `dupe-${run}@e2e.example`, "Second Co");
  await expect(page.getByText("An account with this email already exists")).toBeVisible();
  await expect(page).toHaveURL(/\/signup$/);
  // demo email is not signup-able either
  await signup(page, "admin@atlas-demo.example", "Hijack Co");
  await expect(page).toHaveURL(/\/signup$/);
});

test("AC-S5-3: unauthenticated visitors are redirected to /login from app pages, and the root", async ({ page }) => {
  await page.goto("/chat");
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});

test("AC-S5-3 (API): unauthenticated session endpoint returns no session", async ({ request }) => {
  const res = await request.get("/api/auth/get-session");
  expect(res.status()).toBeLessThan(500);
  const body = await res.text();
  expect(body === "" || body === "null").toBe(true);
  // other better-auth endpoints are not exposed over HTTP
  expect((await request.post("/api/auth/sign-in/email", { data: { email: "a@b.co", password: "x" } })).status()).toBe(404);
});

// Without TRUST_PROXY the client IP is unknown, so only the per-email cap (50 failures) applies.
test("AC-S5-7: repeated failed sign-ins are throttled", async ({ page }) => {
  await page.goto("/login");
  const email = `victim-${run}@e2e.example`;
  let throttled = false;
  for (let i = 0; i < 55 && !throttled; i++) {
    await page.locator("#email").fill(email);
    await page.locator("#password").fill("wrong-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.locator("p[role=alert]")).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeEnabled();
    throttled = await page.getByText(/Too many attempts/).isVisible();
  }
  expect(throttled).toBe(true);
});

test("AC-S5-3 (not-coverable here): /api/documents/x/file arrives in SLICE-4", async ({ request }) => {
  test.fixme(true, "route does not exist until SLICE-4");
  expect((await request.get("/api/documents/x/file")).status()).toBe(404);
});
