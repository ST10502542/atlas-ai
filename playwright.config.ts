import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  use: { baseURL: "http://localhost:3100" },
  webServer: {
    command: "npm run setup && npm run dev -- --port 3100",
    url: "http://localhost:3100/login",
    timeout: 180000,
    reuseExistingServer: false,
    env: {
      DATABASE_URL: "./data/e2e.db",
      UPLOAD_DIR: "./data/e2e-uploads",
      BETTER_AUTH_URL: "http://localhost:3100",
      BETTER_AUTH_SECRET: "e2e-secret-at-least-32-characters-long",
      ATLAS_LLM: "extractive",
      TRUST_PROXY: "true", // tests send a per-test x-forwarded-for (tests/e2e/fixtures.ts)
    },
  },
});
